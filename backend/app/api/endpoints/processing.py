"""Data processing pipeline APIs (bounded batches, real extraction results)."""

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.endpoints._common import call as _call
from app.core.security import AuthContext, admin_access, read_access
from app.models import schemas as S
from app.services import extraction_service, processing_service

router = APIRouter(prefix="/processing", tags=["processing"])


@router.post("/start", response_model=S.ProcessingRunResult)
def start(request: S.ProcessingRunRequest, _: AuthContext = Depends(admin_access)):
    return _call(processing_service.start_run, request=request)


@router.get("/status", response_model=S.ProcessingStatus)
def status(_: AuthContext = Depends(read_access)):
    return processing_service.get_status()


@router.get("/capabilities")
def extraction_capabilities(_: AuthContext = Depends(read_access)):
    return extraction_service.capabilities()


@router.get("/progress")
def processing_progress(_: AuthContext = Depends(read_access)):
    return processing_service.get_progress()


@router.get("/files", response_model=S.ProcessingFilesPage)
def files(
    status: str | None = Query(None, max_length=24),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _: AuthContext = Depends(read_access),
):
    if status and status not in S.PROCESSING_STATUSES:
        raise HTTPException(
            status_code=400,
            detail={"code": "invalid_status", "message": f"Status must be one of {', '.join(S.PROCESSING_STATUSES)}."},
        )
    items, total = processing_service.list_files(status=status, limit=limit, offset=offset)
    return S.ProcessingFilesPage(items=items, total=total, limit=limit, offset=offset)


@router.get("/files/{record_id}", response_model=S.FileProcessing)
def file_detail(record_id: str, _: AuthContext = Depends(read_access)):
    record = processing_service.get_file(record_id)
    if record is None:
        raise HTTPException(status_code=404, detail={"code": "not_found", "message": "Processing record not found."})
    return record


@router.post("/retry", response_model=S.ProcessingRunResult)
def retry(request: S.ProcessingRetryRequest, _: AuthContext = Depends(admin_access)):
    return _call(processing_service.retry_failed, ids=request.ids)


@router.get("/analytics", response_model=S.ProcessingAnalytics)
def analytics(_: AuthContext = Depends(read_access)):
    return processing_service.get_analytics()


@router.get("/statistics", response_model=S.ProcessingAnalytics)
def extraction_statistics(_: AuthContext = Depends(read_access)):
    """Extraction statistics (reuses the same real analytics derivation)."""
    return processing_service.get_analytics()
