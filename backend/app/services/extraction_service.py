"""Bounded, safe content extraction for real GCS objects (phase 3).

Files are streamed to a temporary file by `gcs_service.download_to_temp`, read
with bounded row/byte limits, and the temp file is always removed. Extraction
results contain derived metadata only — raw file contents are never returned,
stored or logged.
"""

from __future__ import annotations

import importlib.util
import json
import logging
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from typing import Any

import pandas as pd

from app.core.config import settings
from app.models import schemas as S
from app.services import gcs_service

logger = logging.getLogger("kalika.extraction")

MAX_ROWS = 5000
MAX_TEXT_BYTES = 2 * 1024 * 1024
MAX_JSON_ITEMS = 5000
MAX_ZIP_RATIO = 200

STRUCTURED = {"csv", "xls", "xlsx", "json"}
DOCUMENTS = {"pdf", "docx", "txt", "md", "html"}
IMAGES = {"jpg", "jpeg", "png"}
AUDIO = {"mp3", "aac", "wav", "m4a"}
VIDEO = {"mp4"}
ARCHIVES = {"zip"}
SUPPORTED = STRUCTURED | DOCUMENTS | IMAGES | AUDIO | VIDEO | ARCHIVES


class ExtractionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class UnsupportedFormat(ExtractionError):
    def __init__(self, extension: str):
        super().__init__("unsupported_format", f"Format '{extension or 'unknown'}' is not supported for extraction.")


def _fields(frame: pd.DataFrame) -> tuple[list[str], list[str], list[str]]:
    columns = [str(column) for column in frame.columns]
    numerical = [str(c) for c in frame.columns if pd.api.types.is_numeric_dtype(frame[c])]
    categorical = [str(c) for c in frame.columns if str(c) not in numerical]
    return columns, numerical, categorical


def _clean(frame: pd.DataFrame) -> pd.DataFrame:
    frame = frame.copy()
    frame.columns = [str(column).strip() for column in frame.columns]
    frame = frame.dropna(axis=1, how="all").dropna(axis=0, how="all")
    return frame.head(MAX_ROWS)


def _from_frames(frames: dict[str, pd.DataFrame], file_format: str) -> S.ExtractionResult:
    columns: list[str] = []
    numerical: list[str] = []
    categorical: list[str] = []
    records = 0
    tables: list[str] = []
    metadata: dict[str, Any] = {"row_limit": MAX_ROWS}
    for name, raw in frames.items():
        frame = _clean(raw)
        tables.append(str(name))
        cols, nums, cats = _fields(frame)
        for col in cols:
            if col not in columns:
                columns.append(col)
        numerical.extend([c for c in nums if c not in numerical])
        categorical.extend([c for c in cats if c not in categorical])
        records += len(frame)
        metadata[f"table_{name}_rows"] = len(frame)
    return S.ExtractionResult(
        file_format=file_format,
        extracted_records=records,
        columns=columns,
        numerical_fields=numerical,
        categorical_fields=categorical,
        tables=tables,
        metadata=metadata,
    )


def _extract_csv(path: str) -> S.ExtractionResult:
    frame = pd.read_csv(path, nrows=MAX_ROWS, low_memory=False)
    return _from_frames({"csv": frame}, "csv")


def _extract_excel(path: str, extension: str) -> S.ExtractionResult:
    sheets = pd.read_excel(path, sheet_name=None, nrows=MAX_ROWS, engine="xlrd" if extension == "xls" else "openpyxl")
    return _from_frames(sheets, extension)


def _extract_json(path: str) -> S.ExtractionResult:
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        payload = json.load(handle)
    if isinstance(payload, list):
        rows = [item for item in payload[:MAX_JSON_ITEMS] if isinstance(item, dict)]
        result = _from_frames({"json": pd.DataFrame(rows)}, "json")
        result.metadata["root_type"] = "array"
        result.metadata["items"] = len(payload)
        return result
    if isinstance(payload, dict):
        frames: dict[str, pd.DataFrame] = {}
        for key, value in payload.items():
            if isinstance(value, list) and value and all(isinstance(item, dict) for item in value):
                frames[str(key)] = pd.DataFrame(value[:MAX_JSON_ITEMS])
        result = _from_frames(frames, "json") if frames else S.ExtractionResult(
            file_format="json", extracted_records=1, metadata={"root_type": "object", "keys": len(payload)}
        )
        result.metadata["root_type"] = "object"
        result.metadata["keys"] = len(payload)
        return result
    raise ExtractionError("invalid_json", "JSON root must be an object or array.")


def _read_text(path: str) -> str:
    with open(path, "rb") as handle:
        raw = handle.read(MAX_TEXT_BYTES)
    return raw.decode("utf-8", errors="replace")


def _text_result(characters: int, words: int, file_format: str, records: int, **metadata: Any) -> S.ExtractionResult:
    return S.ExtractionResult(
        file_format=file_format,
        extracted_records=records,
        metadata={"text_characters": characters, "text_words": words, **metadata},
    )


def _extract_pdf(path: str) -> S.ExtractionResult:
    from pypdf import PdfReader

    reader = PdfReader(path)
    pages = 0
    characters = 0
    words = 0
    for page in reader.pages[:200]:
        text = page.extract_text() or ""
        if text.strip():
            pages += 1
            characters += len(text)
            words += len(text.split())
    return _text_result(
        characters, words, "pdf", pages,
        page_count=len(reader.pages), pages_with_text=pages,
    )


def _extract_docx(path: str) -> S.ExtractionResult:
    import docx

    document = docx.Document(path)
    paragraphs = [p.text for p in document.paragraphs if p.text.strip()]
    rows = sum(len(table.rows) for table in document.tables)
    characters = sum(len(p) for p in paragraphs)
    result = _text_result(
        characters, sum(len(p.split()) for p in paragraphs), "docx", len(paragraphs) + rows,
        paragraph_count=len(paragraphs), table_count=len(document.tables), table_rows=rows,
    )
    result.tables = [f"table_{index + 1}" for index in range(len(document.tables))]
    return result


def _extract_text_document(path: str, extension: str) -> S.ExtractionResult:
    text = _read_text(path)
    if extension == "html":
        from bs4 import BeautifulSoup

        soup = BeautifulSoup(text, "html.parser")
        title = soup.title.get_text(strip=True) if soup.title else None
        links = len(soup.find_all("a"))
        text = soup.get_text(" ", strip=True)
        lines = len([line for line in text.splitlines() if line.strip()]) or (1 if text else 0)
        return _text_result(len(text), len(text.split()), "html", lines, title=title, link_count=links)
    lines = [line for line in text.splitlines() if line.strip()]
    result = _text_result(len(text), len(text.split()), extension, len(lines), line_count=len(lines))
    result.metadata["heading_count"] = sum(1 for line in lines if line.lstrip().startswith("#")) if extension == "md" else 0
    return result


def _extract_image(path: str, extension: str) -> S.ExtractionResult:
    from PIL import Image

    with Image.open(path) as image:
        metadata: dict[str, Any] = {
            "image_format": image.format,
            "width": image.width,
            "height": image.height,
            "mode": image.mode,
            "page_count": 1,
            "ocr_available": False,
        }
    result = S.ExtractionResult(file_format=extension, extracted_records=1, metadata=metadata)
    if not settings.ocr_enabled:
        result.warnings.append("OCR disabled by configuration (OCR_ENABLED=false). Image metadata only.")
        return result
    try:
        import pytesseract

        version = str(pytesseract.get_tesseract_version())
        result.metadata["ocr_available"] = True
        result.metadata["ocr_engine"] = f"tesseract {version}"
    except Exception:  # noqa: BLE001 - OCR engine optional
        result.warnings.append("OCR unavailable: Tesseract binary is not installed. Image metadata only.")
        return result
    try:
        with Image.open(path) as image:
            text = pytesseract.image_to_string(image, timeout=settings.processing_timeout_seconds)
        result.metadata["ocr_characters"] = len(text.strip())
        result.metadata["ocr_words"] = len(text.split())
        result.extracted_records = 1 if text.strip() else 0
    except Exception as exc:  # noqa: BLE001
        result.warnings.append(f"OCR skipped: {type(exc).__name__}")
    return result


def _ffprobe(path: str) -> dict[str, Any]:
    executable = shutil.which("ffprobe")
    if not executable:
        raise ExtractionError("ffprobe_unavailable", "ffprobe is not installed; media metadata unavailable.")
    try:
        completed = subprocess.run(  # noqa: S603 - fixed argument list, no shell
            [executable, "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", path],
            capture_output=True,
            text=True,
            timeout=settings.processing_timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise ExtractionError("media_timeout", "Media metadata probe timed out.") from exc
    if completed.returncode != 0:
        raise ExtractionError("media_probe_failed", "Could not read media metadata.")
    return json.loads(completed.stdout or "{}")


def _transcription_status() -> tuple[bool, str, str | None]:
    provider = (settings.transcription_provider or "none").strip().lower()
    if provider in ("", "none", "off", "disabled"):
        return False, "none", "Transcription disabled by default (configure TRANSCRIPTION_PROVIDER with a local model)."
    module_map = {
        "faster-whisper": "faster_whisper",
        "faster_whisper": "faster_whisper",
        "whisper": "whisper",
        "speech_recognition": "speech_recognition",
    }
    mod_name = module_map.get(provider)
    if not mod_name:
        return False, provider, f"Unsupported local transcription provider '{provider}'."
    available = importlib.util.find_spec(mod_name) is not None
    if not available:
        return False, provider, f"Local transcription package '{mod_name}' is not installed."
    return True, provider, None


def _sample_video_frames(path: str, max_frames: int = 3) -> list[str]:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return []
    temp_dir = tempfile.mkdtemp(prefix="kalika-frames-")
    try:
        pattern = os.path.join(temp_dir, "frame_%02d.jpg")
        completed = subprocess.run(  # noqa: S603 - fixed argument list, no shell
            [ffmpeg, "-v", "quiet", "-i", path, "-vf", "fps=1/5", "-frames:v", str(max_frames), pattern],
            capture_output=True,
            timeout=settings.processing_timeout_seconds,
            check=False,
        )
        if completed.returncode != 0:
            return []
        return sorted(name for name in os.listdir(temp_dir) if name.endswith(".jpg"))
    except Exception:  # noqa: BLE001
        return []
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def _extract_media(path: str, extension: str, kind: str) -> S.ExtractionResult:
    probe = _ffprobe(path)
    fmt = probe.get("format", {})
    streams = probe.get("streams", [])
    metadata: dict[str, Any] = {
        "duration_seconds": float(fmt.get("duration") or 0),
        "bit_rate": int(fmt.get("bit_rate") or 0),
        "format_name": fmt.get("format_name"),
        "stream_count": len(streams),
    }
    primary = next((s for s in streams if s.get("codec_type") == kind), streams[0] if streams else {})
    metadata["codec"] = primary.get("codec_name")
    if kind == "audio":
        tx_available, provider, tx_reason = _transcription_status()
        metadata.update({
            "sample_rate": int(primary.get("sample_rate") or 0),
            "channels": int(primary.get("channels") or 0),
            "transcription_provider": provider,
            "transcription_available": tx_available,
        })
    else:
        metadata.update({
            "width": int(primary.get("width") or 0),
            "height": int(primary.get("height") or 0),
            "avg_frame_rate": primary.get("avg_frame_rate"),
        })
        audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
        metadata["audio_stream_count"] = len(audio_streams)
        if audio_streams:
            metadata["audio_codec"] = audio_streams[0].get("codec_name")
            metadata["audio_sample_rate"] = int(audio_streams[0].get("sample_rate") or 0)
            metadata["audio_channels"] = int(audio_streams[0].get("channels") or 0)
        metadata["frame_sampling_enabled"] = settings.video_frame_sampling
        if settings.video_frame_sampling:
            frames = _sample_video_frames(path)
            metadata["sampled_frame_count"] = len(frames)
    result = S.ExtractionResult(file_format=extension, extracted_records=1, metadata=metadata)
    if kind == "audio":
        tx_available, provider, tx_reason = _transcription_status()
        if not tx_available:
            result.warnings.append(tx_reason or "Transcription not enabled.")
        else:
            result.warnings.append(f"Local transcription provider '{provider}' detected; metadata-only mode preserved unless explicitly invoked.")
    else:
        if not settings.video_frame_sampling:
            result.warnings.append("Video frame sampling is disabled by default; metadata only.")
        elif metadata.get("sampled_frame_count", 0) == 0:
            result.warnings.append("Video frame sampling enabled but ffmpeg produced no frames; metadata only.")
    return result


def capabilities() -> dict[str, Any]:
    """Honest capability discovery — never claims unavailable tooling is active."""
    tesseract_binary = shutil.which("tesseract")
    ocr_available = bool(settings.ocr_enabled and tesseract_binary)
    if ocr_available:
        try:
            import pytesseract

            ocr_version = str(pytesseract.get_tesseract_version())
        except Exception:  # noqa: BLE001
            ocr_version = "unknown"
            ocr_available = False
    else:
        ocr_version = None
    tx_available, provider, tx_reason = _transcription_status()
    ffprobe_available = shutil.which("ffprobe") is not None
    ffmpeg_available = shutil.which("ffmpeg") is not None
    return {
        "ocr": {
            "available": ocr_available,
            "enabled": settings.ocr_enabled,
            "binary": "tesseract" if tesseract_binary else None,
            "version": ocr_version,
            "formats": ["jpg", "jpeg", "png"],
            "reason": None if ocr_available else (
                "OCR disabled via OCR_ENABLED=false." if not settings.ocr_enabled
                else "Tesseract binary not found on PATH; image metadata only."
            ),
        },
        "transcription": {
            "available": tx_available,
            "provider": provider,
            "formats": ["mp3", "aac", "wav", "m4a"],
            "requires_paid_api": False,
            "reason": tx_reason,
        },
        "video": {
            "available": ffprobe_available,
            "ffprobe_available": ffprobe_available,
            "ffmpeg_available": ffmpeg_available,
            "formats": ["mp4"],
            "metadata_fields": ["duration_seconds", "width", "height", "avg_frame_rate", "audio_codec", "audio_channels"],
            "frame_sampling_enabled": settings.video_frame_sampling,
            "reason": (
                "ffprobe metadata active; frame sampling disabled by default."
                if ffprobe_available and not settings.video_frame_sampling
                else ("ffprobe and frame sampling available." if ffprobe_available else "ffprobe not found on PATH.")
            ),
        },
        "limits": {
            "max_extraction_bytes": settings.max_extraction_bytes,
            "max_processing_batch": settings.max_processing_batch,
            "processing_timeout_seconds": settings.processing_timeout_seconds,
            "max_archive_depth": settings.max_archive_depth,
            "max_archive_entries": settings.max_archive_entries,
        },
    }


def _safe_member(name: str) -> bool:
    posix = name.replace("\\", "/")
    return not (
        posix.startswith("/") or ":" in posix or ".." in posix.split("/")
        or posix.startswith("~") or "\x00" in name
    )


def _extract_zip(path: str, depth: int) -> S.ExtractionResult:
    result = S.ExtractionResult(file_format="zip")
    with zipfile.ZipFile(path) as archive:
        members = archive.infolist()
        if len(members) > settings.max_archive_entries:
            raise ExtractionError("archive_too_many_entries", "Archive exceeds the entry limit.")
        total_uncompressed = sum(m.file_size for m in members)
        total_compressed = sum(m.compress_size for m in members)
        if total_uncompressed > settings.max_archive_uncompressed_bytes:
            raise ExtractionError("archive_bomb", "Archive exceeds the uncompressed size limit (ZIP bomb protection).")
        for member in members:
            if not _safe_member(member.filename):
                raise ExtractionError("archive_path_traversal", "Archive contains an unsafe path.")
            if member.compress_size > 0 and member.file_size / member.compress_size > MAX_ZIP_RATIO:
                raise ExtractionError("archive_bomb", "Archive entry has an unsafe compression ratio.")
        supported: list[str] = []
        for member in members:
            if member.is_dir():
                continue
            extension = gcs_service.extension_of(member.filename)
            if extension in (SUPPORTED - ARCHIVES):
                supported.append(member.filename)
        result.metadata.update({
            "archive_entries": len(members),
            "archive_uncompressed_bytes": total_uncompressed,
            "archive_compressed_bytes": total_compressed,
            "supported_members": len(supported),
            "supported_formats": sorted({gcs_service.extension_of(name) for name in supported}),
        })
        result.tables = supported[:50]
        if depth >= settings.max_archive_depth:
            result.warnings.append("Nested archive depth limit reached; members inspected but not extracted.")
            return result

        temp_dir = tempfile.mkdtemp(prefix="kalika-zip-")
        try:
            processed = 0
            for name in supported[:20]:
                member = archive.getinfo(name)
                if member.file_size > settings.max_extraction_bytes:
                    continue
                target = Path(temp_dir) / f"member_{processed}.{gcs_service.extension_of(name)}"
                with archive.open(member) as source, open(target, "wb") as sink:
                    shutil.copyfileobj(source, sink, length=64 * 1024)
                try:
                    inner = _dispatch(str(target), gcs_service.extension_of(name), depth + 1)
                    result.extracted_records += inner.extracted_records
                    result.metadata[f"member_{processed}_records"] = inner.extracted_records
                    processed += 1
                except ExtractionError as exc:
                    result.warnings.append(f"{name}: {exc.code}")
            result.metadata["processed_members"] = processed
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)
    return result


def _dispatch(path: str, extension: str, depth: int = 0) -> S.ExtractionResult:
    if extension in STRUCTURED:
        if extension == "csv":
            return _extract_csv(path)
        if extension in ("xls", "xlsx"):
            return _extract_excel(path, extension)
        return _extract_json(path)
    if extension in DOCUMENTS:
        if extension == "pdf":
            return _extract_pdf(path)
        if extension == "docx":
            return _extract_docx(path)
        return _extract_text_document(path, extension)
    if extension in IMAGES:
        return _extract_image(path, extension)
    if extension in AUDIO:
        return _extract_media(path, extension, "audio")
    if extension in VIDEO:
        return _extract_media(path, extension, "video")
    if extension in ARCHIVES:
        return _extract_zip(path, depth)
    raise UnsupportedFormat(extension)


def extract_object(obj: S.GCSObject) -> S.ExtractionResult:
    """Download one bounded object, extract derived data, always clean up."""
    if obj.extension not in SUPPORTED:
        raise UnsupportedFormat(obj.extension)
    temp_path, size = gcs_service.download_to_temp(obj.path, settings.max_extraction_bytes)
    try:
        result = _dispatch(temp_path, obj.extension)
        result.metadata["source_size_bytes"] = size
        return result
    except (ExtractionError, UnsupportedFormat):
        raise
    except Exception as exc:  # noqa: BLE001 - normalize parser failures
        raise ExtractionError("extraction_failed", f"{type(exc).__name__}: {str(exc)[:180]}") from None
    finally:
        try:
            os.unlink(temp_path)
        except OSError:
            pass
