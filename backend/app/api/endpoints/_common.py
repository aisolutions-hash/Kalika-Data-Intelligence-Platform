"""Shared error translation for GCS-backed endpoints."""

from __future__ import annotations

import logging
from typing import Any, Callable, TypeVar

from fastapi import HTTPException

from app.services.gcs_service import GCSServiceError
from app.services.rl_service import RLError

logger = logging.getLogger("kalika.api")
T = TypeVar("T")


def call(fn: Callable[..., T], **kwargs: Any) -> T:
    """Normalize typed GCS failures into structured HTTP errors."""
    try:
        return fn(**kwargs)
    except (GCSServiceError, RLError) as error:
        logger.warning("GCS API request failed: %s", error.code)
        raise HTTPException(
            status_code=error.status,
            detail={"code": error.code, "message": error.message},
        ) from None
