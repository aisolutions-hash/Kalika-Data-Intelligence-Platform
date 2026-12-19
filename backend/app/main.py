"""Kalika AI Data Intelligence — FastAPI entry point (phase 7)."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import settings
from app.models.schemas import HealthResponse


@asynccontextmanager
async def lifespan(_: FastAPI):
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    # GCS credentials are resolved lazily via ADC on the first inventory request.
    yield


app = FastAPI(
    title=settings.app_name,
    description="GCS inventory, uploads, processing, temporal graph, advisory RL, auth, reports and health (phase 7).",
    version="0.7.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/", response_model=HealthResponse, tags=["root"])
def root() -> HealthResponse:
    return HealthResponse(
        service=settings.app_name,
        environment=settings.environment,
        phase=settings.phase,
    )
