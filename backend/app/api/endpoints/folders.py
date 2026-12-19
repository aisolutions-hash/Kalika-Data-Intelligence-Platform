"""Folder browser APIs — GCS prefixes + delimiter, no duplicate inventory APIs."""

from fastapi import APIRouter, Depends, Query

from app.api.endpoints._common import call as _call
from app.core.security import AuthContext, admin_access, read_access
from app.models import schemas as S
from app.services import gcs_service, processing_service

router = APIRouter(prefix="/gcs/folders", tags=["folders"])


@router.get("", response_model=S.FolderContents)
def browse(
    prefix: str = Query("", max_length=200),
    page_size: int = Query(50, ge=1, le=200),
    page_token: str | None = Query(None, max_length=500),
    _: AuthContext = Depends(read_access),
):
    contents = _call(gcs_service.browse_folder, prefix=prefix, page_size=page_size, page_token=page_token)
    processing_service.enrich_statuses(contents.files)
    return contents


@router.get("/metadata", response_model=S.FolderMetadata)
def metadata(prefix: str = Query("", max_length=200), _: AuthContext = Depends(read_access)):
    return _call(gcs_service.get_folder_metadata, prefix=prefix)


@router.post("", response_model=S.CreateFolderResult, status_code=201)
def create(request: S.CreateFolderRequest, _: AuthContext = Depends(admin_access)):
    return _call(gcs_service.create_folder, prefix=request.prefix, name=request.name)
