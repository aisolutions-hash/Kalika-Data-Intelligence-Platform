"""Explainability (XAI) API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.api.endpoints._common import call as _call
from app.core.security import AuthContext, read_access
from app.services import xai_service

router = APIRouter(prefix="/xai", tags=["xai"], dependencies=[Depends(read_access)])


@router.get("/overview")
def xai_overview():
    """Model-appropriate RL/PPO feature importance, action & recommendation explanations."""
    return _call(xai_service.build_xai_overview)


@router.get("/business-kpis")
def business_kpis(refresh: bool = Query(False, description="Force fresh read-only GCS KPI audit")):
    """Audited business KPIs with formulas, GCS source paths, columns, and freshness."""
    return _call(xai_service.get_business_kpis, refresh=refresh)
