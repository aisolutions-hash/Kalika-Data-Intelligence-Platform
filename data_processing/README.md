# data_processing (phase 3 — implemented in backend services)

The processing pipeline lives in `backend/app/services/` to stay inside the
existing FastAPI architecture:

- `gcs_service.py` — discovery, bounded download to temp files, folder browser, uploads.
- `extraction_service.py` — format detection, extraction, cleaning, field typing, ZIP safety.
- `processing_service.py` — batch orchestration, idempotency, statuses, retry, analytics.
- `repository.py` / `app/models/db_models.py` — processing & upload history interfaces.

Raw objects in `kalika_enterprises` are read-only; extraction results are kept
separate from source files, and temp files are always cleaned up. Advanced
OCR / transcription / video analysis remain optional and are only enabled when
the external tooling actually exists (see `docs/architecture.md`).
