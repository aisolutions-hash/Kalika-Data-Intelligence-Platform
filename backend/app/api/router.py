from fastapi import APIRouter

from app.api.endpoints import auth, folders, gcs, graph, health, meta, overview, processing, reports, rl, uploads, xai
from app.core.config import settings

api_router = APIRouter(prefix=settings.api_v1_prefix)
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(overview.router)
api_router.include_router(gcs.router)
api_router.include_router(folders.router)
api_router.include_router(uploads.router)
api_router.include_router(processing.router)
api_router.include_router(graph.router)
api_router.include_router(rl.router)
api_router.include_router(xai.router)
api_router.include_router(reports.router)
api_router.include_router(meta.router)
