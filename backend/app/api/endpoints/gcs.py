"""Phase 2 — read-only GCS connection, metadata, inventory and statistics APIs."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.api.endpoints._common import call as _call
from app.core.security import AuthContext, read_access
from app.models import schemas as S
from app.services import gcs_service

router = APIRouter(prefix="/gcs", tags=["gcs"])


@router.get("/status", response_model=S.ConnectionStatus)
def connection_status(
    refresh: bool = Query(False, description="Force a fresh connectivity check"),
    _: AuthContext = Depends(read_access),
):
    return gcs_service.get_connection_status(refresh)


@router.get("/bucket", response_model=S.BucketInfo)
def bucket_info(refresh: bool = False, _: AuthContext = Depends(read_access)):
    return _call(gcs_service.get_bucket_info, refresh=refresh)


@router.get("/statistics/files", response_model=S.FileStats)
def file_statistics(refresh: bool = False, _: AuthContext = Depends(read_access)):
    return _call(gcs_service.get_file_stats, refresh=refresh)


@router.get("/statistics/formats", response_model=list[S.FormatDistributionItem])
def format_distribution(refresh: bool = False, _: AuthContext = Depends(read_access)):
    return _call(gcs_service.get_formats, refresh=refresh)


@router.get("/statistics/categories", response_model=list[S.CategoryStatsItem])
def category_statistics(refresh: bool = False, _: AuthContext = Depends(read_access)):
    return _call(gcs_service.get_categories, refresh=refresh)


@router.get("/statistics/storage", response_model=S.StorageStats)
def storage_statistics(refresh: bool = False, _: AuthContext = Depends(read_access)):
    return _call(gcs_service.get_storage, refresh=refresh)


@router.get("/files/recent", response_model=list[S.RecentUpload])
def recent_uploads(
    limit: int = Query(8, ge=1, le=50),
    refresh: bool = False,
    _: AuthContext = Depends(read_access),
):
    return _call(gcs_service.get_recent, limit=limit, refresh=refresh)


@router.get("/files", response_model=S.PaginatedFiles)
def file_inventory(
    page: int = Query(1, ge=1, le=10000),
    page_size: int = Query(50, ge=1, le=500),
    extension: str | None = Query(None, max_length=20),
    category: str | None = Query(None, max_length=40),
    prefix: str | None = Query(None, max_length=200),
    search: str | None = Query(None, max_length=200),
    refresh: bool = False,
    _: AuthContext = Depends(read_access),
):
    return _call(
        gcs_service.get_files,
        refresh=refresh,
        page=page,
        page_size=page_size,
        extension=extension,
        category=category,
        prefix=prefix,
        search=search,
    )


@router.get("/dashboard", response_model=S.GcsDashboard)
def dashboard(
    refresh: bool = Query(False, description="Force a fresh metadata inventory scan"),
    recent_limit: int = Query(8, ge=1, le=50),
    _: AuthContext = Depends(read_access),
):
    """One cached payload for the existing dashboard widgets (metadata only)."""
    return _call(gcs_service.get_dashboard, refresh=refresh, recent_limit=recent_limit)
