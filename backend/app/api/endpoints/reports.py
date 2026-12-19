"""Phase 6 — reports generated from actual data and multi-format exports."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.core.security import AuthContext, analyst_access, read_access
from app.services import report_service

router = APIRouter(prefix="/reports", tags=["reports"])

FORMATS = ("csv", "xlsx", "pdf", "json")


class ExportRequest(BaseModel):
    category: str = Field(pattern="^(dashboard|processing|graph|rl)$")
    format: str = Field("csv", pattern="^(csv|xlsx|pdf|json)$")
    date_from: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    date_to: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")


@router.get("/categories")
def categories(_: AuthContext = Depends(read_access)):
    return {"categories": list(report_service.CATEGORIES), "formats": list(FORMATS)}


@router.get("/exports/formats")
def export_formats():
    return {"formats": list(FORMATS)}


@router.get("/{category}")
def report(
    category: str,
    date_from: str | None = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: str | None = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    _: AuthContext = Depends(read_access),
):
    try:
        return report_service.build_report(category, date_from, date_to)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail={"code": "unknown_category", "message": str(exc)}) from None


def _export(category: str, fmt: str, date_from: str | None, date_to: str | None) -> Response:
    try:
        payload = report_service.build_report(category, date_from, date_to)
        content, media_type, filename = report_service.export_report(payload, fmt)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_export", "message": str(exc)}) from None
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"',
                 "X-Report-Category": category, "X-Report-Generated-At": payload["generated_at"]},
    )


@router.get("/{category}/export")
def export_get(
    category: str,
    format: str = Query("csv", pattern="^(csv|xlsx|pdf|json)$"),
    date_from: str | None = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: str | None = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    _: AuthContext = Depends(analyst_access),
):
    return _export(category, format, date_from, date_to)


@router.post("/export")
def export_post(request: ExportRequest, _: AuthContext = Depends(analyst_access)):
    return _export(request.category, request.format, request.date_from, request.date_to)
