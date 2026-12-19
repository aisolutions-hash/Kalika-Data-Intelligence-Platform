"""Phase 6 — secure login, JWT access/refresh, logout, users and roles."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, EmailStr, Field

from app.core.config import settings
from app.core.security import (
    AuthContext, AuthError, ROLES, create_access_token, create_refresh_token,
    decode_token, get_auth_context, hash_password, require_roles, revoke_refresh, verify_password,
)
from app.services import repository

router = APIRouter(prefix="/auth", tags=["auth"])

ROLE_PERMISSIONS = {
    "admin": ["dashboard", "explore", "graph", "recommendations", "reports", "export",
              "upload", "folder_create", "processing", "rl_training", "user_management", "security"],
    "analyst": ["dashboard", "explore", "graph", "recommendations", "reports", "export"],
    "viewer": ["dashboard", "explore", "graph_readonly", "reports_readonly"],
}


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    role: str
    email: str | None = None


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=256)
    full_name: str | None = Field(None, max_length=255)
    role: str = Field("viewer", pattern="^(admin|analyst|viewer)$")


class UserUpdate(BaseModel):
    role: str | None = Field(None, pattern="^(admin|analyst|viewer)$")
    is_active: bool | None = None
    full_name: str | None = Field(None, max_length=255)


class UserView(BaseModel):
    id: str
    email: str
    full_name: str | None = None
    role: str
    is_active: bool
    created_at: str | None = None
    last_login_at: str | None = None


def _view(user: dict) -> UserView:
    return UserView(
        id=user["id"], email=user["email"], full_name=user.get("full_name"),
        role=user["role"], is_active=bool(user.get("is_active", True)),
        created_at=user.get("created_at"), last_login_at=user.get("last_login_at"),
    )


@router.get("/status")
def auth_status():
    return {
        "auth_enabled": settings.auth_enabled,
        "jwt_configured": bool(settings.jwt_secret),
        "database_configured": bool(settings.database_url),
        "persistence": repository.get_repository().persistence,
        "roles": list(ROLES),
        "access_token_minutes": settings.access_token_minutes,
        "refresh_token_days": settings.refresh_token_days,
    }


@router.post("/login", response_model=TokenPair)
def login(request: LoginRequest):
    if not settings.auth_enabled:
        raise AuthError(503, "auth_disabled", "Authentication is disabled; set AUTH_ENABLED=true and JWT_SECRET to enable login.")
    user = repository.get_repository().get_user_by_email(str(request.email).lower())
    if user is None or not user.get("is_active", True) or not verify_password(request.password, user["password_hash"]):
        raise AuthError(401, "invalid_credentials", "Invalid email or password.")
    repository.get_repository().update_user(user["id"], {"last_login_at": datetime.now(timezone.utc).isoformat()})
    return TokenPair(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(user),
        expires_in=settings.access_token_minutes * 60,
        role=user["role"],
        email=user["email"],
    )


@router.post("/refresh")
def refresh(request: RefreshRequest):
    if not settings.auth_enabled:
        raise AuthError(503, "auth_disabled", "Authentication is disabled.")
    payload = decode_token(request.refresh_token, "refresh")
    user = repository.get_repository().get_user_by_id(str(payload.get("sub", "")))
    if user is None or not user.get("is_active", True):
        raise AuthError(401, "invalid_credentials", "User no longer active.")
    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "expires_in": settings.access_token_minutes * 60,
        "role": user["role"],
    }


@router.post("/logout")
def logout(request: RefreshRequest):
    revoke_refresh(request.refresh_token)
    return {"status": "logged_out"}


@router.get("/me")
def me(context: AuthContext = Depends(get_auth_context)):
    return {
        "authenticated": context.enabled,
        "auth_enabled": context.enabled,
        "role": context.role,
        "user_id": context.user_id,
        "email": context.email,
        "permissions": ROLE_PERMISSIONS.get(context.role, []),
    }


@router.get("/roles")
def roles():
    return {"roles": ROLE_PERMISSIONS}


@router.get("/users", response_model=list[UserView])
def users(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    _: AuthContext = Depends(require_roles("admin")),
):
    return [_view(user) for user in repository.get_repository().list_users()[offset : offset + limit]]


@router.post("/users", response_model=UserView, status_code=201)
def create_user(request: UserCreate, _: AuthContext = Depends(require_roles("admin"))):
    repo = repository.get_repository()
    if repo.get_user_by_email(str(request.email).lower()):
        raise AuthError(409, "user_exists", "A user with this email already exists.")
    user = repo.create_user({
        "email": str(request.email).lower(),
        "password_hash": hash_password(request.password),
        "full_name": request.full_name,
        "role": request.role,
        "is_active": True,
    })
    return _view(user)


@router.patch("/users/{user_id}", response_model=UserView)
def update_user(user_id: str, request: UserUpdate, _: AuthContext = Depends(require_roles("admin"))):
    changes = request.model_dump(exclude_none=True)
    updated = repository.get_repository().update_user(user_id, changes)
    if updated is None:
        raise AuthError(404, "user_not_found", "User not found.")
    return _view(updated)
