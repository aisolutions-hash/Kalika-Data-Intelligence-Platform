"""Read-only Google Cloud Storage inventory service (phase 2).

Uses Application Default Credentials with a **read-only** OAuth scope. Works with
local ADC and Cloud Run metadata credentials. Only object metadata is listed —
no file content is downloaded and no object is ever modified/renamed/deleted.

A single paginated metadata scan is cached in-process and reused by every
endpoint; all statistics are derived from that one snapshot.
"""

from __future__ import annotations

import logging
import os
import re
import tempfile
import threading
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Iterable

import google.auth
from google.api_core import exceptions as gcloud_exceptions
from google.auth import exceptions as auth_exceptions
from google.auth.transport.requests import Request
from google.cloud import storage

from app.core.config import settings
from app.models import schemas as S

logger = logging.getLogger("kalika.gcs")

READ_ONLY_SCOPE = "https://www.googleapis.com/auth/devstorage.read_only"
READ_WRITE_SCOPE = "https://www.googleapis.com/auth/devstorage.read_write"
WRITE_PERMISSION = "storage.objects.create"
MAX_PREFIX_LENGTH = 200
SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _\-().]{0,79}$")

CATEGORIES = [
    "Documents",
    "Spreadsheets",
    "Structured Data",
    "Images",
    "Audio",
    "Videos",
    "Archives",
    "Other Files",
]

CATEGORY_BY_EXTENSION: dict[str, str] = {
    # Documents
    "pdf": "Documents", "doc": "Documents", "docx": "Documents", "txt": "Documents",
    "md": "Documents", "html": "Documents", "htm": "Documents", "rtf": "Documents",
    "odt": "Documents", "ppt": "Documents", "pptx": "Documents",
    # Spreadsheets
    "xls": "Spreadsheets", "xlsx": "Spreadsheets", "xlsm": "Spreadsheets",
    "csv": "Structured Data", "ods": "Spreadsheets",
    # Structured data
    "json": "Structured Data", "jsonl": "Structured Data", "xml": "Structured Data",
    "parquet": "Structured Data", "vcf": "Structured Data", "yaml": "Structured Data",
    "yml": "Structured Data", "avro": "Structured Data", "tsv": "Structured Data",
    # Images
    "jpg": "Images", "jpeg": "Images", "png": "Images", "gif": "Images",
    "webp": "Images", "svg": "Images", "bmp": "Images", "tif": "Images",
    "tiff": "Images", "heic": "Images", "ico": "Images",
    # Audio
    "mp3": "Audio", "wav": "Audio", "aac": "Audio", "m4a": "Audio",
    "flac": "Audio", "ogg": "Audio", "wma": "Audio", "aiff": "Audio",
    # Videos
    "mp4": "Videos", "mov": "Videos", "avi": "Videos", "mkv": "Videos",
    "webm": "Videos", "wmv": "Videos", "mpeg": "Videos", "mpg": "Videos",
    # Archives
    "zip": "Archives", "rar": "Archives", "7z": "Archives", "tar": "Archives",
    "gz": "Archives", "bz2": "Archives",
}


class GCSServiceError(Exception):
    """Typed, sanitized GCS failure suitable for API responses."""

    def __init__(self, code: str, message: str, status: int = 503):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


@dataclass
class Snapshot:
    objects: list[S.GCSObject]
    bucket: S.BucketInfo
    auth_type: str
    project: str | None
    runtime: str
    folder_markers: int
    total_objects: int
    scanned_at: str
    cached_at: float = field(default_factory=time.monotonic)


_CACHE_LOCK = threading.Lock()
_SNAPSHOT: Snapshot | None = None
_DASHBOARD: tuple[Snapshot, int, S.GcsDashboard] | None = None


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat()


def extension_of(name: str) -> str:
    base = name.rsplit("/", 1)[-1]
    return base.rsplit(".", 1)[-1].lower() if "." in base else ""


def category_of(extension: str) -> str:
    return CATEGORY_BY_EXTENSION.get(extension, "Other Files")


def _auth_type(credentials: Any) -> str:
    module = type(credentials).__module__
    if "compute_engine" in module:
        return "compute_metadata"
    if "service_account" in module:
        return "service_account"
    if "impersonated_credentials" in module:
        return "impersonated"
    if "oauth2.credentials" in module:
        return "user_adc"
    return type(credentials).__name__


def _client() -> tuple[storage.Client, str, str | None, str]:
    """Create a read-only scoped client from ADC (local or Cloud Run)."""
    options: dict[str, Any] = {"scopes": [READ_ONLY_SCOPE]}
    if settings.gcs_quota_project:
        options["quota_project_id"] = settings.gcs_quota_project
    credentials, project = google.auth.default(**options)
    if not credentials.valid:
        credentials.refresh(Request())
    runtime = "cloud_run" if os.getenv("K_SERVICE") else "local"
    return (
        storage.Client(project=project, credentials=credentials),
        _auth_type(credentials),
        project,
        runtime,
    )


def _object_from_blob(blob: Any) -> S.GCSObject:
    name = blob.name
    extension = extension_of(name)
    prefix = name.rsplit("/", 1)[0] if "/" in name else ""
    return S.GCSObject(
        name=name.rsplit("/", 1)[-1],
        path=name,
        gcs_uri=f"gs://{settings.gcs_bucket}/{name}",
        extension=extension,
        mime_type=getattr(blob, "content_type", None),
        size_bytes=int(getattr(blob, "size", 0) or 0),
        last_modified=_iso(getattr(blob, "updated", None)),
        created=_iso(getattr(blob, "time_created", None)),
        storage_class=getattr(blob, "storage_class", None),
        prefix=prefix,
        category=category_of(extension),
        generation=int(blob.generation) if getattr(blob, "generation", None) else None,
    )


def _bucket_info(bucket: Any, objects: list[S.GCSObject], folder_markers: int, total_objects: int) -> S.BucketInfo:
    modified = [obj.last_modified for obj in objects if obj.last_modified]
    return S.BucketInfo(
        name=settings.gcs_bucket,
        exists=True,
        location=getattr(bucket, "location", None),
        location_type=getattr(bucket, "location_type", None),
        storage_class=getattr(bucket, "storage_class", None),
        time_created=_iso(getattr(bucket, "time_created", None)),
        updated=_iso(getattr(bucket, "updated", None)),
        versioning_enabled=getattr(bucket, "versioning_enabled", None),
        requester_pays=getattr(bucket, "requester_pays", None),
        metageneration=getattr(bucket, "metageneration", None),
        object_count=total_objects,
        folder_markers=folder_markers,
        file_count=len(objects),
        total_size_bytes=sum(obj.size_bytes for obj in objects),
        last_modified=max(modified) if modified else None,
    )


def _scan() -> Snapshot:
    client, auth_type, project, runtime = _client()
    bucket = client.bucket(settings.gcs_bucket)
    # Bucket existence + metadata (single buckets.get request).
    bucket.reload(client=client)

    objects: list[S.GCSObject] = []
    folder_markers = 0
    total_objects = 0
    # Metadata-only paginated listing; `page_size` controls API page size.
    iterator = client.list_blobs(settings.gcs_bucket, page_size=settings.gcs_page_size)
    for page in iterator.pages:
        for blob in page:
            total_objects += 1
            if blob.name.endswith("/") and int(blob.size or 0) == 0:
                folder_markers += 1  # GCS folder placeholder, not a file
                continue
            objects.append(_object_from_blob(blob))

    snapshot = Snapshot(
        objects=objects,
        bucket=_bucket_info(bucket, objects, folder_markers, total_objects),
        auth_type=auth_type,
        project=project,
        runtime=runtime,
        folder_markers=folder_markers,
        total_objects=total_objects,
        scanned_at=datetime.now(timezone.utc).isoformat(),
    )
    logger.info("GCS metadata scan complete: %d objects, %d files", total_objects, len(objects))
    return snapshot


def _classify(exc: BaseException) -> GCSServiceError:
    """Map SDK/auth exceptions to sanitized, typed API errors (no token logging)."""
    detail = str(exc)[:300]
    if isinstance(exc, GCSServiceError):
        return exc
    if isinstance(exc, auth_exceptions.DefaultCredentialsError):
        return GCSServiceError(
            "adc_missing",
            "Application Default Credentials were not found. Configure ADC locally or attach a service account in Cloud Run.",
        )
    if isinstance(exc, auth_exceptions.RefreshError):
        return GCSServiceError("adc_refresh_failed", "ADC credentials could not be refreshed.")
    if isinstance(exc, auth_exceptions.GoogleAuthError):
        return GCSServiceError("authentication_failed", "Google authentication failed.")
    if isinstance(exc, gcloud_exceptions.Forbidden):
        return GCSServiceError(
            "permission_denied",
            f"Authenticated account lacks read permission on gs://{settings.gcs_bucket} "
            f"(storage.objects.list / storage.buckets.get). {detail}",
            403,
        )
    if isinstance(exc, gcloud_exceptions.NotFound):
        return GCSServiceError(
            "bucket_not_found", f"Bucket gs://{settings.gcs_bucket} does not exist or is not accessible.", 404
        )
    if isinstance(exc, gcloud_exceptions.Unauthorized):
        return GCSServiceError("unauthorized", "GCS rejected the request as unauthenticated.", 401)
    if isinstance(exc, gcloud_exceptions.GoogleAPICallError):
        return GCSServiceError("gcs_api_error", f"Google Cloud Storage API error: {detail}", 502)
    logger.exception("Unexpected GCS failure")  # logs exception type only, never credentials
    return GCSServiceError("unexpected_error", "The GCS inventory service encountered an unexpected error.", 500)


def _ensure_snapshot(refresh: bool = False) -> Snapshot:
    global _SNAPSHOT
    with _CACHE_LOCK:
        snapshot = _SNAPSHOT
        fresh = (
            snapshot is not None
            and not refresh
            and (time.monotonic() - snapshot.cached_at) < settings.gcs_cache_ttl_seconds
        )
        if fresh:
            return snapshot

    # Scan outside the lock so concurrent requests do not serialise on I/O,
    # but only one scan result wins the cache.
    try:
        scanned = _scan()
    except Exception as exc:  # noqa: BLE001 - normalize every SDK failure
        error = _classify(exc)
        logger.warning("GCS scan failed: %s (%s)", error.code, type(exc).__name__)
        raise error from None

    with _CACHE_LOCK:
        _SNAPSHOT = scanned
    return scanned


def clear_cache() -> None:
    """Invalidate the in-process inventory snapshot (used by refresh and tests)."""
    global _SNAPSHOT, _DASHBOARD
    with _CACHE_LOCK:
        _SNAPSHOT = None
        _DASHBOARD = None


# ---------------------------------------------------------------------------
# Pure derivations from one metadata snapshot (also directly unit-testable)
# ---------------------------------------------------------------------------


def compute_file_stats(snapshot: Snapshot) -> S.FileStats:
    objects = snapshot.objects
    total_bytes = sum(obj.size_bytes for obj in objects)
    created = sorted(obj.created for obj in objects if obj.created)
    modified = sorted(obj.last_modified for obj in objects if obj.last_modified)
    return S.FileStats(
        total_objects=snapshot.total_objects,
        total_files=len(objects),
        folder_markers=snapshot.folder_markers,
        total_size_bytes=total_bytes,
        distinct_extensions=len({obj.extension for obj in objects}),
        distinct_categories=len({obj.category for obj in objects}),
        distinct_prefixes=len({obj.prefix for obj in objects}),
        average_file_size_bytes=round(total_bytes / len(objects), 2) if objects else 0,
        largest_file_size_bytes=max((obj.size_bytes for obj in objects), default=0),
        first_created=created[0] if created else None,
        last_modified=modified[-1] if modified else None,
        last_uploaded=created[-1] if created else None,
    )


def compute_formats(objects: list[S.GCSObject]) -> list[S.FormatDistributionItem]:
    total_bytes = sum(obj.size_bytes for obj in objects)
    counts: Counter[str] = Counter()
    sizes: dict[str, int] = defaultdict(int)
    categories: dict[str, str] = {}
    for obj in objects:
        counts[obj.extension] += 1
        sizes[obj.extension] += obj.size_bytes
        categories[obj.extension] = obj.category
    return [
        S.FormatDistributionItem(
            extension=extension,
            label=extension.upper() if extension else "NO EXTENSION",
            category=categories[extension],
            file_count=count,
            storage_bytes=sizes[extension],
            storage_percentage=round(sizes[extension] / total_bytes * 100, 2) if total_bytes else 0,
            file_percentage=round(count / len(objects) * 100, 2) if objects else 0,
        )
        for extension, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))
    ]


def compute_categories(objects: list[S.GCSObject]) -> list[S.CategoryStatsItem]:
    total_bytes = sum(obj.size_bytes for obj in objects)
    counts: Counter[str] = Counter()
    sizes: dict[str, int] = defaultdict(int)
    formats: dict[str, set[str]] = defaultdict(set)
    for obj in objects:
        counts[obj.category] += 1
        sizes[obj.category] += obj.size_bytes
        formats[obj.category].add(obj.extension)
    return [
        S.CategoryStatsItem(
            category=category,
            file_count=counts[category],
            storage_bytes=sizes[category],
            storage_percentage=round(sizes[category] / total_bytes * 100, 2) if total_bytes else 0,
            file_percentage=round(counts[category] / len(objects) * 100, 2) if objects else 0,
            formats=sorted(formats[category]),
        )
        for category in CATEGORIES
        if counts[category] > 0
    ]


def compute_storage(objects: list[S.GCSObject]) -> S.StorageStats:
    total_bytes = sum(obj.size_bytes for obj in objects)
    classes: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    prefixes: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for obj in objects:
        key = obj.storage_class or "UNKNOWN"
        classes[key][0] += 1
        classes[key][1] += obj.size_bytes
        prefix = obj.prefix or "(root)"
        prefixes[prefix][0] += 1
        prefixes[prefix][1] += obj.size_bytes
    return S.StorageStats(
        total_bytes=total_bytes,
        total_files=len(objects),
        average_file_size_bytes=round(total_bytes / len(objects), 2) if objects else 0,
        largest_file_size_bytes=max((obj.size_bytes for obj in objects), default=0),
        by_storage_class=[
            S.StorageClassUsage(storage_class=key, file_count=values[0], storage_bytes=values[1])
            for key, values in sorted(classes.items(), key=lambda item: -item[1][1])
        ],
        top_prefixes=[
            S.PrefixUsage(prefix=key, file_count=values[0], storage_bytes=values[1])
            for key, values in sorted(prefixes.items(), key=lambda item: -item[1][1])[:10]
        ],
        largest_files=sorted(objects, key=lambda obj: -obj.size_bytes)[:5],
    )


def compute_recent(objects: Iterable[S.GCSObject], limit: int) -> list[S.RecentUpload]:
    def timestamp(obj: S.GCSObject) -> str:
        return obj.created or obj.last_modified or ""

    ordered = sorted(objects, key=timestamp, reverse=True)[:limit]
    return [S.RecentUpload(**obj.model_dump(), timestamp=timestamp(obj) or None) for obj in ordered]


def compute_trends(objects: list[S.GCSObject]) -> tuple[list[S.TimePoint], list[S.TimePoint]]:
    daily: Counter[str] = Counter()
    for obj in objects:
        stamp = obj.created or obj.last_modified
        if stamp:
            daily[stamp[:10]] += 1
    cumulative = 0
    daily_points: list[S.TimePoint] = []
    cumulative_points: list[S.TimePoint] = []
    for date in sorted(daily):
        cumulative += daily[date]
        daily_points.append(S.TimePoint(date=date, value=daily[date]))
        cumulative_points.append(S.TimePoint(date=date, value=cumulative))
    return daily_points, cumulative_points


def paginate(
    objects: list[S.GCSObject],
    page: int,
    page_size: int,
    extension: str | None = None,
    category: str | None = None,
    prefix: str | None = None,
    search: str | None = None,
) -> S.PaginatedFiles:
    filtered = objects
    filters: dict[str, str] = {}
    if extension:
        key = extension.lower().lstrip(".")
        filtered = [obj for obj in filtered if obj.extension == key]
        filters["extension"] = key
    if category:
        key = category.lower()
        filtered = [obj for obj in filtered if obj.category.lower() == key]
        filters["category"] = category
    if prefix:
        filtered = [obj for obj in filtered if obj.prefix and obj.prefix.startswith(prefix)]
        filters["prefix"] = prefix
    if search:
        key = search.lower()
        filtered = [obj for obj in filtered if key in obj.path.lower()]
        filters["search"] = search
    filtered = sorted(filtered, key=lambda obj: obj.path)
    total = len(filtered)
    total_pages = (total + page_size - 1) // page_size
    start = (page - 1) * page_size
    return S.PaginatedFiles(
        items=filtered[start : start + page_size],
        page=page,
        page_size=page_size,
        total_items=total,
        total_pages=total_pages,
        has_next=start + page_size < total,
        has_previous=page > 1,
        filters=filters,
    )


# ---------------------------------------------------------------------------
# Public service API (used by FastAPI endpoints)
# ---------------------------------------------------------------------------


def get_connection_status(refresh: bool = False) -> S.ConnectionStatus:
    try:
        snapshot = _ensure_snapshot(refresh)
    except GCSServiceError as error:
        return S.ConnectionStatus(
            bucket=settings.gcs_bucket,
            runtime="cloud_run" if os.getenv("K_SERVICE") else "local",
            error_code=error.code,
            error_message=error.message,
        )
    return S.ConnectionStatus(
        connected=True,
        authenticated=True,
        auth_type=snapshot.auth_type,
        project=snapshot.project,
        bucket=settings.gcs_bucket,
        bucket_exists=True,
        list_permission=True,
        runtime=snapshot.runtime,
        checked_at=datetime.now(timezone.utc).isoformat(),
    )


def get_bucket_info(refresh: bool = False) -> S.BucketInfo:
    return _ensure_snapshot(refresh).bucket


def get_file_stats(refresh: bool = False) -> S.FileStats:
    return compute_file_stats(_ensure_snapshot(refresh))


def get_formats(refresh: bool = False) -> list[S.FormatDistributionItem]:
    return compute_formats(_ensure_snapshot(refresh).objects)


def get_categories(refresh: bool = False) -> list[S.CategoryStatsItem]:
    return compute_categories(_ensure_snapshot(refresh).objects)


def get_storage(refresh: bool = False) -> S.StorageStats:
    return compute_storage(_ensure_snapshot(refresh).objects)


def get_files(refresh: bool = False, **filters: Any) -> S.PaginatedFiles:
    return paginate(_ensure_snapshot(refresh).objects, **filters)


def get_recent(limit: int = 8, refresh: bool = False) -> list[S.RecentUpload]:
    return compute_recent(_ensure_snapshot(refresh).objects, limit)


def get_snapshot(refresh: bool = False) -> Snapshot:
    """Expose the cached inventory snapshot to other services (no duplicate scan)."""
    return _ensure_snapshot(refresh)


def get_dashboard(refresh: bool = False, recent_limit: int = 8) -> S.GcsDashboard:
    global _DASHBOARD
    snapshot = _ensure_snapshot(refresh)
    with _CACHE_LOCK:
        cached = _DASHBOARD
        if cached is not None and cached[0] is snapshot and cached[1] >= recent_limit:
            return cached[2]
    daily, cumulative = compute_trends(snapshot.objects)
    dashboard = S.GcsDashboard(
        status=get_connection_status(False),
        bucket=snapshot.bucket,
        file_stats=compute_file_stats(snapshot),
        formats=compute_formats(snapshot.objects),
        categories=compute_categories(snapshot.objects),
        storage=compute_storage(snapshot.objects),
        recent_uploads=compute_recent(snapshot.objects, recent_limit),
        daily_uploads=daily,
        cumulative_files=cumulative,
        last_updated=snapshot.scanned_at,
    )
    with _CACHE_LOCK:
        _DASHBOARD = (snapshot, recent_limit, dashboard)
    return dashboard


# ---------------------------------------------------------------------------
# Phase 3 — write-scoped client, prefix browsing, folder creation, uploads
# ---------------------------------------------------------------------------

_CAPABILITY_CACHE: tuple[float, S.UploadCapabilities] | None = None


def _write_client() -> storage.Client:
    """Same ADC identity, explicit write scope — used ONLY for uploads/folders."""
    options: dict[str, Any] = {"scopes": [READ_WRITE_SCOPE]}
    if settings.gcs_quota_project:
        options["quota_project_id"] = settings.gcs_quota_project
    credentials, project = google.auth.default(**options)
    if not credentials.valid:
        credentials.refresh(Request())
    return storage.Client(project=project, credentials=credentials)


def get_upload_capabilities() -> S.UploadCapabilities:
    global _CAPABILITY_CACHE
    if not settings.upload_enabled:
        return S.UploadCapabilities(
            enabled=False, max_upload_bytes=settings.max_upload_bytes,
            reason="Uploads disabled by GCS_UPLOAD_ENABLED=false",
        )
    now = time.monotonic()
    if _CAPABILITY_CACHE and now - _CAPABILITY_CACHE[0] < settings.gcs_cache_ttl_seconds:
        return _CAPABILITY_CACHE[1]
    try:
        client = _write_client()
        granted = set(
            client.bucket(settings.gcs_bucket).test_iam_permissions(
                [WRITE_PERMISSION, "storage.objects.get"]
            )
        )
        allowed = WRITE_PERMISSION in granted
        result = S.UploadCapabilities(
            enabled=True,
            max_upload_bytes=settings.max_upload_bytes,
            verified=allowed,
            reason=None
            if allowed
            else f"ADC identity is missing IAM permission {WRITE_PERMISSION} on gs://{settings.gcs_bucket}. "
            f"Grant roles/storage.objectCreator (or objectAdmin) to the identity.",
        )
    except Exception as exc:  # noqa: BLE001
        error = _classify(exc)
        result = S.UploadCapabilities(
            enabled=False, max_upload_bytes=settings.max_upload_bytes,
            reason=f"{error.code}: {error.message}",
        )
    _CAPABILITY_CACHE = (now, result)
    return result


def _require_upload() -> storage.Client:
    capability = get_upload_capabilities()
    if not capability.enabled or not capability.verified:
        raise GCSServiceError(
            "upload_permission_denied",
            capability.reason or "GCS object creation is not permitted.",
            403,
        )
    return _write_client()


def normalize_prefix(prefix: str | None) -> str:
    """Validate and normalize a GCS object prefix (folder path)."""
    value = (prefix or "").strip().strip("/")
    if len(value) > MAX_PREFIX_LENGTH:
        raise GCSServiceError("invalid_prefix", "Destination folder path is too long.", 400)
    if not value:
        return ""
    parts = value.split("/")
    if any(part in ("", ".", "..") or "\\" in part or "\x00" in part for part in parts):
        raise GCSServiceError("invalid_prefix", "Destination folder contains invalid path segments.", 400)
    return value + "/"


def validate_name(name: str, kind: str = "file") -> str:
    """Reject path traversal, separators, control characters and unsafe names."""
    value = (name or "").strip()
    if not value or len(value) > 200:
        raise GCSServiceError("invalid_name", f"Invalid {kind} name.", 400)
    if "/" in value or "\\" in value or "\x00" in value or value in (".", ".."):
        raise GCSServiceError("invalid_name", f"{kind.capitalize()} name must not contain path separators.", 400)
    if any(ord(char) < 32 for char in value):
        raise GCSServiceError("invalid_name", f"{kind.capitalize()} name contains control characters.", 400)
    if kind == "folder" and not SAFE_NAME.fullmatch(value):
        raise GCSServiceError(
            "invalid_name",
            "Folder name must start with a letter or number and use only letters, numbers, spaces, "
            "hyphens, underscores, dots or parentheses.",
            400,
        )
    if kind == "file" and value.startswith("."):
        raise GCSServiceError("invalid_name", "Hidden file names are not allowed.", 400)
    return value


def _breadcrumbs(prefix: str) -> list[S.Breadcrumb]:
    crumbs = [S.Breadcrumb(name=settings.gcs_bucket, prefix="")]
    accumulated: list[str] = []
    for part in [p for p in prefix.split("/") if p]:
        accumulated.append(part)
        crumbs.append(S.Breadcrumb(name=part, prefix="/".join(accumulated) + "/"))
    return crumbs


def browse_folder(prefix: str = "", page_size: int = 50, page_token: str | None = None) -> S.FolderContents:
    """One bounded GCS page using prefixes + delimiter (GCS has no real directories)."""
    normalized = normalize_prefix(prefix)
    size = max(1, min(page_size, 200))
    try:
        client, _, _, _ = _client()
        iterator = client.list_blobs(
            settings.gcs_bucket,
            prefix=normalized,
            delimiter="/",
            page_size=size,
            page_token=page_token,
        )
        page = next(iterator.pages, None)
        prefixes: set[str] = set()
        files: list[S.FolderFile] = []
        if page is not None:
            prefixes = set(page.prefixes)
            for blob in page:
                if blob.name.endswith("/") and int(blob.size or 0) == 0:
                    continue  # folder marker object
                files.append(S.FolderFile(**_object_from_blob(blob).model_dump()))
        next_token = getattr(page, "next_page_token", None) or iterator.next_page_token
    except Exception as exc:  # noqa: BLE001
        raise _classify(exc) from None

    folders = [
        S.FolderItem(
            name=p.rstrip("/").rsplit("/", 1)[-1],
            prefix=p,
            gcs_uri=f"gs://{settings.gcs_bucket}/{p}",
        )
        for p in sorted(prefixes)
    ]
    modified = sorted(f.last_modified for f in files if f.last_modified)
    return S.FolderContents(
        bucket=settings.gcs_bucket,
        prefix=normalized,
        gcs_uri=f"gs://{settings.gcs_bucket}/{normalized}",
        folders=folders,
        files=files,
        breadcrumbs=_breadcrumbs(normalized),
        page_size=size,
        next_page_token=next_token,
        has_more=bool(next_token),
        folder_count=len(folders),
        file_count=len(files),
        total_size_bytes=sum(f.size_bytes for f in files),
        last_modified=modified[-1] if modified else None,
    )


def get_folder_metadata(prefix: str = "") -> S.FolderMetadata:
    """Derived from the cached inventory snapshot — no extra GCS requests."""
    normalized = normalize_prefix(prefix)
    snapshot = _ensure_snapshot()
    folders: set[str] = set()
    files = [obj for obj in snapshot.objects if obj.path.startswith(normalized)]
    for obj in files:
        remainder = obj.path[len(normalized):]
        if "/" in remainder:
            folders.add(remainder.split("/", 1)[0])
    direct = [obj for obj in files if "/" not in obj.path[len(normalized):]]
    modified = sorted(obj.last_modified for obj in direct if obj.last_modified)
    return S.FolderMetadata(
        bucket=settings.gcs_bucket,
        prefix=normalized,
        folder_count=len(folders),
        file_count=len(direct),
        total_size_bytes=sum(obj.size_bytes for obj in direct),
        last_modified=modified[-1] if modified else None,
    )


def create_folder(prefix: str, name: str) -> S.CreateFolderResult:
    parent = normalize_prefix(prefix)
    folder = validate_name(name, "folder")
    path = f"{parent}{folder}/"
    try:
        client = _require_upload()
        blob = client.bucket(settings.gcs_bucket).blob(path)
        # No silent overwrite: reject when a marker or any child object exists.
        existing = next(client.list_blobs(settings.gcs_bucket, prefix=path, max_results=1), None)
        if blob.exists() or existing is not None:
            raise GCSServiceError("folder_exists", f"Folder gs://{settings.gcs_bucket}/{path} already exists.", 409)
        blob.upload_from_string(b"", content_type="text/plain", if_generation_match=0)
        clear_cache()  # inventory changes
    except GCSServiceError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise _classify(exc) from None
    logger.info("Created folder marker: %s", path)
    return S.CreateFolderResult(
        bucket=settings.gcs_bucket,
        prefix=path,
        gcs_uri=f"gs://{settings.gcs_bucket}/{path}",
        created=True,
        marker_path=path,
    )


def upload_stream(
    file_obj: Any,
    filename: str,
    destination_prefix: str,
    content_type: str | None = None,
    overwrite: bool = False,
) -> S.UploadResultItem:
    """Stream one file to GCS. `file_obj` is a spooled/temp file (not memory)."""
    destination = normalize_prefix(destination_prefix)
    safe_name = validate_name(filename, "file")
    try:
        file_obj.seek(0, 2)
        size = file_obj.tell()
        file_obj.seek(0)
    except (AttributeError, OSError) as exc:
        raise GCSServiceError("invalid_upload", "Uploaded file could not be read.", 400) from exc

    if size <= 0:
        raise GCSServiceError("invalid_upload", "Empty files cannot be uploaded.", 400)
    if size > settings.max_upload_bytes:
        raise GCSServiceError(
            "file_too_large",
            f"{safe_name} exceeds the maximum upload size of {settings.max_upload_bytes} bytes.",
            413,
        )

    path = f"{destination}{safe_name}"
    try:
        client = _require_upload()
        blob = client.bucket(settings.gcs_bucket).blob(path)
        exists = blob.exists()
        if exists and not overwrite:
            return S.UploadResultItem(
                filename=safe_name, destination=path, size_bytes=size,
                status="conflict", error_code="object_exists",
                error_message="An object with this name already exists. Confirm overwrite explicitly.",
            )
        precondition = int(blob.generation) if exists else 0
        blob.upload_from_file(
            file_obj,
            size=size,
            content_type=content_type or "application/octet-stream",
            if_generation_match=precondition,
            rewind=True,
            timeout=120,
        )
        blob.reload()
    except GCSServiceError:
        raise
    except Exception as exc:  # noqa: BLE001
        error = _classify(exc)
        return S.UploadResultItem(
            filename=safe_name, destination=path, size_bytes=size,
            status="failed", error_code=error.code, error_message=error.message,
        )

    clear_cache()  # inventory changes; next dashboard request rescans
    logger.info("Uploaded object: %s (%d bytes)", path, size)
    return S.UploadResultItem(
        filename=safe_name,
        destination=path,
        gcs_uri=f"gs://{settings.gcs_bucket}/{path}",
        size_bytes=size,
        content_type=content_type,
        generation=int(blob.generation) if blob.generation else None,
        status="success",
    )


def download_to_temp(object_path: str, max_bytes: int | None = None) -> tuple[str, int]:
    """Stream one object's metadata + content into a bounded temp file (no memory load)."""
    snapshot = _ensure_snapshot()
    record = next((obj for obj in snapshot.objects if obj.path == object_path), None)
    if record is None:
        raise GCSServiceError("object_not_found", f"Object {object_path} is not in the inventory.", 404)
    limit = max_bytes or settings.max_extraction_bytes
    if record.size_bytes > limit:
        raise GCSServiceError(
            "extraction_size_limit",
            f"{object_path} exceeds the extraction limit of {limit} bytes.",
            413,
        )
    client, _, _, _ = _client()
    handle = tempfile.NamedTemporaryFile(delete=False, suffix=f".{record.extension or 'bin'}")
    temp_path = handle.name
    handle.close()
    try:
        client.bucket(settings.gcs_bucket).blob(object_path).download_to_filename(temp_path)
    except Exception as exc:  # noqa: BLE001
        os.unlink(temp_path)
        raise _classify(exc) from None
    return temp_path, record.size_bytes
