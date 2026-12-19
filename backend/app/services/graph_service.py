"""Temporal graph analytics engine (phase 4).

Builds a repeatable, bounded NetworkX graph from REAL data only:
  * GCS inventory snapshot (files, prefixes, formats, generations, file timestamps)
  * Phase 3 successful processing records (derived metadata: columns, sheet names,
    archive members — never raw document contents)

Entity/relationship IDs are deterministic and keyed by source path + generation,
so rebuilding is idempotent and changed generations produce a new signature.

Temporal labels come exclusively from GCS file metadata and are explicitly
marked ``gcs_file_metadata``; no business event dates are invented.
"""

from __future__ import annotations

import hashlib
import logging
import re
import threading
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any, Iterable

import networkx as nx

from app.core.config import settings
from app.models import schemas as S
from app.services import gcs_service, repository

logger = logging.getLogger("kalika.graph")

LIMITATIONS = [
    "Temporal timestamps are GCS file metadata timestamps (created/updated), not business event timestamps.",
    "Phase 3 stores derived metadata only (column names, sheet/member names, counts), not raw row values; "
    "Company/Customer/Contact/Order/Transaction entities are therefore not created.",
    "Graph metrics describe deterministic structural relationships; they are computed metrics, not business conclusions.",
]

_SPREADSHEET_FORMATS = {"xls", "xlsx"}
_NON_TABLE_FRAME_NAMES = {"csv", "json"}


# ---------------------------------------------------------------------------
# Entity resolution helpers (reusable, tested; no automatic merges)
# ---------------------------------------------------------------------------


def normalize_company(value: str) -> str:
    """Conservative company-name normalization for duplicate detection."""
    text = re.sub(r"\s+", " ", value.strip().lower())
    text = re.sub(r"[.,]", " ", text)
    for suffix in (" private limited", " pvt ltd", " ltd", " llc", " inc", " co"):
        if text.endswith(suffix):
            text = text[: -len(suffix)].strip()
    return re.sub(r"\s+", " ", text)


def normalize_email(value: str) -> str:
    return value.strip().lower()


def normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value)
    return "+" + digits if value.strip().startswith("+") else digits


def normalize_key(value: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", value.strip().lower())).strip()


def stable_id(*parts: Any) -> str:
    return hashlib.sha256("|".join(str(part) for part in parts).encode()).hexdigest()[:24]


def _date(value: str | None) -> str | None:
    return value[:10] if value and len(value) >= 10 else None


# ---------------------------------------------------------------------------
# Cached graph state
# ---------------------------------------------------------------------------


@dataclass
class GraphState:
    graph: nx.DiGraph
    entities: dict[str, S.GraphEntity]
    relationships: dict[str, S.GraphRelationship]
    statistics: S.GraphStatistics
    timeline: list[S.GraphTimelinePoint]
    communities: list[S.GraphCommunity]
    community_reason: str | None
    duplicates: list[S.DuplicateCandidate]
    signature: str
    source_files: int
    processed_records: int
    persistence: str
    warnings: list[str] = field(default_factory=list)


_STATE: GraphState | None = None
_LOCK = threading.Lock()


def _signature(snapshot: gcs_service.Snapshot, records: list[S.FileProcessing]) -> str:
    parts = [
        snapshot.scanned_at,
        str(len(snapshot.objects)),
        *(f"{r.id}:{r.object_generation}:{r.extracted_records}" for r in records),
    ]
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


def _new_entity(
    entities: dict[str, S.GraphEntity],
    entity_id: str,
    entity_type: str,
    name: str,
    attributes: dict[str, Any],
    source_ref: str | None,
    timestamp: str | None,
) -> None:
    existing = entities.get(entity_id)
    if existing:
        if source_ref and source_ref not in existing.source_refs:
            existing.source_refs.append(source_ref)
        if timestamp:
            if not existing.first_seen or timestamp < existing.first_seen:
                existing.first_seen = timestamp
            if not existing.last_seen or timestamp > existing.last_seen:
                existing.last_seen = timestamp
        return
    entities[entity_id] = S.GraphEntity(
        id=entity_id,
        entity_type=entity_type,
        name=name,
        attributes=attributes,
        first_seen=timestamp,
        last_seen=timestamp,
        timestamp_kind=S.FILE_TIMESTAMP_KIND if timestamp else None,
        source_refs=[source_ref] if source_ref else [],
    )


def _new_relationship(
    relationships: dict[str, S.GraphRelationship],
    source: str,
    target: str,
    rel_type: str,
    extraction_method: str,
    source_file: str | None,
    generation: int | None,
    event_timestamp: str | None,
    evidence: str,
    confidence: float = 1.0,
) -> None:
    rel_id = stable_id(source, target, rel_type, source_file or "", generation or 0)
    if rel_id in relationships:
        return
    relationships[rel_id] = S.GraphRelationship(
        id=rel_id,
        source=source,
        target=target,
        relationship_type=rel_type,
        confidence=confidence,
        source_file=source_file,
        extraction_method=extraction_method,
        valid_from=event_timestamp,
        valid_to=None,
        event_timestamp=event_timestamp,
        timestamp_kind=S.FILE_TIMESTAMP_KIND if event_timestamp else None,
        evidence=evidence,
        object_generation=generation,
    )


def _prefix_chain(prefix: str) -> list[str]:
    parts = [part for part in prefix.split("/") if part]
    return ["/".join(parts[: index + 1]) + "/" for index in range(len(parts))]


def build_graph(
    snapshot: gcs_service.Snapshot,
    records: list[S.FileProcessing],
    persistence: str = "ephemeral",
) -> GraphState:
    """Deterministic construction — safe to call repeatedly."""
    entities: dict[str, S.GraphEntity] = {}
    relationships: dict[str, S.GraphRelationship] = {}
    warnings: list[str] = []
    by_path = {obj.path: obj for obj in snapshot.objects}

    for obj in snapshot.objects:
        if len(entities) >= settings.graph_max_entities:
            warnings.append("Graph entity limit reached; remaining objects were not added.")
            break
        timestamp = obj.created or obj.last_modified
        file_id = f"file:{obj.path}"
        _new_entity(
            entities, file_id, "File", obj.name,
            {
                "path": obj.path,
                "gcs_uri": obj.gcs_uri,
                "format": obj.extension.upper() or "NO EXTENSION",
                "category": obj.category,
                "size_bytes": obj.size_bytes,
                "storage_class": obj.storage_class,
                "object_generation": obj.generation,
            },
            obj.path, timestamp,
        )
        fmt = obj.extension or "none"
        format_id = f"format:{fmt}"
        _new_entity(
            entities, format_id, "Format", fmt.upper(),
            {"extension": fmt}, obj.path, timestamp,
        )
        _new_relationship(
            relationships, file_id, format_id, "of_format",
            "gcs_object_extension", obj.path, obj.generation, timestamp,
            "GCS object extension",
        )
        chain = _prefix_chain(obj.prefix or "")
        for index, prefix in enumerate(chain):
            folder_id = f"folder:{prefix}"
            _new_entity(
                entities, folder_id, "Folder", prefix.rstrip("/").rsplit("/", 1)[-1],
                {"prefix": prefix, "gcs_uri": f"gs://{settings.gcs_bucket}/{prefix}"},
                obj.path, timestamp,
            )
            if index == 0:
                _new_relationship(
                    relationships, folder_id, "folder:root", "child_of",
                    "gcs_prefix_hierarchy", None, None, None,
                    "Top-level GCS prefix (static)",
                )
            else:
                _new_relationship(
                    relationships, folder_id, f"folder:{chain[index - 1]}", "child_of",
                    "gcs_prefix_hierarchy", None, None, None,
                    "GCS prefix hierarchy (static)",
                )
        if chain:
            _new_relationship(
                relationships, file_id, f"folder:{chain[-1]}", "contained_in",
                "gcs_object_path", obj.path, obj.generation, timestamp,
                "GCS object path prefix",
            )

    # Root folder entity only when real prefixes created a static hierarchy edge.
    if any(rel.target == "folder:root" for rel in relationships.values()):
        _new_entity(
            entities, "folder:root", "Folder", settings.gcs_bucket,
            {"prefix": "", "gcs_uri": f"gs://{settings.gcs_bucket}/"}, None, None,
        )

    for record in records:
        obj = by_path.get(record.gcs_object_path)
        if obj is None or record.processing_status != "success":
            continue
        if len(relationships) >= settings.graph_max_relationships:
            warnings.append("Graph relationship limit reached; remaining records were not added.")
            break
        timestamp = obj.created or obj.last_modified
        file_id = f"file:{obj.path}"
        metadata = record.extracted_metadata or {}
        details = metadata.get("details") or {}
        semantic: dict[str, set[str]] = defaultdict(set)
        for name in metadata.get("numerical_fields") or []:
            semantic[str(name)].add("numerical")
        for name in metadata.get("categorical_fields") or []:
            semantic[str(name)].add("categorical")
        for column in metadata.get("columns") or []:
            column = str(column)
            field_id = f"field:{normalize_key(column)}"
            _new_entity(
                entities, field_id, "Field", column,
                {"normalized_name": normalize_key(column), "semantic_types": sorted(semantic.get(column, set()))},
                obj.path, timestamp,
            )
            _new_relationship(
                relationships, file_id, field_id, "has_field",
                "phase3_extracted_columns", obj.path, obj.generation, timestamp,
                "Phase 3 extracted column name",
            )
        for table in metadata.get("tables") or []:
            table = str(table)
            if record.file_format in _SPREADSHEET_FORMATS:
                entity_type, rel_type, method = "Table", "has_table", "phase3_extracted_sheets"
            elif record.file_format == "zip":
                entity_type, rel_type, method = "ArchiveMember", "contains_member", "phase3_archive_members"
            elif table.lower() in _NON_TABLE_FRAME_NAMES:
                continue  # synthetic frame name, not a real table
            else:
                continue
            member_id = f"member:{obj.path}:{table}"
            _new_entity(
                entities, member_id, entity_type, table,
                {"source_path": obj.path, "archive_entries": details.get("archive_entries")},
                obj.path, timestamp,
            )
            _new_relationship(
                relationships, file_id, member_id, rel_type,
                method, obj.path, obj.generation, timestamp,
                f"Phase 3 extracted {entity_type.lower()} name",
            )

    graph = nx.DiGraph()
    for entity in entities.values():
        graph.add_node(entity.id, entity_type=entity.entity_type, name=entity.name)
    for rel in relationships.values():
        if rel.source in entities and rel.target in entities:
            graph.add_edge(rel.source, rel.target, relationship_type=rel.relationship_type, id=rel.id)

    state = _analyse(
        graph, entities, relationships,
        signature=_signature(snapshot, records),
        source_files=len(snapshot.objects),
        processed_records=len(records),
        persistence=persistence,
        warnings=warnings,
    )
    logger.info(
        "Graph built: %d entities, %d relationships, %d components",
        len(entities), len(relationships), state.statistics.connected_components,
    )
    return state


def _analyse(
    graph: nx.DiGraph,
    entities: dict[str, S.GraphEntity],
    relationships: dict[str, S.GraphRelationship],
    signature: str,
    source_files: int,
    processed_records: int,
    persistence: str,
    warnings: list[str],
) -> GraphState:
    undirected = nx.Graph(graph)
    n = undirected.number_of_nodes()
    degrees = dict(undirected.degree())
    degree_centrality = nx.degree_centrality(undirected) if n else {}
    if n <= 300:
        betweenness = nx.betweenness_centrality(undirected) if n else {}
    else:
        betweenness = nx.betweenness_centrality(undirected, k=min(100, n), seed=42)
    pagerank = nx.pagerank(undirected, alpha=0.85) if n and undirected.number_of_edges() else {}

    for entity in entities.values():
        entity.degree = int(degrees.get(entity.id, 0))
        entity.metrics = {
            "degree": float(entity.degree),
            "degree_centrality": round(degree_centrality.get(entity.id, 0), 6),
            "betweenness_centrality": round(betweenness.get(entity.id, 0), 6),
            "pagerank": round(pagerank.get(entity.id, 0), 6),
        }

    components = list(nx.connected_components(undirected)) if n else []
    entity_types = Counter(entity.entity_type for entity in entities.values())
    relationship_types = Counter(rel.relationship_type for rel in relationships.values())
    timestamped = [rel for rel in relationships.values() if rel.event_timestamp]
    static_count = len(relationships) - len(timestamped)
    dates = sorted({_date(rel.event_timestamp) for rel in timestamped if _date(rel.event_timestamp)})

    quality_warnings = list(warnings)
    if static_count:
        quality_warnings.append(f"{static_count} relationships are static (no event timestamp) and excluded from temporal analytics.")
    if not dates:
        quality_warnings.append("No timestamped relationships available; temporal analytics are limited.")
    quality_warnings.append("Only file-metadata timestamps exist; no business event timestamps are available.")

    statistics = S.GraphStatistics(
        entity_count=len(entities),
        relationship_count=len(relationships),
        entity_types=dict(entity_types),
        relationship_types=dict(relationship_types),
        connected_components=len(components),
        graph_density=round(nx.density(undirected), 6),
        average_degree=round(sum(degrees.values()) / n, 3) if n else 0,
        top_entities=sorted(entities.values(), key=lambda e: (-e.degree, e.name))[:8],
        centrality={
            "degree": [
                {"id": e, "name": entities[e].name, "value": round(degree_centrality.get(e, 0), 6)}
                for e, _ in sorted(degree_centrality.items(), key=lambda item: -item[1])[:10]
            ],
            "betweenness": [
                {"id": e, "name": entities[e].name, "value": round(betweenness.get(e, 0), 6)}
                for e, _ in sorted(betweenness.items(), key=lambda item: -item[1])[:10]
            ],
            "pagerank": [
                {"id": e, "name": entities[e].name, "value": round(pagerank.get(e, 0), 6)}
                for e, _ in sorted(pagerank.items(), key=lambda item: -item[1])[:10]
            ],
        },
        temporal_coverage={
            "first": dates[0] if dates else None,
            "last": dates[-1] if dates else None,
            "days_with_events": len(dates),
            "timestamp_kind": S.FILE_TIMESTAMP_KIND,
            "timestamped_relationships": len(timestamped),
            "static_relationships": static_count,
        },
        data_quality_warnings=quality_warnings,
    )

    timeline = _timeline(entities, relationships)
    communities, community_reason = _communities(undirected, entities)
    duplicates = _duplicates(entities)

    return GraphState(
        graph=graph,
        entities=entities,
        relationships=relationships,
        statistics=statistics,
        timeline=timeline,
        communities=communities,
        community_reason=community_reason,
        duplicates=duplicates,
        signature=signature,
        source_files=source_files,
        processed_records=processed_records,
        persistence=persistence,
        warnings=quality_warnings,
    )


def _timeline(
    entities: dict[str, S.GraphEntity],
    relationships: dict[str, S.GraphRelationship],
) -> list[S.GraphTimelinePoint]:
    by_date: dict[str, int] = Counter()
    for rel in relationships.values():
        day = _date(rel.event_timestamp)
        if day:
            by_date[day] += 1
    first_seen: dict[str, int] = Counter()
    for entity in entities.values():
        day = _date(entity.first_seen)
        if day:
            first_seen[day] += 1
    dates = sorted(set(by_date) | set(first_seen))
    cumulative_entities = cumulative_relationships = 0
    points: list[S.GraphTimelinePoint] = []
    for day in dates:
        cumulative_entities += first_seen[day]
        cumulative_relationships += by_date[day]
        active = sum(
            1 for entity in entities.values()
            if entity.first_seen and _date(entity.first_seen) <= day
            and (not entity.last_seen or _date(entity.last_seen) >= day)
        )
        points.append(S.GraphTimelinePoint(
            date=day,
            new_entities=first_seen[day],
            relationships_created=by_date[day],
            active_entities=active,
            entity_count=cumulative_entities,
            relationship_count=cumulative_relationships,
        ))
    return points


def _communities(
    graph: nx.Graph, entities: dict[str, S.GraphEntity]
) -> tuple[list[S.GraphCommunity], str | None]:
    n = graph.number_of_nodes()
    if n < 3 or graph.number_of_edges() == 0:
        return [], "Community detection requires at least 3 connected entities."
    if n > settings.graph_community_max_nodes:
        return [], f"Community detection skipped above {settings.graph_community_max_nodes} nodes."
    try:
        groups = nx.algorithms.community.greedy_modularity_communities(graph)
    except Exception as exc:  # noqa: BLE001
        return [], f"Community detection unavailable: {type(exc).__name__}"
    return [
        S.GraphCommunity(
            id=index,
            size=len(group),
            members=[entities[member].name for member in list(group)[:12] if member in entities],
            dominant_type=Counter(
                entities[member].entity_type for member in group if member in entities
            ).most_common(1)[0][0] if group else None,
        )
        for index, group in enumerate(sorted(groups, key=lambda g: -len(g))[:20])
    ], None


def _duplicates(entities: dict[str, S.GraphEntity]) -> list[S.DuplicateCandidate]:
    groups: dict[tuple[str, str], list[S.GraphEntity]] = defaultdict(list)
    for entity in entities.values():
        key = normalize_key(entity.name)
        if key:
            groups[(entity.entity_type, key)].append(entity)
    candidates: list[S.DuplicateCandidate] = []
    for (entity_type, key), members in sorted(groups.items()):
        if len(members) < 2:
            continue
        for index, first in enumerate(members[:5]):
            for second in members[index + 1 : 5]:
                shared = set(first.source_refs) & set(second.source_refs)
                candidates.append(S.DuplicateCandidate(
                    entity_a=first.id,
                    entity_b=second.id,
                    match_confidence=1.0 if first.name.strip().lower() == second.name.strip().lower() else 0.85,
                    evidence=f"Same {entity_type} normalized name '{key}'"
                    + (f"; {len(shared)} shared source file(s)" if shared else ""),
                    suggestion="Review manually; ambiguous entities are never auto-merged.",
                ))
    return candidates[:50]


def get_state(refresh: bool = False) -> GraphState:
    """Cached, signature-invalidated graph; no repeated full reconstruction."""
    global _STATE
    repo = repository.get_repository()
    snapshot = gcs_service.get_snapshot()
    records = [r for r in repo.list_processing() if r.processing_status == "success"]
    signature = _signature(snapshot, records)
    with _LOCK:
        if _STATE is not None and not refresh and _STATE.signature == signature:
            return _STATE
    state = build_graph(snapshot, records, repo.persistence)
    try:
        repo.record_graph_generation(
            {
                "id": repository.new_id(),
                "signature": state.signature,
                "entity_count": state.statistics.entity_count,
                "relationship_count": state.statistics.relationship_count,
                "component_count": state.statistics.connected_components,
                "source_files": state.source_files,
            },
            list(state.entities.values()),
            list(state.relationships.values()),
        )
    except Exception:  # noqa: BLE001 - persistence error must never break cached graph analytics
        logger.warning("Could not persist graph generation metadata")
    with _LOCK:
        _STATE = state
    return state


# ---------------------------------------------------------------------------
# Query surface used by the API layer
# ---------------------------------------------------------------------------


def _parse_types(value: str | None) -> set[str] | None:
    if not value:
        return None
    return {part.strip() for part in value.split(",") if part.strip()}


def _in_range(rel: S.GraphRelationship, date_from: str | None, date_to: str | None) -> bool:
    if rel.event_timestamp is None:
        return True  # static relationships remain active
    day = _date(rel.event_timestamp)
    if date_from and day and day < date_from:
        return False
    if date_to and day and day > date_to:
        return False
    return True


def _network(
    state: GraphState,
    entities: Iterable[S.GraphEntity],
    relationships: Iterable[S.GraphRelationship],
    limit_nodes: int,
    limit_edges: int,
    filters: dict[str, str],
) -> S.GraphNetwork:
    """Bounded subnetwork: pick edges first so the returned nodes are connected."""
    entity_list = sorted(entities, key=lambda e: (-e.degree, e.name))
    rel_list = sorted(relationships, key=lambda r: (r.event_timestamp or "", r.id), reverse=True)
    selected_ids: set[str] = set()
    selected_edges: list[S.GraphRelationship] = []
    for rel in rel_list:
        if len(selected_edges) >= limit_edges:
            break
        needed = {rel.source, rel.target} - selected_ids
        if needed and len(selected_ids) + len(needed) > limit_nodes:
            continue
        selected_edges.append(rel)
        selected_ids |= needed
    # Fill remaining node budget with the highest-degree remaining entities.
    for entity in entity_list:
        if len(selected_ids) >= limit_nodes:
            break
        selected_ids.add(entity.id)
    selected_nodes = [e for e in entity_list if e.id in selected_ids]
    visible_ids = {e.id for e in entity_list}
    total_edges = sum(1 for r in rel_list if r.source in visible_ids and r.target in visible_ids)
    return S.GraphNetwork(
        nodes=selected_nodes,
        edges=selected_edges,
        total_nodes=len(entity_list),
        total_edges=total_edges,
        limit_nodes=limit_nodes,
        limit_edges=limit_edges,
        truncated=len(entity_list) > len(selected_nodes) or total_edges > len(selected_edges),
        filters=filters,
    )


def get_status(refresh: bool = False) -> S.GraphStatus:
    state = get_state(refresh)
    return S.GraphStatus(
        built=True,
        entity_count=len(state.entities),
        relationship_count=len(state.relationships),
        source_files=state.source_files,
        processed_records=state.processed_records,
        persistence=state.persistence,
        limitations=LIMITATIONS + state.warnings,
    )


def get_statistics(refresh: bool = False) -> S.GraphStatistics:
    return get_state(refresh).statistics


def list_entities(
    entity_type: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> S.GraphEntitiesPage:
    items = list(get_state().entities.values())
    if entity_type:
        items = [e for e in items if e.entity_type.lower() == entity_type.lower()]
    if search:
        key = search.lower()
        items = [e for e in items if key in e.name.lower() or key in e.id.lower()]
    items.sort(key=lambda e: (-e.degree, e.name))
    return S.GraphEntitiesPage(items=items[offset : offset + limit], total=len(items), limit=limit, offset=offset)


def get_entity(entity_id: str) -> S.GraphEntity | None:
    return get_state().entities.get(entity_id)


def entity_relationships(
    entity_id: str, relationship_type: str | None = None, limit: int = 50
) -> list[S.GraphRelationship]:
    rels = [
        r for r in get_state().relationships.values()
        if r.source == entity_id or r.target == entity_id
    ]
    if relationship_type:
        rels = [r for r in rels if r.relationship_type == relationship_type]
    return sorted(rels, key=lambda r: (r.event_timestamp or "", r.id), reverse=True)[:limit]


def get_network(
    entity_types: str | None = None,
    relationship_types: str | None = None,
    search: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    limit_nodes: int | None = None,
    limit_edges: int | None = None,
    refresh: bool = False,
) -> S.GraphNetwork:
    state = get_state(refresh)
    types = _parse_types(entity_types)
    rel_types = _parse_types(relationship_types)
    rels = [
        r for r in state.relationships.values()
        if (not rel_types or r.relationship_type in rel_types) and _in_range(r, date_from, date_to)
    ]
    ids = {r.source for r in rels} | {r.target for r in rels}
    entities = [state.entities[i] for i in ids if i in state.entities]
    if types:
        entities = [e for e in entities if e.entity_type in types]
        # keep only relationships whose endpoints survive the type filter
        visible = {e.id for e in entities}
        rels = [r for r in rels if r.source in visible and r.target in visible]
    if search:
        key = search.lower()
        matched = {e.id for e in entities if key in e.name.lower() or key in e.id.lower()}
        connected = {r.source for r in rels if r.target in matched} | {r.target for r in rels if r.source in matched}
        entities = [e for e in entities if e.id in matched | connected]
        visible = {e.id for e in entities}
        rels = [r for r in rels if r.source in visible and r.target in visible]
    filters = {k: v for k, v in {
        "entity_types": entity_types, "relationship_types": relationship_types,
        "search": search, "date_from": date_from, "date_to": date_to,
    }.items() if v}
    return _network(
        state, entities, rels,
        limit_nodes or settings.graph_default_node_limit,
        limit_edges or settings.graph_default_edge_limit,
        filters,
    )


def get_entity_network(
    entity_id: str, depth: int = 1, limit_nodes: int | None = None, limit_edges: int | None = None
) -> S.GraphNetwork:
    state = get_state()
    if entity_id not in state.entities:
        return S.GraphNetwork(limit_nodes=limit_nodes or 20, limit_edges=limit_edges or 50,
                              filters={"entity_id": entity_id})
    levels = {entity_id: 0}
    frontier = [entity_id]
    for level in range(1, max(1, min(depth, 3)) + 1):
        next_frontier: list[str] = []
        for node in frontier:
            for neighbour in state.graph.successors(node):
                if neighbour not in levels:
                    levels[neighbour] = level
                    next_frontier.append(neighbour)
            for neighbour in state.graph.predecessors(node):
                if neighbour not in levels:
                    levels[neighbour] = level
                    next_frontier.append(neighbour)
        frontier = next_frontier
    visible = set(levels)
    entities = [state.entities[i] for i in visible if i in state.entities]
    rels = [r for r in state.relationships.values() if r.source in visible and r.target in visible]
    return _network(state, entities, rels,
                    limit_nodes or settings.graph_default_node_limit,
                    limit_edges or settings.graph_default_edge_limit,
                    {"entity_id": entity_id, "depth": str(depth)})


def list_relationships(
    relationship_type: str | None = None,
    source_file: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> S.GraphRelationshipsPage:
    items = list(get_state().relationships.values())
    if relationship_type:
        items = [r for r in items if r.relationship_type == relationship_type]
    if source_file:
        items = [r for r in items if r.source_file and source_file in r.source_file]
    items = [r for r in items if _in_range(r, date_from, date_to)]
    items.sort(key=lambda r: (r.event_timestamp or "", r.id), reverse=True)
    return S.GraphRelationshipsPage(items=items[offset : offset + limit], total=len(items), limit=limit, offset=offset)


def get_timeline(date_from: str | None = None, date_to: str | None = None) -> list[S.GraphTimelinePoint]:
    return [
        point for point in get_state().timeline
        if (not date_from or point.date >= date_from) and (not date_to or point.date <= date_to)
    ]


def get_analytics(refresh: bool = False) -> S.GraphAnalytics:
    state = get_state(refresh)
    distribution = [
        {"type": key, "count": value}
        for key, value in sorted(state.statistics.relationship_types.items(), key=lambda item: -item[1])
    ]
    return S.GraphAnalytics(
        statistics=state.statistics,
        timeline=state.timeline,
        relationship_distribution=distribution,
        entity_activity=[S.TimePoint(date=p.date, value=p.new_entities) for p in state.timeline],
        network_growth=[S.TimePoint(date=p.date, value=p.relationship_count) for p in state.timeline],
        communities_available=bool(state.communities),
        community_reason=state.community_reason,
        limitations=LIMITATIONS + state.warnings,
    )


def get_snapshot(as_of: str | None = None, limit_nodes: int | None = None) -> S.GraphSnapshot:
    state = get_state()
    rels = [
        r for r in state.relationships.values()
        if r.event_timestamp is None or (as_of and _date(r.event_timestamp) <= as_of)
    ]
    visible = {r.source for r in rels} | {r.target for r in rels}
    entities = [state.entities[i] for i in visible if i in state.entities]
    network = _network(state, entities, rels,
                       limit_nodes or settings.graph_default_node_limit,
                       settings.graph_default_edge_limit,
                       {"as_of": as_of or ""})
    timestamped = [r for r in rels if r.event_timestamp]
    return S.GraphSnapshot(
        as_of=as_of,
        network=network,
        event_count=len(timestamped),
        entity_count=len(entities),
        relationship_count=len(rels),
        limitation=(
            "Snapshot uses GCS file metadata timestamps, not business event timestamps."
            if timestamped else "No timestamped relationships available; only static relationships are shown."
        ),
    )


def get_communities() -> tuple[list[S.GraphCommunity], str | None]:
    state = get_state()
    return state.communities, state.community_reason


def get_duplicate_candidates() -> list[S.DuplicateCandidate]:
    return get_state().duplicates
