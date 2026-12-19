"""Secure admin bootstrap CLI (phase 6).

Usage:
    set ADMIN_BOOTSTRAP_EMAIL=admin@example.com
    set ADMIN_BOOTSTRAP_PASSWORD=<strong-password>
    python -m app.db.bootstrap_admin

No credentials are hardcoded or logged. Requires DATABASE_URL and a JWT secret.
"""

from __future__ import annotations

import uuid

from app.core.config import settings
from app.core.security import hash_password
from app.db.database import get_engine
from app.models.db_models import UserRow, create_schema


def bootstrap() -> int:
    if not settings.database_url:
        print("DATABASE_URL is required. Configure PostgreSQL credentials first.")
        return 1
    if not settings.admin_bootstrap_email or not settings.admin_bootstrap_password:
        print("ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD must be set in the environment.")
        return 1
    if len(settings.admin_bootstrap_password) < 12:
        print("Admin password must be at least 12 characters.")
        return 1
    engine = get_engine()
    if engine is None:
        print("PostgreSQL connection failed; check DATABASE_URL.")
        return 1
    create_schema(engine)
    from app.db.database import get_session_factory

    factory = get_session_factory()
    with factory() as session:
        existing = session.query(UserRow).filter(UserRow.email == settings.admin_bootstrap_email.lower()).first()
        if existing:
            print("Admin user already exists; no changes made.")
            return 0
        session.add(UserRow(
            id=uuid.uuid4().hex,
            email=settings.admin_bootstrap_email.lower(),
            full_name="Platform Administrator",
            password_hash=hash_password(settings.admin_bootstrap_password),
            role="admin",
            is_active=True,
        ))
        session.commit()
    print("Admin user created.")
    return 0


if __name__ == "__main__":
    raise SystemExit(bootstrap())
