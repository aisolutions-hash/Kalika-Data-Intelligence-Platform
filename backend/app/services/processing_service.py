"""Processing pipeline orchestration (phase 3).

Discovery → validation → format detection → extraction → cleaning (in
extraction_service) → metadata → status → analytics. Idempotent by
(object path, object generation), bounded batches, no source modification.
"""

from __future__ import annotations

import hashlib
import logging
import threading
import time
from collections import Counter
from datetime import datetime, timezone

from app.core.config import settings
from app.models import schemas as S
from app.services import extraction_service, gcs_service, repository

logger = logging.getLogger("kalika.processing")

_RUNS_LOCK = threading.Lock()
_RECENT_RUNS: list[dict] = []
_ACTIVE_PROGRESS: dict | None = None


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def _record_id(path: str, generation: int | None) -> str:
    return hashlib.sha256(f"{path}:{generation or 0}".encode()).hexdigest()


def _new_record(obj: S.GCSObject) -> S.FileProcessing:
    return S.FileProcessing(
        id=_record_id(obj.path, obj.generation),
        gcs_object_path=obj.path,
        object_generation=obj.generation,
        filename=obj.name,
        file_format=obj.extension or "unknown",
        file_size=obj.size_bytes,
        last_modified=obj.last_modified,
    )


def _process(record: S.FileProcessing, obj: S.GCSObject) -> S.FileProcessing:
    started = time.monotonic()
    record.processing_status = "pending"
    record.processing_started_at = _utcnow()
    record.processing_completed_at = None
    record.error_message = None
    try:
        result = extraction_service.extract_object(obj)
        duration_ms = round((time.monotonic() - started) * 1000, 2)
        details = dict(result.metadata)
        details["processing_duration_ms"] = duration_ms
        record.processing_status = "success"
        record.extracted_records = result.extracted_records
        record.warnings = result.warnings
        record.extracted_metadata = {
            "columns": result.columns,
            "numerical_fields": result.numerical_fields,
            "categorical_fields": result.categorical_fields,
            "tables": result.tables,
            "details": details,
        }
    except extraction_service.UnsupportedFormat as exc:
        record.processing_status = "skipped"
        record.error_message = exc.message
    except extraction_service.ExtractionError as exc:
        record.processing_status = "failed"
        record.error_message = f"{exc.code}: {exc.message}"
    except Exception as exc:  # noqa: BLE001
        record.processing_status = "failed"
        record.error_message = f"unexpected_error: {type(exc).__name__}"
    record.processing_completed_at = _utcnow()
    return record


def _record_run(run: S.ProcessingRunResult) -> None:
    with _RUNS_LOCK:
        _RECENT_RUNS.insert(0, {
            "run_id": run.run_id,
            "discovered": run.discovered,
            "processed": run.processed,
            "succeeded": run.succeeded,
            "failed": run.failed,
            "skipped": run.skipped,
            "records_extracted": run.records_extracted,
            "started_at": run.started_at,
            "completed_at": run.completed_at,
        })
        del _RECENT_RUNS[25:]


def get_progress() -> dict:
    with _RUNS_LOCK:
        return {
            "active": dict(_ACTIVE_PROGRESS) if _ACTIVE_PROGRESS else None,
            "recent_runs": list(_RECENT_RUNS),
        }


def start_run(request: S.ProcessingRunRequest) -> S.ProcessingRunResult:
    global _ACTIVE_PROGRESS
    repo = repository.get_repository()
    snapshot = gcs_service.get_snapshot()
    prefix = gcs_service.normalize_prefix(request.prefix) if request.prefix else ""
    candidates = [
        obj
        for obj in snapshot.objects
        if obj.path.startswith(prefix) and obj.extension in extraction_service.SUPPORTED
    ]
    # Smallest first: bounded, predictable verification batches.
    candidates.sort(key=lambda obj: (obj.size_bytes, obj.path))
    limit = min(request.limit, settings.max_processing_batch)
    run = S.ProcessingRunResult(run_id=repository.new_id(), discovered=len(candidates))

    with _RUNS_LOCK:
        _ACTIVE_PROGRESS = {"run_id": run.run_id, "processed": 0, "limit": limit, "started_at": run.started_at}
    try:
        for obj in candidates:
            if run.processed >= limit:
                break
            existing = repo.get_processing(obj.path, obj.generation)
            if existing and existing.processing_status == "success" and not request.force:
                run.skipped += 1
                continue
            if existing and existing.processing_status == "skipped" and not request.force:
                run.skipped += 1
                continue
            record = _process(existing or _new_record(obj), obj)
            repo.upsert_processing(record)
            run.processed += 1
            run.items.append(record)
            with _RUNS_LOCK:
                if _ACTIVE_PROGRESS and _ACTIVE_PROGRESS["run_id"] == run.run_id:
                    _ACTIVE_PROGRESS["processed"] = run.processed
            if record.processing_status == "success":
                run.succeeded += 1
                run.records_extracted += record.extracted_records
            elif record.processing_status == "failed":
                run.failed += 1
            else:
                run.skipped += 1

        run.completed_at = _utcnow()
        _record_run(run)
    finally:
        with _RUNS_LOCK:
            _ACTIVE_PROGRESS = None
    logger.info(
        "Processing run complete: %d processed, %d succeeded, %d failed",
        run.processed, run.succeeded, run.failed,
    )
    return run


def retry_failed(ids: list[str] | None = None) -> S.ProcessingRunResult:
    repo = repository.get_repository()
    targets = [
        record
        for record in repo.list_processing(status="failed")
        if not ids or record.id in ids
    ][: settings.max_processing_batch]
    snapshot = gcs_service.get_snapshot()
    by_path = {obj.path: obj for obj in snapshot.objects}
    run = S.ProcessingRunResult(run_id=repository.new_id(), discovered=len(targets))
    for record in targets:
        obj = by_path.get(record.gcs_object_path)
        if obj is None:
            continue
        run.items.append(_process(record, obj))
        repo.upsert_processing(record)
        run.processed += 1
        if record.processing_status == "success":
            run.succeeded += 1
            run.records_extracted += record.extracted_records
        elif record.processing_status == "failed":
            run.failed += 1
        else:
            run.skipped += 1
    run.completed_at = _utcnow()
    return run


def get_status() -> S.ProcessingStatus:
    repo = repository.get_repository()
    records = repo.list_processing()
    snapshot = gcs_service.get_snapshot()
    counts = Counter(record.processing_status for record in records)
    return S.ProcessingStatus(
        total_discovered=len(snapshot.objects),
        successful=counts["success"],
        failed=counts["failed"],
        skipped=counts["skipped"],
        pending=max(0, len(snapshot.objects) - counts["success"] - counts["failed"] - counts["skipped"]),
        records_extracted=sum(record.extracted_records for record in records),
        last_run_at=max((record.processing_completed_at for record in records if record.processing_completed_at), default=None),
        persistence=repo.persistence,
        database_configured=bool(settings.database_url),
    )


def list_files(status: str | None = None, limit: int = 50, offset: int = 0) -> tuple[list[S.FileProcessing], int]:
    records = repository.get_repository().list_processing(status=status)
    return records[offset : offset + limit], len(records)


def get_file(record_id: str) -> S.FileProcessing | None:
    return repository.get_repository().get_processing_by_id(record_id)


def enrich_statuses(files: list[S.FolderFile]) -> list[S.FolderFile]:
    repo = repository.get_repository()
    statuses = {
        record.gcs_object_path: record.processing_status for record in repo.list_processing()
    }
    for item in files:
        item.processing_status = statuses.get(item.path, "pending")
    return files


def get_analytics() -> S.ProcessingAnalytics:
    repo = repository.get_repository()
    records = repo.list_processing()
    snapshot = gcs_service.get_snapshot()
    uploads = repo.list_uploads()
    counts = Counter(record.processing_status for record in records)
    successful = counts["success"]
    failed = counts["failed"]
    attempts = successful + failed

    format_counts: Counter[str] = Counter()
    format_bytes: Counter[str] = Counter()
    timeline: Counter[str] = Counter()
    with_numeric = with_categorical = with_warnings = empty_results = 0
    for record in records:
        if record.processing_status != "success":
            continue
        format_counts[record.file_format] += 1
        format_bytes[record.file_format] += record.file_size
        if record.processing_completed_at:
            timeline[record.processing_completed_at[:10]] += 1
        details = record.extracted_metadata.get("details", {})
        if record.extracted_metadata.get("numerical_fields"):
            with_numeric += 1
        if record.extracted_metadata.get("categorical_fields"):
            with_categorical += 1
        if record.warnings or details.get("ocr_characters") == 0:
            with_warnings += 1
        if record.extracted_records == 0:
            empty_results += 1

    total_processed = successful
    formats = [
        S.FormatDistributionItem(
            extension=ext,
            label=ext.upper() if ext else "NO EXTENSION",
            category=gcs_service.category_of(ext),
            file_count=count,
            storage_bytes=format_bytes[ext],
            storage_percentage=round(format_bytes[ext] / sum(format_bytes.values()) * 100, 2)
            if sum(format_bytes.values())
            else 0,
            file_percentage=round(count / total_processed * 100, 2) if total_processed else 0,
        )
        for ext, count in sorted(format_counts.items(), key=lambda item: (-item[1], item[0]))
    ]
    successful_uploads = [item for item in uploads if item.upload_status == "success"]
    return S.ProcessingAnalytics(
        total_files_discovered=len(snapshot.objects),
        total_files_processed=successful,
        total_records_extracted=sum(r.extracted_records for r in records if r.processing_status == "success"),
        processing_success_rate=round(successful / attempts * 100, 2) if attempts else 0,
        failed_files=failed,
        skipped_files=counts["skipped"],
        pending_files=max(0, len(snapshot.objects) - successful - failed - counts["skipped"]),
        uploaded_files=len(successful_uploads),
        total_uploaded_storage_bytes=sum(item.file_size for item in successful_uploads),
        format_distribution=formats,
        activity_timeline=[
            S.TimePoint(date=date, value=timeline[date]) for date in sorted(timeline)
        ],
        data_quality={
            "files_with_numerical_fields_pct": round(with_numeric / total_processed * 100, 2) if total_processed else 0,
            "files_with_categorical_fields_pct": round(with_categorical / total_processed * 100, 2) if total_processed else 0,
            "files_with_warnings_pct": round(with_warnings / total_processed * 100, 2) if total_processed else 0,
            "empty_extraction_pct": round(empty_results / total_processed * 100, 2) if total_processed else 0,
            "average_records_per_file": round(
                sum(r.extracted_records for r in records if r.processing_status == "success") / total_processed, 2
            ) if total_processed else 0,
        },
        persistence=repo.persistence,
    )
