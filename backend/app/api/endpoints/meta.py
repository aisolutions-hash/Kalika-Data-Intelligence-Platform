from fastapi import APIRouter, Depends

from app.core.config import settings
from app.core.security import AuthContext, read_access
from app.models.schemas import CapabilityStatus, MetaStatus
from app.services import gcs_service

router = APIRouter(tags=["meta"])

CAPABILITIES = [
    ("GCS inventory ingest", True, 2),
    ("File extraction & processing", True, 3),
    ("Analytics aggregations", True, 3),
    ("Temporal graph analytics", True, 4),
    ("Reinforcement learning training", True, 5),
    ("Explainability (XAI) & traceability", True, 7),
    ("Report generation & exports", True, 6),
    ("Authentication & role-based access", True, 6),
    ("System health & unified dashboard", True, 7),
]


@router.get("/meta/status", response_model=MetaStatus)
def meta_status(_: AuthContext = Depends(read_access)) -> MetaStatus:
    return MetaStatus(
        phase=settings.phase,
        gcs_bucket=settings.gcs_bucket,
        data_pipeline_connected=gcs_service.get_connection_status().connected,
        capabilities=[
            CapabilityStatus(name=name, implemented=implemented, phase=phase)
            for name, implemented, phase in CAPABILITIES
        ],
    )
