"""Authentication, password hashing, JWT and RBAC dependencies (phase 6).

Auth is activated with AUTH_ENABLED=true + JWT_SECRET; otherwise the API remains
in explicit local-development mode so existing integrations keep working.
No credentials, tokens or secrets are logged.
"""

from __future__ import annotations

import hashlib
import logging
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from fastapi import Depends, HTTPException, Request
from passlib.context import CryptContext

from app.core.config import settings
from app.services import repository

logger = logging.getLogger("kalika.auth")

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
ROLE_LEVELS = {"viewer": 0, "analyst": 1, "admin": 2}
ROLES = tuple(ROLE_LEVELS)

_revoked_refresh: set[str] = set()
_revoked_lock = threading.Lock()


class AuthError(HTTPException):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(status_code=status, detail={"code": code, "message": message})
        self.code = code


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return pwd_context.verify(password, password_hash)
    except Exception:  # noqa: BLE001
        return False


def _secret() -> str:
    if not settings.jwt_secret:
        raise AuthError(503, "auth_not_configured", "JWT_SECRET must be configured to enable authentication.")
    return settings.jwt_secret


def create_access_token(user: dict[str, Any]) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["id"]),
        "email": user["email"],
        "role": user["role"],
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(payload, _secret(), algorithm=settings.jwt_algorithm)


def create_refresh_token(user: dict[str, Any]) -> str:
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=settings.refresh_token_days)
    jti = uuid.uuid4().hex
    payload = {
        "sub": str(user["id"]),
        "type": "refresh",
        "jti": jti,
        "iat": now,
        "exp": expires_at,
    }
    token = jwt.encode(payload, _secret(), algorithm=settings.jwt_algorithm)
    try:
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        repository.get_repository().store_refresh_token(jti, str(user["id"]), token_hash, expires_at)
    except Exception:  # noqa: BLE001 - never block token creation if persistence fails transiently
        pass
    return token


def decode_token(token: str, expected_type: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, _secret(), algorithms=[settings.jwt_algorithm])
    except jwt.ExpiredSignatureError as exc:
        raise AuthError(401, "token_expired", "Session expired; please sign in again.") from exc
    except jwt.PyJWTError as exc:
        raise AuthError(401, "invalid_token", "Invalid authentication token.") from exc
    if payload.get("type") != expected_type:
        raise AuthError(401, "invalid_token", "Unexpected token type.")
    if expected_type == "refresh":
        jti = str(payload.get("jti", ""))
        if jti in _revoked_refresh or repository.get_repository().is_refresh_token_revoked(jti):
            raise AuthError(401, "token_revoked", "Refresh token has been revoked.")
    return payload


def revoke_refresh(token: str) -> None:
    try:
        payload = decode_token(token, "refresh")
        jti = str(payload["jti"])
        with _revoked_lock:
            _revoked_refresh.add(jti)
        repository.get_repository().revoke_refresh_token(jti)
    except AuthError:
        return


@dataclass(frozen=True)
class AuthContext:
    enabled: bool
    role: str
    user_id: str | None = None
    email: str | None = None

    @property
    def level(self) -> int:
        return ROLE_LEVELS.get(self.role, 0)


def get_auth_context(request: Request) -> AuthContext:
    if not settings.auth_enabled:
        return AuthContext(enabled=False, role="admin")
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        raise AuthError(401, "authentication_required", "Sign in to access this resource.")
    payload = decode_token(header.split(" ", 1)[1].strip(), "access")
    role = str(payload.get("role", "viewer"))
    if role not in ROLE_LEVELS:
        raise AuthError(403, "invalid_role", "User role is not recognised.")
    return AuthContext(enabled=True, role=role, user_id=payload.get("sub"), email=payload.get("email"))


def require_roles(*roles: str):
    """Dependency factory enforcing minimum role access on protected endpoints."""
    def dependency(context: AuthContext = Depends(get_auth_context)) -> AuthContext:
        if not context.enabled:
            return context
        needed = min((ROLE_LEVELS[role] for role in roles), default=0)
        if context.level < needed:
            raise AuthError(403, "insufficient_role", f"Requires {' / '.join(roles)} access.")
        return context
    return dependency


read_access = require_roles("viewer")
analyst_access = require_roles("analyst")
admin_access = require_roles("admin")
