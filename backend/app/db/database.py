"""PostgreSQL connection management (phase 6).

Single engine with pooling, activated ONLY when DATABASE_URL is configured.
No SQLite fallback, no invented credentials, no destructive schema operations.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings

logger = logging.getLogger("kalika.db")

_engine: Engine | None = None
_session_factory: sessionmaker | None = None
_init_error: str | None = None


def get_engine() -> Engine | None:
    global _engine, _session_factory, _init_error
    if _engine is not None:
        return _engine
    if not settings.database_url:
        return None
    if not settings.database_url.startswith("postgresql"):
        _init_error = "DATABASE_URL must be a PostgreSQL DSN; no other database is used."
        logger.warning(_init_error)
        return None
    try:
        engine = create_engine(
            settings.database_url,
            pool_size=settings.db_pool_size,
            max_overflow=settings.db_max_overflow,
            pool_timeout=settings.db_pool_timeout,
            pool_pre_ping=True,
            pool_recycle=1800,
            future=True,
        )
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        _engine = engine
        _session_factory = sessionmaker(bind=engine, expire_on_commit=False)
        return _engine
    except Exception as exc:  # noqa: BLE001
        _init_error = f"{type(exc).__name__}: {str(exc)[:180]}"
        logger.warning("PostgreSQL unavailable (%s)", type(exc).__name__)
        return None


def get_session_factory():
    get_engine()
    return _session_factory


def database_health() -> dict[str, Any]:
    engine = get_engine()
    if engine is None:
        return {
            "configured": bool(settings.database_url),
            "status": "unavailable",
            "error": _init_error or "DATABASE_URL is not configured.",
        }
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return {
            "configured": True,
            "status": "healthy",
            "pool_size": settings.db_pool_size,
            "max_overflow": settings.db_max_overflow,
        }
    except Exception as exc:  # noqa: BLE001
        return {"configured": True, "status": "unavailable", "error": type(exc).__name__}


def initialization_error() -> str | None:
    return _init_error


def reset_engine() -> None:
    global _engine, _session_factory, _init_error
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None
    _init_error = None
