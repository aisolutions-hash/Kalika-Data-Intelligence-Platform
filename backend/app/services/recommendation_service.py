"""Advisory decision intelligence layer (phase 5).

Combines computed graph metrics, actual source data, processing status and
(optionally) RL policy preference scores. Every recommendation is tagged with
its source so computed metrics, RL advice and actual data are never confused.
No recommendation triggers GCS writes, merges or automatic processing.
"""

from __future__ import annotations

import hashlib
import json

from app.models import schemas as S
from app.services import graph_service, processing_service, repository, rl_service


def _rid(*parts: object) -> str:
    return hashlib.sha256("|".join(str(part) for part in parts).encode()).hexdigest()[:20]


def _recommendation(
    category: str,
    action: str,
    title: str,
    detail: str,
    score: float,
    source: str,
    evidence: dict,
) -> S.RLRecommendation:
    return S.RLRecommendation(
        id=_rid(category, action, title, json.dumps(evidence, sort_keys=True, default=str)),
        category=category,
        action=action,
        title=title,
        detail=detail,
        score=round(float(score), 4),
        source=source,
        evidence=evidence,
        advisory=True,
    )


def build_recommendations(limit: int = 8) -> S.RLRecommendations:
    state = graph_service.get_state()
    stats = state.statistics
    summary = rl_service.build_state_summary(state)
    utilities = rl_service.action_utility(summary)
    policy = rl_service.policy_scores()
    evaluation = rl_service.get_evaluation()
    status = processing_service.get_status()
    processed_paths = {
        record.gcs_object_path
        for record in repository.get_repository().list_processing()
        if record.processing_status == "success"
    }
    result = S.RLRecommendations(model_version=evaluation.model_version if policy else None)

    # Recommended entities to explore — computed from actual centrality metrics.
    for rank, item in enumerate(stats.centrality.get("pagerank", [])[:limit]):
        entity = state.entities.get(item["id"])
        result.recommended_entities.append(_recommendation(
            "exploration", "explore_neighborhood",
            f"Explore {item['name']}",
            f"Computed PageRank {item['value']:.4f}; degree {entity.degree if entity else 0}. "
            "This is a graph metric, not a business importance claim.",
            item["value"],
            "computed_metric",
            {
                "entity_id": item["id"],
                "entity_type": entity.entity_type if entity else None,
                "pagerank": item["value"],
                "degree": entity.degree if entity else 0,
                "rank": rank + 1,
                "source_refs": (entity.source_refs[:3] if entity else []),
            },
        ))

    # Files worth processing next — real unprocessed GCS files, bounded.
    file_entities = [e for e in state.entities.values() if e.entity_type == "File"]
    unprocessed = [e for e in file_entities if str(e.attributes.get("path")) not in processed_paths]
    unprocessed.sort(key=lambda e: (float(e.attributes.get("size_bytes") or 0), e.name))
    for entity in unprocessed[:limit]:
        fmt = str(entity.attributes.get("format") or "")
        result.processing_priorities.append(_recommendation(
            "processing_priority", "prioritize_processing",
            f"Process {entity.name[:60]}",
            "File is present in the GCS inventory but has no successful processing record. "
            "Advisory priority only — processing must be started explicitly.",
            utilities["prioritize_processing"],
            "computed_metric",
            {
                "path": entity.attributes.get("path"),
                "format": fmt,
                "size_bytes": entity.attributes.get("size_bytes"),
                "generation": entity.attributes.get("object_generation"),
            },
        ))

    # Graph areas with incomplete metadata — derived from real extraction gap.
    result.incomplete_metadata.append(_recommendation(
        "metadata_gap", "inspect_missing_metadata",
        f"{len(unprocessed)} files without extraction metadata",
        "Phase 3 stores derived metadata only; these files have no successful processing record. "
        "No raw document contents are returned or stored.",
        summary.quality_gap,
        "computed_metric",
        {
            "unprocessed_files": len(unprocessed),
            "total_files": len(file_entities),
            "processed_files": len(processed_paths),
            "quality_gap": summary.quality_gap,
        },
    ))

    # Potential structural anomalies — computed observations, not conclusions.
    isolated = [e for e in state.entities.values() if e.degree == 0]
    small_communities = [c for c in state.communities if c.size <= 2]
    if isolated:
        result.structural_anomalies.append(_recommendation(
            "structural_observation", "explore_neighborhood",
            f"{len(isolated)} isolated entities",
            "Entities with degree 0 have no structural relationships in the current graph. "
            "This reflects inventory structure, not a business anomaly judgment.",
            _clip01(len(isolated) / max(1, stats.entity_count)),
            "computed_metric",
            {"isolated_count": len(isolated), "examples": [e.name for e in isolated[:5]]},
        ))
    if small_communities:
        result.structural_anomalies.append(_recommendation(
            "structural_observation", "explore_neighborhood",
            f"{len(small_communities)} small communities",
            "Greedy modularity produced communities with at most 2 entities.",
            _clip01(len(small_communities) / max(1, len(state.communities))),
            "computed_metric",
            {"small_communities": len(small_communities), "total_communities": len(state.communities)},
        ))
    result.structural_anomalies.append(_recommendation(
        "structural_observation", "investigate_duplicates",
        f"{len(state.duplicates)} duplicate candidates",
        "Same normalized entity names detected in different prefixes; manual review required, no auto-merge.",
        _clip01(summary.duplicate_ratio * 10),
        "computed_metric",
        {"duplicate_candidates": len(state.duplicates), "static_relationships": stats.temporal_coverage.get("static_relationships")},
    ))

    # Next actions — RL policy preference if trained, otherwise computed utility.
    source = "rl_recommendation" if policy else "computed_metric"
    scores = policy if policy else utilities
    for action in S.RL_ACTIONS:
        result.next_actions.append(_recommendation(
            "next_action", action,
            action.replace("_", " ").title(),
            ("Policy preference from the trained PPO model (advisory)."
             if policy else "Decision utility computed from real graph/processing metrics (advisory)."),
            scores.get(action, 0),
            source,
            {
                "computed_utility": utilities.get(action),
                "policy_probability": policy.get(action) if policy else None,
                "model_version": evaluation.model_version if policy else None,
            },
        ))
    result.next_actions.sort(key=lambda item: -item.score)

    # Data quality improvement insights — real derived indicators.
    quality = processing_service.get_analytics().data_quality
    for key, value in quality.items():
        result.quality_insights.append(_recommendation(
            "data_quality", "inspect_missing_metadata",
            key.replace("_", " ").title(),
            "Derived from actual extraction runs in this workspace.",
            _clip01(float(value) / 100 if "pct" in key else float(value)),
            "computed_metric",
            {"indicator": key, "value": value, "successful_files": status.successful},
        ))

    result.limitations = [
        "Recommendations are advisory only; no automatic GCS modification, entity merge or processing run is triggered.",
        "All timestamps are GCS file metadata timestamps, not business event timestamps.",
        "RL policy scores are model preferences over a metric-based environment, not business conclusions.",
        *rl_service.status().limitations[:2],
    ]
    return result


def _clip01(value: float) -> float:
    return min(1.0, max(0.0, float(value)))
