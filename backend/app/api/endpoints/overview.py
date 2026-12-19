from fastapi import APIRouter, Depends

from app.core.security import AuthContext, read_access
from app.models.schemas import ApiEnvelope, OverviewData
from app.services.overview_service import get_overview

router = APIRouter(tags=["overview"])


@router.get("/overview", response_model=ApiEnvelope[OverviewData])
def overview(_: AuthContext = Depends(read_access)) -> ApiEnvelope[OverviewData]:
    """Returns real analytics data once available; currently an empty envelope."""
    return get_overview()
