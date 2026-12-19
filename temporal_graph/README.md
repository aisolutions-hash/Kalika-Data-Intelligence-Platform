# temporal_graph (phase 4 — implemented)

The temporal graph engine lives inside the existing FastAPI architecture:

- `backend/app/services/graph_service.py` — NetworkX engine, entity/relationship
  extraction from the GCS inventory snapshot + Phase 3 repository records,
  normalization, duplicate candidates, temporal model, cached metrics, timeline,
  communities and bounded subnetwork queries.
- `backend/app/api/endpoints/graph.py` — `/api/v1/graph/*` APIs.
- `frontend/src/components/graph/` — Cytoscape `GraphCanvas`, `GraphDetailsPanel`,
  `GraphTimeline` and the `GraphProvider` context.
- `frontend/src/pages/` — Temporal Graph Explorer, Entity Explorer,
  Relationship Analytics.

Only entity types supported by actual extracted data are created
(File, Folder, Format, Field, Table, ArchiveMember). No Company/Customer/Contact/
Order/Transaction nodes are invented because Phase 3 stores derived metadata, not
raw row values. Timestamps are GCS file metadata timestamps and are labelled
`gcs_file_metadata`; no business event dates are inferred.

Graph storage reuses the Phase 3 repository abstraction; when `DATABASE_URL` is
unset the graph cache is explicitly reported as `ephemeral`.
