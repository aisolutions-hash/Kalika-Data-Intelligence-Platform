"""Overview data access.

Phase 3 adds real processing results via `/processing/*` and phase 4 adds the
temporal graph via `/graph/*` endpoints; ML and insight services still do not
exist. The overview envelope keeps `data=None` for those sections so the
dashboard never invents business results.
"""

from __future__ import annotations

from app.core.config import settings
from app.models.schemas import ApiEnvelope, OverviewData
from app.services import gcs_service

UNAVAILABLE_MESSAGE = (
    "ML and insight services are not implemented yet. These sections stay empty "
    "until a later phase — processing and graph metrics are shown in the connected widgets."
)


def get_overview() -> ApiEnvelope[OverviewData]:
    status = gcs_service.get_connection_status()
    return ApiEnvelope[OverviewData](
        status="unavailable",
        data=None,
        message=UNAVAILABLE_MESSAGE,
        last_updated=None,
        source={"bucket": settings.gcs_bucket, "connected": status.connected},
    )
