"""Phase 5 — RL engine, training, evaluation and advisory recommendations."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.api.endpoints._common import call as _call
from app.core.config import settings
from app.core.security import AuthContext, admin_access, analyst_access, read_access
from app.models import schemas as S
from app.services import recommendation_service, rl_service

router = APIRouter(prefix="/rl", tags=["rl"])

_CONFIG: S.RLTrainingConfig = S.RLTrainingConfig(timesteps=settings.rl_default_timesteps)


@router.get("/status", response_model=S.RLEngineStatus)
def status(_: AuthContext = Depends(read_access)):
    return rl_service.status()


@router.get("/config", response_model=S.RLTrainingConfig)
def get_config(_: AuthContext = Depends(read_access)):
    return _CONFIG


@router.post("/config", response_model=S.RLTrainingConfig)
def set_config(config: S.RLTrainingConfig, _: AuthContext = Depends(admin_access)):
    global _CONFIG
    _CONFIG = config
    return _CONFIG


@router.post("/train", response_model=S.RLTrainingRun, status_code=202)
def train(config: S.RLTrainingConfig | None = None, _: AuthContext = Depends(admin_access)):
    return _call(rl_service.start_training, config=config or _CONFIG)


@router.get("/history", response_model=S.RLHistoryPage)
def history(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _: AuthContext = Depends(read_access),
):
    return _call(rl_service.get_history, limit=limit, offset=offset)


@router.get("/evaluation", response_model=S.RLEvaluation)
def evaluation(version: str | None = Query(None, max_length=64), _: AuthContext = Depends(read_access)):
    return _call(rl_service.get_evaluation, version=version)


@router.get("/recommendations", response_model=S.RLRecommendations)
def recommendations(limit: int = Query(8, ge=1, le=50), _: AuthContext = Depends(read_access)):
    return _call(recommendation_service.build_recommendations, limit=limit)


@router.get("/actions", response_model=S.RLActionsPage)
def actions(
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    _: AuthContext = Depends(read_access),
):
    return _call(rl_service.get_actions, limit=limit, offset=offset)


@router.post("/feedback", response_model=S.RLFeedback, status_code=201)
def feedback(request: S.RLFeedbackRequest, _: AuthContext = Depends(analyst_access)):
    return _call(rl_service.submit_feedback, request=request)


@router.get("/state", response_model=S.RLStateSummary)
def state(_: AuthContext = Depends(read_access)):
    return _call(rl_service.build_state_summary)
