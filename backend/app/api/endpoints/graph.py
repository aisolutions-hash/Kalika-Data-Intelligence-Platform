"""Phase 4 — temporal graph APIs (actual graph data only, bounded per request)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.endpoints._common import call as _call
from app.core.config import settings
from app.core.security import AuthContext, read_access
from app.models import schemas as S
from app.services import graph_service

router = APIRouter(prefix="/graph", tags=["graph"], dependencies=[Depends(read_access)])

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"


@router.get("/status", response_model=S.GraphStatus)
def status(refresh: bool = Query(False, description="Force graph reconstruction")):
    return _call(graph_service.get_status, refresh=refresh)


@router.get("/statistics", response_model=S.GraphStatistics)
def statistics(refresh: bool = False):
    return _call(graph_service.get_statistics, refresh=refresh)


@router.get("/entities", response_model=S.GraphEntitiesPage)
def entities(
    entity_type: str | None = Query(None, max_length=40),
    search: str | None = Query(None, max_length=200),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    return _call(graph_service.list_entities, entity_type=entity_type, search=search, limit=limit, offset=offset)


@router.get("/entities/{entity_id}", response_model=S.GraphEntity)
def entity(entity_id: str):
    result = _call(graph_service.get_entity, entity_id=entity_id)
    if result is None:
        raise HTTPException(status_code=404, detail={"code": "entity_not_found", "message": "Entity not found."})
    return result


@router.get("/entities/{entity_id}/relationships", response_model=list[S.GraphRelationship])
def entity_relationships(
    entity_id: str,
    relationship_type: str | None = Query(None, max_length=60),
    limit: int = Query(50, ge=1, le=500),
):
    return _call(
        graph_service.entity_relationships,
        entity_id=entity_id,
        relationship_type=relationship_type,
        limit=limit,
    )


@router.get("/network", response_model=S.GraphNetwork)
def network(
    entity_types: str | None = Query(None, max_length=200),
    relationship_types: str | None = Query(None, max_length=200),
    search: str | None = Query(None, max_length=200),
    date_from: str | None = Query(None, pattern=DATE_PATTERN),
    date_to: str | None = Query(None, pattern=DATE_PATTERN),
    limit_nodes: int = Query(settings.graph_default_node_limit, ge=1, le=300),
    limit_edges: int = Query(settings.graph_default_edge_limit, ge=1, le=1000),
    refresh: bool = False,
):
    return _call(
        graph_service.get_network,
        entity_types=entity_types,
        relationship_types=relationship_types,
        search=search,
        date_from=date_from,
        date_to=date_to,
        limit_nodes=limit_nodes,
        limit_edges=limit_edges,
        refresh=refresh,
    )


@router.get("/network/{entity_id}", response_model=S.GraphNetwork)
def entity_network(
    entity_id: str,
    depth: int = Query(1, ge=1, le=3),
    limit_nodes: int = Query(settings.graph_default_node_limit, ge=1, le=300),
    limit_edges: int = Query(settings.graph_default_edge_limit, ge=1, le=1000),
):
    return _call(
        graph_service.get_entity_network,
        entity_id=entity_id,
        depth=depth,
        limit_nodes=limit_nodes,
        limit_edges=limit_edges,
    )


@router.get("/relationships", response_model=S.GraphRelationshipsPage)
def relationships(
    relationship_type: str | None = Query(None, max_length=60),
    source_file: str | None = Query(None, max_length=300),
    date_from: str | None = Query(None, pattern=DATE_PATTERN),
    date_to: str | None = Query(None, pattern=DATE_PATTERN),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    return _call(
        graph_service.list_relationships,
        relationship_type=relationship_type,
        source_file=source_file,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )


@router.get("/analytics", response_model=S.GraphAnalytics)
def analytics(refresh: bool = False):
    return _call(graph_service.get_analytics, refresh=refresh)


@router.get("/timeline", response_model=list[S.GraphTimelinePoint])
def timeline(
    date_from: str | None = Query(None, pattern=DATE_PATTERN),
    date_to: str | None = Query(None, pattern=DATE_PATTERN),
):
    return _call(graph_service.get_timeline, date_from=date_from, date_to=date_to)


@router.get("/snapshot", response_model=S.GraphSnapshot)
def snapshot(
    date: str | None = Query(None, pattern=DATE_PATTERN),
    limit_nodes: int = Query(settings.graph_default_node_limit, ge=1, le=300),
):
    return _call(graph_service.get_snapshot, as_of=date, limit_nodes=limit_nodes)


@router.get("/communities", response_model=list[S.GraphCommunity])
def communities():
    items, _ = _call(graph_service.get_communities)
    return items


@router.get("/quality/duplicates", response_model=list[S.DuplicateCandidate])
def duplicate_candidates():
    return _call(graph_service.get_duplicate_candidates)
