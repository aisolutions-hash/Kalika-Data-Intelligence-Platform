"""Secure streaming upload APIs (write-scoped ADC, no silent overwrites)."""

from __future__ import annotations

import threading
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from app.core.config import settings
from app.core.security import AuthContext, admin_access, read_access
from app.models import schemas as S
from app.services import gcs_service, processing_service, repository

router = APIRouter(prefix="/uploads", tags=["uploads"])

MAX_FILES_PER_REQUEST = 10
_JOBS: dict[str, S.UploadJob] = {}
_JOB_LOCK = threading.Lock()


@router.get("/status", response_model=S.UploadCapabilities)
def upload_status(_: AuthContext = Depends(read_access)):
    return gcs_service.get_upload_capabilities()


@router.post("", response_model=S.UploadJob, status_code=201)
async def upload_files(
    files: list[UploadFile] = File(...),
    destination_prefix: str = Form(""),
    overwrite: bool = Form(False),
    trigger_processing: bool = Form(False),
    processing_limit: int = Form(3, ge=1, le=10),
    _: AuthContext = Depends(admin_access),
):
    if not files:
        raise HTTPException(status_code=400, detail={"code": "no_files", "message": "No files were selected."})
    if len(files) > MAX_FILES_PER_REQUEST:
        raise HTTPException(
            status_code=400,
            detail={"code": "too_many_files", "message": f"At most {MAX_FILES_PER_REQUEST} files per upload."},
        )
    capability = gcs_service.get_upload_capabilities()
    if not capability.enabled or not capability.verified:
        raise HTTPException(
            status_code=403,
            detail={
                "code": "upload_permission_denied",
                "message": capability.reason or "GCS object creation is not permitted.",
            },
        )

    job = S.UploadJob(
        id=repository.new_id(),
        bucket=settings.gcs_bucket,
        destination_prefix=gcs_service.normalize_prefix(destination_prefix),
    )
    repo = repository.get_repository()
    for upload in files:
        try:
            item = gcs_service.upload_stream(
                upload.file,
                upload.filename or "",
                destination_prefix,
                content_type=upload.content_type,
                overwrite=overwrite,
            )
        except gcs_service.GCSServiceError as error:
            item = S.UploadResultItem(
                filename=upload.filename or "",
                destination=f"{job.destination_prefix}{upload.filename or ''}",
                status="failed",
                error_code=error.code,
                error_message=error.message,
            )
        job.items.append(item)
        repo.record_upload(
            S.UploadHistoryItem(
                id=repository.new_id(),
                bucket_name=settings.gcs_bucket,
                destination_folder=job.destination_prefix,
                filename=item.filename,
                file_size=item.size_bytes,
                upload_status=item.status,
                uploaded_at=datetime.now(timezone.utc).isoformat(),
                error_message=item.error_message,
            )
        )
    job.status = "completed" if all(item.status == "success" for item in job.items) else "completed_with_errors"
    if trigger_processing and any(item.status == "success" for item in job.items):
        trigger = S.ProcessingTrigger(requested=True)
        try:
            run = processing_service.start_run(
                S.ProcessingRunRequest(limit=processing_limit, prefix=job.destination_prefix)
            )
            trigger.processed = run.processed
            trigger.succeeded = run.succeeded
            trigger.failed = run.failed
            trigger.records_extracted = run.records_extracted
            trigger.run_id = run.run_id
        except Exception as exc:  # noqa: BLE001 - never fail a successful upload because of processing
            trigger.error_message = f"{type(exc).__name__}: {str(exc)[:160]}"
        job.processing = trigger
    job.completed_at = datetime.now(timezone.utc).isoformat()
    with _JOB_LOCK:
        _JOBS[job.id] = job
    return job


@router.get("/jobs/{job_id}", response_model=S.UploadJob)
def get_job(job_id: str, _: AuthContext = Depends(read_access)):
    with _JOB_LOCK:
        job = _JOBS.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail={"code": "job_not_found", "message": "Upload job not found."})
    return job


@router.get("/history", response_model=list[S.UploadHistoryItem])
def upload_history(limit: int = Query(50, ge=1, le=200), _: AuthContext = Depends(read_access)):
    return repository.get_repository().list_uploads()[:limit]
