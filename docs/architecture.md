# Architecture

```
Browser (React / TS / Tailwind)
        |
        |  /api proxy (Vite dev) or VITE_API_BASE_URL
        v
FastAPI  ──> app/api/endpoints  ──> app/services  ──> app/models/schemas
        |
        +──> gcs_service.py ──> Google Cloud Storage (ADC)
        |       read-only scope: one paginated metadata scan, cached (TTL)
        |       write scope:    folder markers + streaming uploads only
        +──> extraction_service.py ──> bounded temp files (cleaned up)
        +──> processing_service.py ──> repository (ephemeral | PostgreSQL)
        +──> graph_service.py ──> NetworkX engine (built from GCS snapshot + Phase 3 records)
        +──> rl_service.py / recommendation_service.py ──> PPO (background thread), advisory recommendations
```

## Layering inside the frontend

| Layer | Location |
| --- | --- |
| Pages | `src/pages` (Overview, Data Explorer, Upload Manager, Processing History, ModulePage) |
| Layout & navigation | `src/components/layout` |
| Reusable UI primitives | `src/components/ui` |
| Data-management components | `src/components/data` (FolderBrowser, UploadDropzone, UploadHistoryList, ProcessingAnalyticsCards, FileTypeIcon) |
| Graph components | `src/components/graph` (GraphCanvas, GraphDetailsPanel, GraphTimeline) |
| Dashboard widgets | `src/components/widgets` |
| Charts (ECharts, Cytoscape) | `src/components/charts` |
| Chart option builders | `src/lib/chart-options.ts` |
| Formatting / class helpers | `src/lib/utils.ts` |
| API services | `src/services` |
| Data hooks & shared GCS context | `src/hooks`, `src/context` |
| Data models | `src/types` |
| Navigation & control config | `src/config` |
| Design system | `src/index.css`, `frontend/tailwind.config.js` |

## Data flow contract

The backend always returns an `ApiEnvelope` for `/overview` with a `status` of
`ready`, `unavailable` or `error`. `useOverviewData` maps that to a `DataState`,
and `DataBoundary` / `ChartFrame` render skeletons, empty states or errors.
Analytics widgets receive data only when `status === 'ready'`.

### Phase 2 GCS path

`GET /api/v1/gcs/dashboard` (one cached payload) → `GcsProvider` / `useGcs` →
`WidgetProps.gcs`, `gcsState`, `gcsError`, `onGcsRetry`. Storage, File
Distribution and Recent Activity widgets plus the header and mobile drawer use
this shared state. GCS failures are normalized by `GCSServiceError` into typed
codes and surfaced without exposing credentials.

### Phase 3 extension

- `gcs_service.py` gained a **separate write-scoped client** (`devstorage.read_write`)
  used only by `POST /uploads` and `POST /gcs/folders`; all inventory reads stay
  on the read-only scope. IAM `storage.objects.create` is checked via
  `testIamPermissions` and cached.
- Folder browsing uses `list_blobs(..., delimiter='/')` prefixes (GCS has no real
  directories) with page tokens; file lists reuse the Phase 2 paginated
  `/gcs/files` API with prefix/search/extension filters.
- `extraction_service.py` streams one object at a time to a temp file, applies
  bounded row/byte limits, derives columns/numeric/categorical fields and
  metadata, and never returns or logs raw content. ZIP handling rejects path
  traversal, bombs, excessive entries and nested depth; extracted members are
  never executed.
- `processing_service.py` is idempotent by `(gcs_object_path, object_generation)`,
  processes bounded batches, and records `success` / `failed` / `skipped` /
  `pending` plus analytics in the repository.
- `repository.py` defines the persistence interface with SQLAlchemy models in
  `app/models/db_models.py` (activated only via `DATABASE_URL`) and an explicitly
  labelled ephemeral runtime store otherwise; `/processing/status` reports
  `persistence` so no false persistence claim is made.

### Phase 4 extension

- `graph_service.py` builds a deterministic `nx.DiGraph` from `gcs_service.get_snapshot()`
  and `repository.list_processing()`; entity/relationship IDs are SHA-256 based on
  `(source path, generation, relationship type)`, so rebuilds are idempotent and
  changed generations change the signature of the cached `GraphState`.
- Entity types: `File`, `Folder`, `Format`, `Field`, `Table`, `ArchiveMember`.
  Relationships: `contained_in`, `child_of`, `of_format`, `has_field`, `has_table`,
  `contains_member` — each with confidence, extraction method, evidence, source
  file and generation. No fuzzy or assumed relationships.
- Timestamps come only from GCS file metadata (`gcs_file_metadata`); static
  relationships have `event_timestamp=None`. No business event dates are invented.
- NetworkX metrics (degree/degree centrality, betweenness with bounded sampling,
  PageRank, connected components, density, greedy-modularity communities) are
  computed once per graph signature and cached; `_network` builds bounded
  subnetworks by selecting edges first, so the frontend never loads the full graph.
- `GraphProvider` shares statistics/status/preview/timeline across the existing
  `TemporalGraphWidget` and the three new graph pages; Cytoscape is dynamically
  imported only when real graph elements exist.

### Phase 5 extension

- `rl_service.py` defines a Gymnasium `GraphDecisionEnv` with a 12-feature Box
  observation (normalized real graph/processing metrics) and 5 discrete advisory
  actions. Reward is a deterministic decision utility computed from those real
  metrics plus novelty, with penalties for repeated, invalid and unnecessary
  operations — no fabricated business data.
- PPO (MlpPolicy) trains in a daemon thread with a seeded, bounded timestep
  budget; `/api/v1/rl/train` returns 202 immediately. Deterministic evaluation
  over 5 episodes produces real episode rewards, action distribution and
  evaluation metrics; models are saved as `.zip` checkpoints under
  `RL_CHECKPOINT_DIR` (files, not a second database).
- `recommendation_service.py` tags every item `computed_metric`,
  `rl_recommendation` or `actual_data`, with evidence and `advisory: true`.
- `RLProvider` shares status/evaluation/recommendations/history/actions/state
  across the RL pages and the existing `ReinforcementLearningWidget`.
- Training runs are recorded through the existing repository abstraction
  (`RLTrainingRunRow` for PostgreSQL, in-memory otherwise); actions/feedback use
  the ephemeral runtime store because no migration for those tables exists yet.
- `POST /api/v1/uploads` gained explicit `trigger_processing` / `processing_limit`
  form fields; all bucket/prefix browsing, folder creation and upload status
  endpoints remain the existing Phase 2/3 ones.

All changes reuse the existing services, UI primitives, design tokens and
Bento layout; no duplicate GCS service, pipeline or dashboard was introduced.
