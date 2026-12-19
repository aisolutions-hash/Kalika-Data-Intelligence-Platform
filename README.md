# Kalika AI · Data Intelligence Platform

Premium, enterprise-grade AI/ML data intelligence workspace for Kalika Enterprises.
The platform analyses **actual business datasets** stored in the Google Cloud
Storage bucket `kalika_enterprises`.

> **Phase 5 (current):** multi-format processing, GCS upload manager, NetworkX
> temporal graph engine and an advisory Gymnasium / Stable-Baselines3 PPO engine
> with decision recommendations.
> Advanced OCR/transcription, video analysis, reports and auth/roles are **not** implemented.

## Project structure

```
frontend/                 React 18 + TS + Vite + Tailwind
└── src/
    ├── components/
    │   ├── charts/       EChart wrapper, ChartFrame, NetworkPreview (Cytoscape)
    │   ├── data/         FolderBrowser, UploadDropzone, UploadHistoryList,
    │   │                 ProcessingAnalyticsCards, FileTypeIcon
    │   ├── graph/        GraphCanvas, GraphDetailsPanel, GraphTimeline
    │   ├── layout/       TopNav, MobileDrawer, DashboardHeader, GlobalSearch, modals
    │   ├── ui/           Card, Button, Badge, Dropdown, Popover, Modal,
    │   │                 Skeleton, EmptyState, DataBoundary, ProgressBar,
    │   │                 AnimatedNumber, Stat, Tooltip
    │   └── widgets/      eight overview widgets + shared WidgetHeader
    ├── config/           navigation and filter option definitions
    ├── context/          GcsProvider, GraphProvider, RLProvider (single shared payloads)
    ├── hooks/            useOverviewData, useProcessingAnalytics
    ├── lib/              chart option builders, formatting helpers
    ├── pages/            Overview, DataExplorerPage, UploadManagerPage,
    │                     ProcessingHistoryPage, TemporalGraphExplorerPage,
    │                     EntityExplorerPage, RelationshipAnalyticsPage,
    │                     RLEnginePage, RecommendationsPage, ModulePage
    ├── services/         API client (overview + GCS + folders + uploads + processing)
    ├── types/            shared data models (mirror of backend schemas)
    ├── App.tsx           routing + page transitions
    └── index.css         global design system
backend/                  FastAPI (Python)
├── app/
│   ├── api/endpoints/    health, overview, gcs, folders, uploads, processing, graph, rl, meta
│   ├── core/             settings (no credentials)
│   ├── models/           Pydantic schemas + SQLAlchemy db_models
│   └── services/         gcs_service, extraction_service, processing_service,
│                         graph_service, rl_service, recommendation_service,
│                         repository, overview_service
└── tests/                unittest: inventory, extraction, ZIP safety, folders,
                           uploads, processing, graph engine, RL environment,
                           recommendations, API integration, real bucket
data_processing/          documentation of the phase 3 pipeline
analytics/                documentation of processing analytics
temporal_graph/           documentation of the phase 4 graph engine
reinforcement_learning/   documentation of the phase 5 RL engine
configuration/            configuration documentation
docs/architecture.md      layering and data-flow contract
.env.example              reference of environment variables
```

## Run instructions

### Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

Verify: http://127.0.0.1:8000/api/v1/health · http://127.0.0.1:8000/docs

`ffprobe` (ffmpeg) must be on PATH for audio/video metadata; otherwise media
extraction degrades honestly. Tesseract must be installed for OCR; otherwise
image metadata only + an explicit warning.

If port 8000 is occupied, start uvicorn on another port and point the Vite proxy
at it: `$env:VITE_API_PROXY_TARGET = 'http://127.0.0.1:8001'` (PowerShell).

### Frontend (Vite)

```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to the backend at port 8000.
Other commands: `npm run typecheck`, `npm run build`, `npm run preview`.

### Tests

```powershell
cd backend
python -m unittest discover -s tests -v
```

## GCS authentication & permissions

Application Default Credentials (ADC) are reused without any changes:

| Capability | Scope | Permission |
| --- | --- | --- |
| Inventory / folder browsing / extraction | `devstorage.read_only` | `storage.objects.get/list`, `storage.buckets.get` |
| Uploads / folder markers | `devstorage.read_write` (separate client) | `storage.objects.create` |

`GET /api/v1/uploads/status` reports `verified` via `testIamPermissions` and
explains missing IAM roles. No credentials, tokens or service-account keys are
stored, sent to the frontend or logged. Optional `GCS_QUOTA_PROJECT` can be set
for user ADC without a quota project.

## APIs

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/gcs/*` | Phase 2 inventory: status, bucket, statistics, files, recent, dashboard |
| `GET /api/v1/gcs/folders` | Prefix/delimiter folder browse (page_size, page_token, prefix) |
| `GET /api/v1/gcs/folders/metadata` | Folder counts, size, last modified |
| `POST /api/v1/gcs/folders` | Create folder marker with validation |
| `GET /api/v1/uploads/status` | Write capability & IAM verification |
| `POST /api/v1/uploads` | Multipart streaming upload (destination_prefix, overwrite) |
| `GET /api/v1/uploads/jobs/{id}`, `/uploads/history` | Upload job & history |
| `POST /api/v1/processing/start` | Bounded processing batch (limit, prefix, force) |
| `GET /api/v1/processing/status` | Status counts, persistence mode |
| `GET /api/v1/processing/files`, `/files/{id}` | Processing records and details |
| `POST /api/v1/processing/retry` | Retry failed records |
| `GET /api/v1/processing/analytics`, `/statistics` | Real processing metrics |
| `GET /api/v1/graph/status`, `/statistics`, `/analytics` | Graph status, computed metrics, combined analytics |
| `GET /api/v1/graph/entities`, `/entities/{id}`, `/entities/{id}/relationships` | Entity directory, detail and relationships |
| `GET /api/v1/graph/network`, `/network/{id}` | Bounded subnetwork; entity-centered expansion (depth 1–3) |
| `GET /api/v1/graph/relationships` | Paginated filtered relationships |
| `GET /api/v1/graph/timeline`, `/snapshot` | File-metadata-based timeline and historical snapshot |
| `GET /api/v1/graph/communities`, `/quality/duplicates` | Communities and merge suggestions (no auto-merge) |
| `GET /api/v1/rl/status`, `/config`, `/state`, `/evaluation` | Engine status, training config, observation state, model evaluation |
| `POST /api/v1/rl/config`, `/train`, `/feedback` | Configure, start training (202), record feedback |
| `GET /api/v1/rl/history`, `/actions`, `/recommendations` | Training history, action history, advisory recommendations |
| `GET /api/v1/overview` | Analytics envelope (advanced insight sections still unavailable) |
| `GET /api/v1/meta/status` | Phase and implemented capabilities |

## Extraction formats

| Group | Formats | Extracted data |
| --- | --- | --- |
| Structured | CSV, XLS, XLSX, JSON | rows, columns, tables, numeric/categorical fields |
| Documents | PDF, DOCX, TXT, MD, HTML | page/paragraph/line counts, text length, titles, links |
| Images | JPG, JPEG, PNG | dimensions, mode, format; OCR when Tesseract exists |
| Audio | MP3, AAC, WAV, M4A | ffprobe duration, bitrate, codec, sample rate, channels |
| Video | MP4 | ffprobe duration, dimensions, codec, frame rate (metadata only) |
| Archives | ZIP | member inventory; safe processing of supported inner files |

No transcription or advanced video analysis is attempted. ZIP protection:
path traversal, entry count, uncompressed size & compression ratio limits,
nested depth limit; extracted files are never executed.

## Data integrity & safety

- ADC only; original objects are never modified, renamed or deleted.
- Object metadata only for inventory; one bounded temp file at a time for
  extraction, always cleaned up. No raw contents returned, stored or logged.
- One paginated listing per scan; folder placeholders excluded from file counts;
  every object is counted in exactly one format and one category.
- Uploads stream to GCS (`upload_from_file`), enforce `MAX_UPLOAD_BYTES`,
  reject invalid names, never silently overwrite (explicit `overwrite` flag),
  and record every attempt in upload history.
- Processing is idempotent by `(path, object_generation)`, bounded by
  `MAX_PROCESSING_BATCH` and `PROCESSING_TIMEOUT_SECONDS`.
- Graph/ML/insight sections still show honest empty states; no sample KPIs.

## Temporal graph (phase 4)

The graph is built repeatedly and idempotently from the cached GCS inventory
snapshot and successful Phase 3 processing records (signature invalidates on
changed object generations). Only entity types supported by real extracted data
are created: `File`, `Folder`, `Format`, `Field`, `Table`, `ArchiveMember`.
Relationships are deterministic structural ones (`contained_in`, `child_of`,
`of_format`, `has_field`, `has_table`, `contains_member`) with confidence,
extraction method, evidence, source file reference and generation. No fuzzy
relationships, no fake nodes, no business conclusions.

Temporal values are **only** GCS file metadata timestamps, labelled
`gcs_file_metadata` — never business event dates. Static relationships carry no
timestamp and are excluded from temporal analytics, with explicit warnings.
Computed metrics (degree, degree/betweenness centrality, PageRank, connected
components, density, greedy-modularity communities) are cached per graph
signature. Per-request node/edge limits, entity-centered expansion, filters,
date ranges, search and snapshots keep the frontend away from the full graph.

## Reinforcement learning (phase 5)

`rl_service.py` defines a Gymnasium environment with a 12-feature normalized
observation built from **real** graph/processing metrics (entity counts, density,
centrality, communities, processed ratio, duplicate ratio, metadata coverage gap,
timeline periods) and 5 discrete advisory actions. Reward is a deterministic
decision utility derived from those metrics, with novelty bonus and penalties for
repeated/invalid/unnecessary operations. PPO (`MlpPolicy`, 32×32) trains in a
daemon thread with seeded, bounded timesteps; `POST /api/v1/rl/train` returns 202
and never blocks the API. Deterministic evaluation over 5 episodes produces real
episode rewards and action distributions; checkpoints are `.zip` files under
`RL_CHECKPOINT_DIR` (file storage, not a second database).

`recommendation_service.py` tags every item as `computed_metric`,
`rl_recommendation` or `actual_data` with evidence and `advisory: true`. **No
automatic GCS modification, entity merge, deletion, or processing run is
triggered by RL**; processing only occurs through the existing explicit API
(including the new `trigger_processing` upload option).

## Persistence

SQLAlchemy models `FileProcessing` and `UploadHistory` are defined in
`backend/app/models/db_models.py` with `create_schema()` bootstrap and a
`PostgresRepository`. They activate **only** when `DATABASE_URL` is configured.
Without it, a clearly labelled `InMemoryRepository` holds real runtime results
for this process (`persistence: ephemeral` in API responses) — this is not
persistence and is reported as such. No migrations have been applied in this
environment because PostgreSQL is not configured with credentials.

## Design system

| Token | Value |
| --- | --- |
| Background | `#F6F8FC` soft off-white |
| Cards | `#FFFFFF`, 18px radius, `#E9EDF4` borders, soft shadow |
| Primary ink | `#111A2E` deep navy |
| Brand accent | `#3E4FCB` indigo, with blue `#3B82F6` and violet `#8B5CF6` |
| Semantic | green `#16A34A`, amber `#D97706`, red `#E05252` |
| Type | Inter, tight tracking on headings and KPI values, tabular numerals |

Bento grid: 12 columns desktop, 6 laptop, 2 tablet, 1 mobile. Framer Motion
animations respect `prefers-reduced-motion`.

## Remaining work (later phases)

1. **Phase 6:** reports, auth/roles, advanced OCR/transcription/video analysis,
   persistent RL checkpoints in managed storage, wiring header date filters.
2. **Operational:** configure `DATABASE_URL` + Alembic migrations so the
   processing/upload history, graph cache and RL runs become persistent.
