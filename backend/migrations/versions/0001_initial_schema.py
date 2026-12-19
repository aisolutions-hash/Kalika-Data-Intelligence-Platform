"""Initial schema — all phase 3-6 tables (additive, non-destructive).

Revision ID: 0001
Revises:
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "file_processing",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("gcs_object_path", sa.String(1024), nullable=False),
        sa.Column("object_generation", sa.BigInteger(), nullable=True),
        sa.Column("filename", sa.String(512), nullable=False),
        sa.Column("file_format", sa.String(32), nullable=False),
        sa.Column("file_size", sa.BigInteger(), default=0),
        sa.Column("last_modified", sa.String(64), nullable=True),
        sa.Column("processing_status", sa.String(24), default="pending"),
        sa.Column("extracted_records", sa.Integer(), default=0),
        sa.Column("extracted_metadata", sa.Text(), default="{}"),
        sa.Column("processing_started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("processing_completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.UniqueConstraint("gcs_object_path", "object_generation", name="uq_processing_object_generation"),
    )
    op.create_index("ix_file_processing_gcs_object_path", "file_processing", ["gcs_object_path"])
    op.create_index("ix_file_processing_file_format", "file_processing", ["file_format"])
    op.create_index("ix_file_processing_processing_status", "file_processing", ["processing_status"])
    op.create_index("ix_processing_status_completed", "file_processing", ["processing_status", "processing_completed_at"])

    op.create_table(
        "upload_history",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("bucket_name", sa.String(128), nullable=False),
        sa.Column("destination_folder", sa.String(1024), nullable=False),
        sa.Column("filename", sa.String(512), nullable=False),
        sa.Column("file_size", sa.BigInteger(), default=0),
        sa.Column("upload_status", sa.String(24), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
    )
    op.create_index("ix_upload_history_upload_status", "upload_history", ["upload_status"])
    op.create_index("ix_upload_history_uploaded_at", "upload_history", ["uploaded_at"])
    op.create_index("ix_upload_status_date", "upload_history", ["upload_status", "uploaded_at"])

    op.create_table(
        "rl_training_runs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("model_version", sa.String(64), nullable=False),
        sa.Column("algorithm", sa.String(32), default="PPO"),
        sa.Column("config", sa.Text(), default="{}"),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("timesteps", sa.Integer(), default=0),
        sa.Column("episodes", sa.Integer(), default=0),
        sa.Column("average_reward", sa.Float(), default=0),
        sa.Column("best_reward", sa.Float(), default=0),
        sa.Column("episode_rewards", sa.Text(), default="[]"),
        sa.Column("action_distribution", sa.Text(), default="{}"),
        sa.Column("evaluation", sa.Text(), default="{}"),
        sa.Column("checkpoint_path", sa.Text(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("seed", sa.Integer(), default=42),
    )
    op.create_index("ix_rl_training_runs_model_version", "rl_training_runs", ["model_version"])
    op.create_index("ix_rl_training_runs_status", "rl_training_runs", ["status"])
    op.create_index("ix_rl_runs_status", "rl_training_runs", ["status", "started_at"])

    op.create_table(
        "graph_generations",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("signature", sa.String(128), nullable=False),
        sa.Column("entity_count", sa.Integer(), default=0),
        sa.Column("relationship_count", sa.Integer(), default=0),
        sa.Column("component_count", sa.Integer(), default=0),
        sa.Column("source_files", sa.Integer(), default=0),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_graph_generations_signature", "graph_generations", ["signature"])
    op.create_index("ix_graph_generations_generated_at", "graph_generations", ["generated_at"])

    op.create_table(
        "graph_entities",
        sa.Column("id", sa.String(96), primary_key=True),
        sa.Column("generation_id", sa.String(64), nullable=False),
        sa.Column("entity_id", sa.String(512), nullable=False),
        sa.Column("entity_type", sa.String(40), nullable=False),
        sa.Column("name", sa.String(512), nullable=False),
        sa.Column("attributes", sa.Text(), default="{}"),
        sa.Column("metrics", sa.Text(), default="{}"),
        sa.Column("source_refs", sa.Text(), default="[]"),
        sa.Column("first_seen", sa.String(64), nullable=True),
        sa.Column("last_seen", sa.String(64), nullable=True),
        sa.UniqueConstraint("generation_id", "entity_id", name="uq_graph_entity_generation"),
    )
    op.create_index("ix_graph_entities_generation_id", "graph_entities", ["generation_id"])
    op.create_index("ix_graph_entities_entity_type", "graph_entities", ["entity_type"])

    op.create_table(
        "graph_relationships",
        sa.Column("id", sa.String(96), primary_key=True),
        sa.Column("generation_id", sa.String(64), nullable=False),
        sa.Column("relationship_id", sa.String(64), nullable=False),
        sa.Column("source", sa.String(512), nullable=False),
        sa.Column("target", sa.String(512), nullable=False),
        sa.Column("relationship_type", sa.String(40), nullable=False),
        sa.Column("confidence", sa.Float(), default=1.0),
        sa.Column("source_file", sa.String(1024), nullable=True),
        sa.Column("extraction_method", sa.String(64), nullable=True),
        sa.Column("event_timestamp", sa.String(64), nullable=True),
        sa.UniqueConstraint("generation_id", "relationship_id", name="uq_graph_rel_generation"),
    )
    op.create_index("ix_graph_relationships_generation_id", "graph_relationships", ["generation_id"])
    op.create_index("ix_graph_relationships_source", "graph_relationships", ["source"])
    op.create_index("ix_graph_relationships_relationship_type", "graph_relationships", ["relationship_type"])

    op.create_table(
        "rl_actions",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("run_id", sa.String(64), nullable=True),
        sa.Column("action", sa.String(64), nullable=False),
        sa.Column("reward", sa.Float(), default=0),
        sa.Column("source", sa.String(32), default="evaluation"),
        sa.Column("episode", sa.Integer(), default=0),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rl_actions_run_id", "rl_actions", ["run_id"])
    op.create_index("ix_rl_actions_action", "rl_actions", ["action"])
    op.create_index("ix_rl_actions_timestamp", "rl_actions", ["timestamp"])

    op.create_table(
        "rl_feedback",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("recommendation_id", sa.String(64), nullable=False),
        sa.Column("rating", sa.String(24), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rl_feedback_recommendation_id", "rl_feedback", ["recommendation_id"])
    op.create_index("ix_rl_feedback_created_at", "rl_feedback", ["created_at"])

    op.create_table(
        "users",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("full_name", sa.String(255), nullable=True),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("role", sa.String(24), default="viewer"),
        sa.Column("is_active", sa.Boolean(), default=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"])

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.String(64), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked", sa.Boolean(), default=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])
    op.create_index("ix_refresh_tokens_token_hash", "refresh_tokens", ["token_hash"])
    op.create_index("ix_refresh_tokens_expires_at", "refresh_tokens", ["expires_at"])


def downgrade() -> None:
    for table in (
        "refresh_tokens", "users", "rl_feedback", "rl_actions", "graph_relationships",
        "graph_entities", "graph_generations", "rl_training_runs", "upload_history", "file_processing",
    ):
        op.drop_table(table)
