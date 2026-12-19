from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends

from app.core.config import settings
from app.core.security import AuthContext, read_access
from app.db.database import database_health
from app.models.schemas import HealthResponse
from app.services import extraction_service, gcs_service, graph_service, processing_service, repository, rl_service

router = APIRouter(tags=["health"])


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def _component(name: str, status: str, summary: str, error: str | None = None, details: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "name": name,
        "status": status,
        "summary": summary,
        "error": error,
        "last_checked": _utcnow(),
        "details": details or {},
    }


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        service=settings.app_name,
        environment=settings.environment,
        phase=settings.phase,
    )


@router.get("/health/system")
def system_health(_: AuthContext = Depends(read_access)) -> dict[str, Any]:
    checked_at = _utcnow()
    components: list[dict[str, Any]] = []

    components.append(_component(
        "Backend API",
        "healthy",
        f"Phase {settings.phase} API serving ({settings.environment})",
        details={"auth_enabled": settings.auth_enabled, "jwt_configured": bool(settings.jwt_secret)},
    ))

    gcs_status = gcs_service.get_connection_status()
    components.append(_component(
        "GCS Connection",
        "healthy" if gcs_status.connected else "unavailable",
        f"Bucket gs://{gcs_status.bucket} via {gcs_status.auth_type}" if gcs_status.connected else "GCS connection unavailable",
        error=gcs_status.error_message,
        details={"bucket": gcs_status.bucket, "authenticated": gcs_status.authenticated, "runtime": gcs_status.runtime},
    ))

    if gcs_status.connected:
        upload_cap = gcs_service.get_upload_capabilities()
        perm_status = "healthy" if (gcs_status.list_permission and upload_cap.verified) else ("warning" if gcs_status.list_permission else "unavailable")
        components.append(_component(
            "Bucket Permissions",
            perm_status,
            "Read & write IAM verified" if perm_status == "healthy" else ("Read-only; upload write permission unverified" if perm_status == "warning" else "Missing bucket list permission"),
            error=upload_cap.reason if not upload_cap.verified else None,
            details={"list_permission": gcs_status.list_permission, "upload_verified": upload_cap.verified, "upload_enabled": upload_cap.enabled},
        ))
    else:
        components.append(_component(
            "Bucket Permissions",
            "unavailable",
            "Cannot verify bucket IAM without GCS connection",
            error=gcs_status.error_message,
            details={"list_permission": False, "upload_verified": False, "upload_enabled": settings.upload_enabled},
        ))

    db = database_health()
    components.append(_component(
        "PostgreSQL Database",
        db["status"],
        "Connected with SQLAlchemy pooling" if db["status"] == "healthy" else "Ephemeral runtime mode (PostgreSQL not active)",
        error=db.get("error"),
        details={"configured": db["configured"], "persistence": repository.get_repository().persistence, "pool_size": db.get("pool_size")},
    ))

    caps = extraction_service.capabilities()
    proc_progress = processing_service.get_progress()
    proc_records = len(repository.get_repository().list_processing())
    components.append(_component(
        "Processing Pipeline",
        "healthy" if (caps["video"]["available"] or caps["ocr"]["available"]) else "warning",
        f"{proc_records} records tracked · OCR {'on' if caps['ocr']['available'] else 'unavailable'} · ffprobe {'on' if caps['video']['available'] else 'unavailable'}",
        error=caps["ocr"]["reason"] if not caps["ocr"]["available"] else None,
        details={"ocr_available": caps["ocr"]["available"], "ffprobe_available": caps["video"]["available"], "transcription_available": caps["transcription"]["available"]},
    ))

    if gcs_status.connected:
        try:
            g_status = graph_service.get_status()
            components.append(_component(
                "Graph Engine",
                "healthy",
                f"{g_status.entity_count} entities, {g_status.relationship_count} relationships cached",
                details={"built": g_status.built, "persistence": g_status.persistence},
            ))
        except Exception as exc:  # noqa: BLE001
            components.append(_component("Graph Engine", "unavailable", "Graph engine error", error=type(exc).__name__))
    else:
        components.append(_component("Graph Engine", "warning", "Waiting for GCS inventory connection"))

    gym_ok, sb3_ok = rl_service.libraries_available()
    components.append(_component(
        "RL Library Availability",
        "healthy" if (gym_ok and sb3_ok) else ("warning" if gym_ok else "unavailable"),
        "Gymnasium & Stable-Baselines3 ready" if (gym_ok and sb3_ok) else "RL libraries not importable",
        details={"gymnasium": gym_ok, "stable_baselines3": sb3_ok, "training_enabled": settings.rl_training_enabled},
    ))

    ckpt_dir = settings.rl_checkpoint_dir
    ckpts = [f for f in os.listdir(ckpt_dir) if f.endswith(".zip")] if os.path.isdir(ckpt_dir) else []
    rl_stat = rl_service.status()
    components.append(_component(
        "Model Checkpoints",
        "healthy" if (rl_stat.model_loaded or ckpts) else "warning",
        f"{len(ckpts)} checkpoint file(s) available" if ckpts else "No saved checkpoints yet",
        details={"model_loaded": rl_stat.model_loaded, "checkpoint_count": len(ckpts)},
    ))

    active_proc = proc_progress.get("active")
    bg_busy = rl_stat.training_status == "training" or active_proc is not None
    components.append(_component(
        "Background Jobs",
        "healthy",
        f"Active: {'RL training ' if rl_stat.training_status == 'training' else ''}{'processing batch' if active_proc else ''}".strip() if bg_busy else "Idle · bounded workers ready",
        details={"rl_training_status": rl_stat.training_status, "active_processing": active_proc, "recent_processing_runs": len(proc_progress.get("recent_runs", []))},
    ))

    overall = "unavailable" if any(c["status"] == "unavailable" for c in components) else ("warning" if any(c["status"] == "warning" for c in components) else "healthy")
    return {"status": overall, "checked_at": checked_at, "components": components}
