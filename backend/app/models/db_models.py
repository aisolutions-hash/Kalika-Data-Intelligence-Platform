"""SQLAlchemy models for phase 3 persistence.

Activated only when DATABASE_URL is configured. Schema creation is explicit
(`create_schema`) and never runs against a database that has not been configured.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import BigInteger, Boolean, DateTime, Float, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class FileProcessingRow(Base):
    __tablename__ = "file_processing"
    __table_args__ = (
        UniqueConstraint("gcs_object_path", "object_generation", name="uq_processing_object_generation"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    gcs_object_path: Mapped[str] = mapped_column(String(1024), index=True)
    object_generation: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    filename: Mapped[str] = mapped_column(String(512))
    file_format: Mapped[str] = mapped_column(String(32), index=True)
    file_size: Mapped[int] = mapped_column(BigInteger, default=0)
    last_modified: Mapped[str | None] = mapped_column(String(64), nullable=True)
    processing_status: Mapped[str] = mapped_column(String(24), index=True, default="pending")
    extracted_records: Mapped[int] = mapped_column(Integer, default=0)
    extracted_metadata: Mapped[str] = mapped_column(Text, default="{}")
    processing_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    processing_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)


class UploadHistoryRow(Base):
    __tablename__ = "upload_history"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    bucket_name: Mapped[str] = mapped_column(String(128))
    destination_folder: Mapped[str] = mapped_column(String(1024))
    filename: Mapped[str] = mapped_column(String(512))
    file_size: Mapped[int] = mapped_column(BigInteger, default=0)
    upload_status: Mapped[str] = mapped_column(String(24), index=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)


class RLTrainingRunRow(Base):
    """Phase 5 training runs (activated only with DATABASE_URL)."""

    __tablename__ = "rl_training_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    model_version: Mapped[str] = mapped_column(String(64), index=True)
    algorithm: Mapped[str] = mapped_column(String(32), default="PPO")
    config: Mapped[str] = mapped_column(Text, default="{}")
    status: Mapped[str] = mapped_column(String(24), index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    timesteps: Mapped[int] = mapped_column(Integer, default=0)
    episodes: Mapped[int] = mapped_column(Integer, default=0)
    average_reward: Mapped[float] = mapped_column(Float, default=0)
    best_reward: Mapped[float] = mapped_column(Float, default=0)
    episode_rewards: Mapped[str] = mapped_column(Text, default="[]")
    action_distribution: Mapped[str] = mapped_column(Text, default="{}")
    evaluation: Mapped[str] = mapped_column(Text, default="{}")
    checkpoint_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    seed: Mapped[int] = mapped_column(Integer, default=42)


class GraphGenerationRow(Base):
    """Phase 6 — graph build history (no duplicate graph store)."""

    __tablename__ = "graph_generations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    signature: Mapped[str] = mapped_column(String(128), index=True)
    entity_count: Mapped[int] = mapped_column(Integer, default=0)
    relationship_count: Mapped[int] = mapped_column(Integer, default=0)
    component_count: Mapped[int] = mapped_column(Integer, default=0)
    source_files: Mapped[int] = mapped_column(Integer, default=0)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class GraphEntityRow(Base):
    __tablename__ = "graph_entities"
    __table_args__ = (UniqueConstraint("generation_id", "entity_id", name="uq_graph_entity_generation"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    generation_id: Mapped[str] = mapped_column(String(64), index=True)
    entity_id: Mapped[str] = mapped_column(String(512))
    entity_type: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(512))
    attributes: Mapped[str] = mapped_column(Text, default="{}")
    metrics: Mapped[str] = mapped_column(Text, default="{}")
    source_refs: Mapped[str] = mapped_column(Text, default="[]")
    first_seen: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_seen: Mapped[str | None] = mapped_column(String(64), nullable=True)


class GraphRelationshipRow(Base):
    __tablename__ = "graph_relationships"
    __table_args__ = (UniqueConstraint("generation_id", "relationship_id", name="uq_graph_rel_generation"),)

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    generation_id: Mapped[str] = mapped_column(String(64), index=True)
    relationship_id: Mapped[str] = mapped_column(String(64))
    source: Mapped[str] = mapped_column(String(512), index=True)
    target: Mapped[str] = mapped_column(String(512))
    relationship_type: Mapped[str] = mapped_column(String(40), index=True)
    confidence: Mapped[float] = mapped_column(Float, default=1.0)
    source_file: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    extraction_method: Mapped[str | None] = mapped_column(String(64), nullable=True)
    event_timestamp: Mapped[str | None] = mapped_column(String(64), nullable=True)


class RLActionRow(Base):
    __tablename__ = "rl_actions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    run_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    action: Mapped[str] = mapped_column(String(64), index=True)
    reward: Mapped[float] = mapped_column(Float, default=0)
    source: Mapped[str] = mapped_column(String(32), default="evaluation")
    episode: Mapped[int] = mapped_column(Integer, default=0)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class RLFeedbackRow(Base):
    __tablename__ = "rl_feedback"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    recommendation_id: Mapped[str] = mapped_column(String(64), index=True)
    rating: Mapped[str] = mapped_column(String(24))
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class UserRow(Base):
    """Phase 6 — local user/role store (JWT auth)."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    full_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(24), index=True, default="viewer")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RefreshTokenRow(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True)
    token_hash: Mapped[str] = mapped_column(String(128), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


Index("ix_processing_status_completed", FileProcessingRow.processing_status, FileProcessingRow.processing_completed_at)
Index("ix_upload_status_date", UploadHistoryRow.upload_status, UploadHistoryRow.uploaded_at)
Index("ix_rl_runs_status", RLTrainingRunRow.status, RLTrainingRunRow.started_at)


def create_schema(engine) -> None:
    """Explicit, idempotent schema bootstrap (Alembic preferred in production)."""
    Base.metadata.create_all(engine)
