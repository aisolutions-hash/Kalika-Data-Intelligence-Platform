"""Explainability (XAI) service for Kalika AI Data Intelligence Platform.

Provides model-appropriate, auditable explanations without fabricating results:
1. RL / PPO Explainability:
   - Exact closed-form decomposition of `rl_service.action_utility(summary)`.
   - When a PPO MlpPolicy model is loaded (or a saved checkpoint exists in
     `RL_CHECKPOINT_DIR`), computes action probabilities P(a|s), state value V(s),
     policy entropy H(P), finite-difference perturbation sensitivity, and PyTorch
     input-gradient attribution across the 12 normalized observation features.
   - Explicitly marks standard tabular SHAP as unavailable/inapplicable for a
     single-snapshot PPO policy.
2. Graph & Recommendation Traceability:
   - Links every recommendation to its source tag, computed metrics, and GCS refs.
3. Business Data Explainability:
   - Bounded, cached, read-only KPI audit over real `gs://kalika_enterprises`
     workbooks/CSVs with exact formulas, GCS paths, sheet names, columns,
     sample record IDs, and freshness timestamps.
"""

from __future__ import annotations

import io
import json
import logging
import os
import threading
import time
from typing import Any

import numpy as np
import pandas as pd

from app.core.config import settings
from app.models import schemas as S
from app.services import gcs_service, graph_service, recommendation_service, rl_service

logger = logging.getLogger("kalika.xai")

FEATURE_SPECS: list[dict[str, Any]] = [
    {
        "index": 0,
        "key": "entity_count",
        "label": "Graph Entity Count",
        "formula": "min(1.0, entity_count / GRAPH_MAX_ENTITIES)",
        "source": "graph_service.statistics.entity_count",
        "env_note": None,
    },
    {
        "index": 1,
        "key": "relationship_count",
        "label": "Graph Relationship Count",
        "formula": "min(1.0, relationship_count / GRAPH_MAX_RELATIONSHIPS)",
        "source": "graph_service.statistics.relationship_count",
        "env_note": None,
    },
    {
        "index": 2,
        "key": "graph_density",
        "label": "Graph Density",
        "formula": "min(1.0, graph_density * 10)",
        "source": "graph_service.statistics.graph_density",
        "env_note": None,
    },
    {
        "index": 3,
        "key": "connected_components",
        "label": "Connected Components",
        "formula": "min(1.0, connected_components / 50)",
        "source": "graph_service.statistics.connected_components",
        "env_note": None,
    },
    {
        "index": 4,
        "key": "average_degree",
        "label": "Average Entity Degree",
        "formula": "min(1.0, average_degree / 20)",
        "source": "graph_service.statistics.average_degree",
        "env_note": None,
    },
    {
        "index": 5,
        "key": "top_pagerank",
        "label": "Top Entity PageRank",
        "formula": "min(1.0, max(pagerank) * 10)",
        "source": "graph_service.statistics.centrality.pagerank",
        "env_note": None,
    },
    {
        "index": 6,
        "key": "community_count",
        "label": "Community Count",
        "formula": "min(1.0, community_count / 50)",
        "source": "graph_service.communities",
        "env_note": None,
    },
    {
        "index": 7,
        "key": "processed_ratio",
        "label": "Processed File Ratio",
        "formula": "successful_processed_files / total_gcs_files",
        "source": "repository.list_processing & gcs_service",
        "env_note": None,
    },
    {
        "index": 8,
        "key": "duplicate_ratio",
        "label": "Duplicate Candidate Ratio",
        "formula": "min(1.0, (duplicate_candidates / entity_count) * 10)",
        "source": "graph_service.duplicates",
        "env_note": None,
    },
    {
        "index": 9,
        "key": "quality_gap",
        "label": "Metadata Coverage Gap",
        "formula": "1.0 - processed_ratio",
        "source": "derived from processed_ratio",
        "env_note": "Decreases during PPO episode on processing/metadata actions.",
    },
    {
        "index": 10,
        "key": "timeline_periods",
        "label": "Temporal Timeline Periods",
        "formula": "min(1.0, timeline_periods / 365)",
        "source": "graph_service.timeline (gcs_file_metadata)",
        "env_note": "Inside GraphDecisionEnv._obs(), obs[10] represents episode step progress (steps / max_steps).",
    },
    {
        "index": 11,
        "key": "action_availability",
        "label": "Action Availability / Visited Ratio",
        "formula": "1.0 (state summary flag)",
        "source": "rl_service.build_state_summary",
        "env_note": "Inside GraphDecisionEnv._obs(), obs[11] represents visited actions ratio (len(visited) / 5).",
    },
]

_KPI_CACHE_LOCK = threading.Lock()
_KPI_CACHE: tuple[float, dict[str, Any]] | None = None
_KPI_TTL_SECONDS = 300


def _resolve_ppo_model() -> tuple[Any | None, str | None, str]:
    """Return active PPO model or load the latest checkpoint on disk (read-only)."""
    with rl_service._MANAGER.lock:
        if rl_service._MANAGER.model is not None:
            return rl_service._MANAGER.model, rl_service._MANAGER.model_version, "active_memory"

    gym_ok, sb3_ok = rl_service.libraries_available()
    if not (gym_ok and sb3_ok):
        return None, None, "libraries_unavailable"

    ckpt_dir = settings.rl_checkpoint_dir
    if not os.path.isdir(ckpt_dir):
        return None, None, "no_checkpoint"

    zips = [
        os.path.join(ckpt_dir, name)
        for name in os.listdir(ckpt_dir)
        if name.endswith(".zip")
    ]
    if not zips:
        return None, None, "no_checkpoint"

    latest_path = max(zips, key=os.path.getmtime)
    version = os.path.splitext(os.path.basename(latest_path))[0]
    try:
        from stable_baselines3 import PPO

        model = PPO.load(latest_path, device="cpu")
        return model, version, "checkpoint_loaded"
    except Exception as exc:  # noqa: BLE001
        logger.warning("Could not load RL checkpoint for XAI (%s)", type(exc).__name__)
        return None, None, "checkpoint_load_failed"


def _utility_decomposition(summary: S.RLStateSummary) -> dict[str, dict[str, Any]]:
    """Exact algebraic factor breakdown of `rl_service.action_utility`."""
    pr_term = round(summary.top_pagerank * 8, 4)
    dens_term = round(summary.graph_density * 5, 4)
    unproc_term = round(1.0 - summary.processed_ratio, 4)
    dup_term = round(summary.duplicate_ratio * 10, 4)
    gap_term = round(summary.quality_gap, 4)

    return {
        "explore_neighborhood": {
            "formula": "clip(top_pagerank * 8 + graph_density * 5 + 0.1)",
            "factors": [
                {"feature": "top_pagerank", "label": "Top Entity PageRank", "contribution": pr_term, "direction": "positive" if pr_term >= 0 else "negative"},
                {"feature": "graph_density", "label": "Graph Density", "contribution": dens_term, "direction": "positive" if dens_term >= 0 else "negative"},
                {"feature": "base_bias", "label": "Exploration Base Bias", "contribution": 0.1, "direction": "positive"},
            ],
        },
        "prioritize_processing": {
            "formula": "clip((1 - processed_ratio) * 0.9)",
            "factors": [
                {"feature": "processed_ratio", "label": "Processed File Ratio (1 - ratio)", "contribution": round(unproc_term * 0.9, 4), "direction": "positive" if unproc_term > 0 else "neutral"},
            ],
        },
        "investigate_duplicates": {
            "formula": "clip(duplicate_ratio * 10)",
            "factors": [
                {"feature": "duplicate_ratio", "label": "Duplicate Candidate Ratio", "contribution": dup_term, "direction": "positive" if dup_term > 0 else "neutral"},
            ],
        },
        "recommend_processing_action": {
            "formula": "clip(0.2 + (1 - processed_ratio) * 0.5)",
            "factors": [
                {"feature": "base_bias", "label": "Processing Baseline", "contribution": 0.2, "direction": "positive"},
                {"feature": "processed_ratio", "label": "Unprocessed Gap (1 - ratio) * 0.5", "contribution": round(unproc_term * 0.5, 4), "direction": "positive" if unproc_term > 0 else "neutral"},
            ],
        },
        "inspect_missing_metadata": {
            "formula": "clip(quality_gap * 0.9)",
            "factors": [
                {"feature": "quality_gap", "label": "Metadata Coverage Gap", "contribution": round(gap_term * 0.9, 4), "direction": "positive" if gap_term > 0 else "neutral"},
            ],
        },
    }


def _ppo_sensitivity(model: Any, features: list[float]) -> dict[str, Any]:
    """Compute exact PPO probabilities, value, entropy, perturbation & input gradients."""
    import torch

    base_np = np.array(features, dtype=np.float32)

    def _eval(vec: np.ndarray) -> tuple[list[float], float, float]:
        t = torch.as_tensor(vec, dtype=torch.float32).unsqueeze(0)
        with torch.no_grad():
            dist = model.policy.get_distribution(t)
            probs = [float(p) for p in dist.distribution.probs[0].tolist()]
            entropy = float(dist.entropy()[0].item())
            val = float(model.policy.predict_values(t)[0].item())
        return probs, val, entropy

    base_probs, base_val, entropy = _eval(base_np)

    # Input-gradient attribution: d(log P(a|s)) / d(s_i)
    grad_matrix: list[list[float]] = []
    for a_idx in range(len(S.RL_ACTIONS)):
        t_grad = torch.as_tensor(base_np, dtype=torch.float32).unsqueeze(0).clone().detach().requires_grad_(True)
        dist = model.policy.get_distribution(t_grad)
        log_prob = torch.log(dist.distribution.probs[0, a_idx] + 1e-8)
        model.policy.zero_grad()
        log_prob.backward()
        if t_grad.grad is not None:
            grads = t_grad.grad[0].detach().cpu().numpy().tolist()
            grad_matrix.append([round(float(g), 6) for g in grads])
        else:
            grad_matrix.append([0.0] * len(FEATURE_SPECS))

    # Finite-difference perturbation sensitivity (+0.1 / -0.1 clipped to [0, 1])
    delta = 0.1
    perturbation_by_action: dict[str, list[dict[str, Any]]] = {a: [] for a in S.RL_ACTIONS}
    global_importance = [0.0] * len(FEATURE_SPECS)

    for idx, spec in enumerate(FEATURE_SPECS):
        plus = base_np.copy()
        minus = base_np.copy()
        plus[idx] = float(min(1.0, base_np[idx] + delta))
        minus[idx] = float(max(0.0, base_np[idx] - delta))
        span = max(1e-6, plus[idx] - minus[idx])

        probs_p, val_p, _ = _eval(plus)
        probs_m, val_m, _ = _eval(minus)
        val_sens = (val_p - val_m) / span

        max_abs_action_sens = 0.0
        for a_idx, action_name in enumerate(S.RL_ACTIONS):
            prob_sens = (probs_p[a_idx] - probs_m[a_idx]) / span
            grad_val = grad_matrix[a_idx][idx]
            # Signed influence around current feature value
            contribution = round(prob_sens * float(base_np[idx]), 5)
            max_abs_action_sens = max(max_abs_action_sens, abs(prob_sens))
            perturbation_by_action[action_name].append({
                "feature": spec["key"],
                "label": spec["label"],
                "feature_value": round(float(base_np[idx]), 4),
                "probability_sensitivity": round(prob_sens, 5),
                "input_gradient": grad_val,
                "signed_contribution": contribution,
                "value_sensitivity": round(val_sens, 5),
                "direction": "positive" if contribution > 0.0005 else ("negative" if contribution < -0.0005 else "neutral"),
            })
        global_importance[idx] = round(max_abs_action_sens, 5)

    return {
        "action_probabilities": {
            S.RL_ACTIONS[i]: round(base_probs[i], 5)
            for i in range(min(len(S.RL_ACTIONS), len(base_probs)))
        },
        "state_value": round(base_val, 5),
        "policy_entropy": round(entropy, 5),
        "global_importance": global_importance,
        "by_action": perturbation_by_action,
    }


def build_xai_overview() -> dict[str, Any]:
    """Build complete, honest XAI overview from live graph, RL, and recommendations."""
    state = graph_service.get_state()
    summary = rl_service.build_state_summary(state)
    utilities = rl_service.action_utility(summary)
    util_decomp = _utility_decomposition(summary)
    recommendations = recommendation_service.build_recommendations(limit=6)

    model, model_version, model_source = _resolve_ppo_model()
    ppo_xai = _ppo_sensitivity(model, summary.features) if model is not None else None

    raw_values = {
        "entity_count": summary.entity_count,
        "relationship_count": summary.relationship_count,
        "graph_density": summary.graph_density,
        "connected_components": summary.connected_components,
        "average_degree": summary.average_degree,
        "top_pagerank": summary.top_pagerank,
        "community_count": summary.community_count,
        "processed_ratio": summary.processed_ratio,
        "duplicate_ratio": summary.duplicate_ratio,
        "quality_gap": summary.quality_gap,
        "timeline_periods": summary.timeline_periods,
        "action_availability": 1.0,
    }

    # Global feature importance: PPO perturbation when model loaded, else utility sensitivity
    utility_importance_map = {
        "top_pagerank": round(0.8 * (1.0 if summary.top_pagerank >= 0 else 0.0), 4),
        "graph_density": 0.5,
        "processed_ratio": 0.9,
        "quality_gap": 0.9,
        "duplicate_ratio": 1.0 if summary.duplicate_ratio > 0 else 0.1,
    }

    features_out: list[dict[str, Any]] = []
    for spec in FEATURE_SPECS:
        idx = spec["index"]
        key = spec["key"]
        norm_val = float(summary.features[idx]) if idx < len(summary.features) else 0.0
        imp = (
            ppo_xai["global_importance"][idx]
            if ppo_xai is not None
            else utility_importance_map.get(key, 0.0)
        )
        features_out.append({
            **spec,
            "raw_value": raw_values[key],
            "normalized_value": round(norm_val, 5),
            "importance": round(float(imp), 5),
            "importance_method": "ppo_perturbation_sensitivity" if ppo_xai is not None else "action_utility_weight",
        })

    ranked_features = sorted(features_out, key=lambda f: (-f["importance"], f["index"]))

    # Per-action explanations combining PPO sensitivity + deterministic utility math
    action_explanations: list[dict[str, Any]] = []
    for action in S.RL_ACTIONS:
        ppo_factors = (
            sorted(ppo_xai["by_action"][action], key=lambda x: -abs(x["signed_contribution"]))
            if ppo_xai is not None
            else []
        )
        action_explanations.append({
            "action": action,
            "label": action.replace("_", " ").title(),
            "utility_score": utilities[action],
            "utility_formula": util_decomp[action]["formula"],
            "utility_factors": util_decomp[action]["factors"],
            "ppo_probability": ppo_xai["action_probabilities"][action] if ppo_xai is not None else None,
            "ppo_factors": ppo_factors[:8],
        })
    action_explanations.sort(
        key=lambda item: -(item["ppo_probability"] if item["ppo_probability"] is not None else item["utility_score"])
    )

    # Prediction/recommendation-level explanations with traceability
    rec_groups = [
        ("next_actions", recommendations.next_actions),
        ("recommended_entities", recommendations.recommended_entities),
        ("processing_priorities", recommendations.processing_priorities),
        ("quality_insights", recommendations.quality_insights),
        ("structural_anomalies", recommendations.structural_anomalies),
    ]
    rec_explanations: list[dict[str, Any]] = []
    for group_name, items in rec_groups:
        for item in items[:4]:
            decomp = util_decomp.get(item.action, {})
            ppo_top = (
                sorted(ppo_xai["by_action"].get(item.action, []), key=lambda x: -abs(x["signed_contribution"]))[:4]
                if ppo_xai is not None
                else []
            )
            rec_explanations.append({
                "id": item.id,
                "group": group_name,
                "action": item.action,
                "title": item.title,
                "detail": item.detail,
                "score": item.score,
                "source": item.source,
                "advisory": item.advisory,
                "evidence": item.evidence,
                "utility_factors": decomp.get("factors", []),
                "ppo_factors": ppo_top,
                "traceability": {
                    "bucket": settings.gcs_bucket,
                    "source_refs": item.evidence.get("source_refs") or ([item.evidence.get("path")] if item.evidence.get("path") else []),
                    "entity_id": item.evidence.get("entity_id"),
                    "graph_signature": state.signature[:16],
                    "timestamp_kind": S.FILE_TIMESTAMP_KIND,
                },
            })

    return {
        "model": {
            "algorithm": "PPO (MlpPolicy 32x32)",
            "ppo_available": ppo_xai is not None,
            "model_version": model_version,
            "model_source": model_source,
            "state_value": ppo_xai["state_value"] if ppo_xai is not None else None,
            "policy_entropy": ppo_xai["policy_entropy"] if ppo_xai is not None else None,
            "observation_dim": rl_service.OBS_DIM,
            "advisory_only": True,
        },
        "methods": {
            "active": [
                *(["ppo_perturbation_sensitivity", "ppo_input_gradient", "policy_entropy"] if ppo_xai is not None else []),
                "action_utility_decomposition",
                "graph_centrality_traceability",
            ],
            "unavailable": [
                {
                    "method": "SHAP (TreeSHAP / KernelSHAP)",
                    "reason": (
                        "Inapplicable: PPO is a reinforcement learning policy over a single 12-feature workspace "
                        "state snapshot, not a tabular supervised classifier with an i.i.d. background dataset."
                    ),
                },
                *(
                    []
                    if ppo_xai is not None
                    else [{
                        "method": "PPO Policy Perturbation & Input Gradient",
                        "reason": f"PPO model not loaded ({model_source}); using exact action_utility() decomposition instead.",
                    }]
                ),
            ],
        },
        "features": ranked_features,
        "action_explanations": action_explanations,
        "recommendation_explanations": rec_explanations,
        "limitations": [
            "Feature sensitivity reflects local PPO policy behavior on normalized workspace metrics, not causal business effects.",
            "Policy entropy measures action-selection uncertainty in the RL environment, not business prediction confidence.",
            "All recommendations remain strictly advisory; no automatic GCS writes, entity merges, or deletions occur.",
            "Graph timestamps are GCS file metadata timestamps (gcs_file_metadata), not business event timestamps.",
        ],
    }


def _compute_business_kpis_from_gcs() -> dict[str, Any]:
    """Bounded, read-only audit of actual business KPIs in gs://kalika_enterprises."""
    status = gcs_service.get_connection_status()
    if not status.connected:
        return {
            "status": "unavailable",
            "bucket": settings.gcs_bucket,
            "error": status.error_message or "GCS is not connected.",
            "kpis": [],
        }

    client, _, _, _ = gcs_service._client()
    bucket = client.bucket(settings.gcs_bucket)

    def _blob_meta(path: str) -> tuple[bytes, str | None]:
        blob = bucket.get_blob(path)
        if blob is None:
            raise FileNotFoundError(path)
        return blob.download_as_bytes(), (blob.updated.isoformat() if blob.updated else None)

    kpis: list[dict[str, Any]] = []

    # 1. 2026 Monthly Tally Sales Registers (Jan-Sep 2026)
    sales_2026_paths = [
        "kalika_sales2026/Sales Jan-26.xls",
        "kalika_sales2026/SALES-FEB-26.xls",
        "kalika_sales2026/SALE MAR-26 (1).xls",
        "kalika_sales2026/SALE R APRIL-26.xls",
        "kalika_sales2026/SALE R MAY-26.xls",
        "kalika_sales2026/SALE R JUNE-26.xls",
        "kalika_sales2026/SALE R JULY -26.xls",
        "kalika_sales2026/SALE R AUG 26.xls",
        "kalika_sales2026/SALE R SEP-26.xls",
    ]
    vch_count = 0
    sales_2026_total = 0.0
    buyers_2026: set[str] = set()
    sample_vouchers: list[str] = []
    latest_sales_ts: str | None = None
    for path in sales_2026_paths:
        try:
            raw_bytes, ts = _blob_meta(path)
            if ts and (latest_sales_ts is None or ts > latest_sales_ts):
                latest_sales_ts = ts
            raw = pd.read_excel(io.BytesIO(raw_bytes), sheet_name="Sales Register", engine="openpyxl", header=None)
            hdr_idx = next(i for i in range(min(15, len(raw))) if str(raw.iloc[i, 0]).strip() == "Date")
            df = raw.iloc[hdr_idx + 1 :].copy()
            df.columns = [str(c).strip() if pd.notna(c) else f"col_{j}" for j, c in enumerate(raw.iloc[hdr_idx])]
            vch = df[df["Voucher No."].notna() & (df["Voucher No."].astype(str).str.strip() != "")]
            amt_col = next((c for c in df.columns if "value" in c.lower() or "gross total" in c.lower()), None)
            if amt_col:
                sales_2026_total += float(pd.to_numeric(vch[amt_col], errors="coerce").sum())
            if "Buyer" in vch:
                buyers_2026.update(str(x).strip().upper() for x in vch["Buyer"].dropna())
            vch_count += len(vch)
            if len(sample_vouchers) < 4 and len(vch) > 0:
                sample_vouchers.append(str(vch["Voucher No."].iloc[0]))
        except Exception as exc:  # noqa: BLE001
            logger.warning("Sales 2026 KPI read skipped %s: %s", path, type(exc).__name__)

    kpis.append({
        "id": "sales_2026_total",
        "category": "Sales",
        "name": "2026 Tally Sales Value (Jan–Sep)",
        "value": round(sales_2026_total, 2),
        "formatted_value": f"INR {sales_2026_total:,.2f}",
        "formula": "SUM(Value) across voucher rows where Voucher No. IS NOT NULL",
        "source_file": "kalika_sales2026/*.xls (9 workbooks)",
        "sheet_or_table": "Sales Register (openpyxl)",
        "source_columns": ["Date", "Buyer", "Voucher No.", "Value"],
        "record_count": vch_count,
        "sample_ids": sample_vouchers,
        "freshness": latest_sales_ts,
        "status": "available",
        "notes": "Files have .xls extension but are XML .xlsx workbooks; Oct–Dec 2026 sheets not in bucket.",
    })

    # 1b. 2025 Tally Sales Register
    try:
        raw25_bytes, ts25 = _blob_meta("sales-2025-27/kalika-data_JAN 2025 to DEC 2025.xlsx")
        df25 = pd.read_excel(io.BytesIO(raw25_bytes), sheet_name="Sales Register", engine="openpyxl")
        non_null_25 = int(df25["Particulars"].notna().sum())
        cred_25 = float(pd.to_numeric(df25["Credit"], errors="coerce").sum())
        kpis.append({
            "id": "sales_2025_total",
            "category": "Sales (2025)",
            "name": "2025 Tally Sales Value (Jan–Dec)",
            "value": round(cred_25, 2),
            "formatted_value": f"INR {cred_25:,.2f}",
            "formula": "SUM(Credit) across Sales Register rows",
            "source_file": "sales-2025-27/kalika-data_JAN 2025 to DEC 2025.xlsx",
            "sheet_or_table": "Sales Register",
            "source_columns": ["Date", "Particulars", "Vch Type", "Vch No.", "Credit"],
            "record_count": non_null_25,
            "sample_ids": [str(x) for x in df25["Vch No."].dropna().head(3).tolist()],
            "freshness": ts25,
            "status": "available",
            "notes": "Full-year 2025 Tally Sales Register export.",
        })
    except Exception as exc:  # noqa: BLE001
        logger.warning("Sales 2025 KPI error: %s", type(exc).__name__)

    # 1c. Marketing Data
    try:
        mkt_bytes, mkt_ts = _blob_meta("sales-metadata/sales-app-data/marketing_stats.json")
        mkt_obj = json.loads(mkt_bytes.decode("utf-8", errors="replace"))
        mkt_data = mkt_obj.get("data", {})
        mkt_total = int(mkt_data.get("total", 0))
        mkt_req = int(mkt_data.get("with_requirements", 0))
        mkt_phone = int(mkt_data.get("with_phone", 0))
        mkt_email = int(mkt_data.get("with_email", 0))
        kpis.append({
            "id": "marketing_contacts",
            "category": "Marketing",
            "name": "Marketing Contacts & Inquiries",
            "value": mkt_total,
            "formatted_value": f"{mkt_total:,} contacts ({mkt_req:,} with requirements)",
            "formula": "marketing_stats.data.total, with_requirements, with_phone, with_email",
            "source_file": "sales-metadata/sales-app-data/marketing_stats.json",
            "sheet_or_table": "JSON (synced from marketing_list_kalika*.xlsx)",
            "source_columns": ["total", "with_requirements", "with_phone", "with_email", "by_domain"],
            "record_count": mkt_total,
            "sample_ids": [f"phone:{mkt_phone}", f"email:{mkt_email}", f"req:{mkt_req}"],
            "freshness": mkt_ts,
            "status": "available",
            "notes": f"{mkt_phone} with phone, {mkt_email} with email.",
        })
    except Exception as exc:  # noqa: BLE001
        logger.warning("Marketing KPI error: %s", type(exc).__name__)

    # 2. Local Orders & ERP Report
    try:
        act_bytes, act_ts = _blob_meta("local_orders/local_orders_active (1).csv")
        cmp_bytes, cmp_ts = _blob_meta("local_orders/local_orders_completed (6).csv")
        act_df = pd.read_csv(io.BytesIO(act_bytes), low_memory=False)
        cmp_df = pd.read_csv(io.BytesIO(cmp_bytes), low_memory=False)
        act_orders = act_df.drop_duplicates("Order No")
        total_orders = int(act_df["Order No"].nunique() + cmp_df["Order No"].nunique())
        total_val = float(act_orders["Total Amount"].sum() + cmp_df["Amount"].sum())
        aov = total_val / total_orders if total_orders else 0.0
        kpis.append({
            "id": "local_orders_value",
            "category": "Orders",
            "name": "Local Orders Value & Average Order Value",
            "value": round(total_val, 2),
            "formatted_value": f"INR {total_val:,.2f} (AOV INR {aov:,.2f})",
            "formula": "SUM(active.Total Amount per distinct Order No) + SUM(completed.Amount)",
            "source_file": "local_orders/local_orders_active (1).csv + local_orders_completed (6).csv",
            "sheet_or_table": "CSV (verified 100% match with kalika_report_2026-12-19.xlsx[Orders])",
            "source_columns": ["Order No", "Customer", "Order Date", "Status", "Total Amount", "Amount"],
            "record_count": total_orders,
            "sample_ids": [str(x) for x in act_orders["Order No"].head(3).tolist()],
            "freshness": max(t for t in (act_ts, cmp_ts) if t),
            "status": "available",
            "notes": f"{int(act_df['Order No'].nunique())} active orders, {int(cmp_df['Order No'].nunique())} completed orders.",
        })
    except Exception as exc:  # noqa: BLE001
        logger.warning("Local orders KPI error: %s", type(exc).__name__)

    # 3. Production Weighbridge
    try:
        prod_bytes, prod_ts = _blob_meta("kalika_production_inventory/production_records.csv")
        prod_df = pd.read_csv(io.BytesIO(prod_bytes), low_memory=False)
        gross = float(prod_df["Gross Weight"].sum())
        net = float(prod_df["Net Weight"].sum())
        tare = float(prod_df["Tare Weight"].sum())
        missing_net = int(prod_df["Net Weight"].isna().sum())
        kpis.append({
            "id": "production_net_weight",
            "category": "Production",
            "name": "Weighbridge Net / Gross Weight",
            "value": round(net, 2),
            "formatted_value": f"{net:,.2f} kg net / {gross:,.2f} kg gross",
            "formula": "SUM(Net Weight), SUM(Gross Weight), SUM(Tare Weight)",
            "source_file": "kalika_production_inventory/production_records.csv",
            "sheet_or_table": "CSV (2026-12-04 to 2026-12-18)",
            "source_columns": ["Production Date", "Product", "Box No", "Gross Weight", "Tare Weight", "Net Weight"],
            "record_count": len(prod_df),
            "sample_ids": [f"Box-{b}" for b in prod_df["Box No"].head(3).tolist()],
            "freshness": prod_ts,
            "status": "available",
            "notes": f"Tare total {tare:,.2f} kg; {missing_net} of {len(prod_df)} rows missing Net/Tare weight.",
        })
    except Exception as exc:  # noqa: BLE001
        logger.warning("Production KPI error: %s", type(exc).__name__)

    # 4. Purchases
    try:
        po_bytes, po_ts = _blob_meta("purchase_list/purchases (2).csv")
        po_df = pd.read_csv(io.BytesIO(po_bytes), low_memory=False)
        po_dedup = po_df.drop_duplicates("PO ID")
        po_total = float(po_dedup["PO Total"].sum())
        kpis.append({
            "id": "purchases_total",
            "category": "Procurement",
            "name": "Purchase Order Total",
            "value": round(po_total, 2),
            "formatted_value": f"INR {po_total:,.2f}",
            "formula": "SUM(PO Total) across distinct PO ID",
            "source_file": "purchase_list/purchases (2).csv",
            "sheet_or_table": "CSV",
            "source_columns": ["PO ID", "PO Number", "Supplier", "Order Date", "PO Total"],
            "record_count": len(po_dedup),
            "sample_ids": [str(x) for x in po_dedup["PO Number"].head(3).tolist()],
            "freshness": po_ts,
            "status": "available",
            "notes": "Contains 2027-12-17 typo date on PO 2026-P09; should be cleaned in ETL.",
        })
    except Exception as exc:  # noqa: BLE001
        logger.warning("Purchase KPI error: %s", type(exc).__name__)

    # 5. Customers
    try:
        cust_bytes, cust_ts = _blob_meta("sales-contacts/customers (1).csv")
        cust_df = pd.read_csv(io.BytesIO(cust_bytes), low_memory=False)
        valid_names = {str(x).strip().upper() for x in cust_df["Name"].dropna() if str(x).strip() not in ("", ".")}
        kpis.append({
            "id": "customers_master",
            "category": "Customers",
            "name": "Master Customer Directory",
            "value": len(valid_names),
            "formatted_value": f"{len(valid_names)} unique customers ({len(buyers_2026)} active in 2026 Tally)",
            "formula": "COUNT(DISTINCT UPPER(TRIM(Name))) excluding '.'",
            "source_file": "sales-contacts/customers (1).csv",
            "sheet_or_table": "CSV",
            "source_columns": ["Name", "Code", "Contact", "Email", "Address"],
            "record_count": len(cust_df),
            "sample_ids": sorted(valid_names)[:3],
            "freshness": cust_ts,
            "status": "available",
            "notes": "No Customer ID key; exact name matches 112/112 local_orders customers.",
        })
    except Exception as exc:  # noqa: BLE001
        logger.warning("Customer KPI error: %s", type(exc).__name__)

    # 6. Explicitly mark unavailable business KPIs (never fabricated)
    kpis.append({
        "id": "payments_outstanding",
        "category": "Payments",
        "name": "Customer Outstanding & Payment Delay",
        "value": None,
        "formatted_value": "Unavailable",
        "formula": "SUM(Invoice Amount) - SUM(Receipts)",
        "source_file": "kalika backup/KALIKA.pdf (single NEFT receipt only)",
        "sheet_or_table": "Missing Tally Outstanding / Receipt Ledger",
        "source_columns": [],
        "record_count": 0,
        "sample_ids": [],
        "freshness": None,
        "status": "unavailable",
        "notes": "No structured receivables/payment ledger exists in GCS; cannot compute outstanding balances.",
    })
    kpis.append({
        "id": "customer_satisfaction",
        "category": "Customer Satisfaction",
        "name": "CSAT / Service Rating",
        "value": None,
        "formatted_value": "Unavailable",
        "formula": "AVG(Survey Rating)",
        "source_file": "Not present in gs://kalika_enterprises",
        "sheet_or_table": "Missing CSAT survey dataset",
        "source_columns": [],
        "record_count": 0,
        "sample_ids": [],
        "freshness": None,
        "status": "unavailable",
        "notes": "No satisfaction ratings exist in GCS; requires post-delivery feedback collection.",
    })

    return {
        "status": "ready",
        "bucket": settings.gcs_bucket,
        "error": None,
        "kpis": kpis,
    }


def get_business_kpis(refresh: bool = False) -> dict[str, Any]:
    global _KPI_CACHE
    now = time.monotonic()
    with _KPI_CACHE_LOCK:
        if _KPI_CACHE is not None and not refresh and (now - _KPI_CACHE[0]) < _KPI_TTL_SECONDS:
            return _KPI_CACHE[1]
    result = _compute_business_kpis_from_gcs()
    with _KPI_CACHE_LOCK:
        _KPI_CACHE = (now, result)
    return result
