"""Central configuration. No credentials are stored here — GCS uses ADC."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from dotenv import load_dotenv

load_dotenv()


def _cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@dataclass(frozen=True)
class Settings:
    app_name: str = field(default_factory=lambda: os.getenv("APP_NAME", "Kalika AI Data Intelligence API"))
    environment: str = field(default_factory=lambda: os.getenv("ENVIRONMENT", "development"))
    api_v1_prefix: str = field(default_factory=lambda: os.getenv("API_V1_PREFIX", "/api/v1"))
    cors_origins: list[str] = field(default_factory=_cors_origins)
    gcs_bucket: str = field(default_factory=lambda: os.getenv("GCS_BUCKET", "kalika_enterprises"))
    # Optional quota project for user ADC credentials (no credentials are stored).
    gcs_quota_project: str | None = field(default_factory=lambda: os.getenv("GCS_QUOTA_PROJECT"))
    gcs_cache_ttl_seconds: int = field(
        default_factory=lambda: int(os.getenv("GCS_CACHE_TTL_SECONDS", "300"))
    )
    gcs_page_size: int = field(default_factory=lambda: int(os.getenv("GCS_PAGE_SIZE", "1000")))
    # Phase 3 — upload and processing limits
    max_upload_bytes: int = field(default_factory=lambda: int(os.getenv("MAX_UPLOAD_BYTES", str(50 * 1024 * 1024))))
    max_extraction_bytes: int = field(
        default_factory=lambda: int(os.getenv("MAX_EXTRACTION_BYTES", str(25 * 1024 * 1024)))
    )
    max_processing_batch: int = field(default_factory=lambda: int(os.getenv("MAX_PROCESSING_BATCH", "20")))
    processing_timeout_seconds: int = field(
        default_factory=lambda: int(os.getenv("PROCESSING_TIMEOUT_SECONDS", "45"))
    )
    max_archive_depth: int = field(default_factory=lambda: int(os.getenv("MAX_ARCHIVE_DEPTH", "1")))
    max_archive_entries: int = field(default_factory=lambda: int(os.getenv("MAX_ARCHIVE_ENTRIES", "100")))
    max_archive_uncompressed_bytes: int = field(
        default_factory=lambda: int(os.getenv("MAX_ARCHIVE_UNCOMPRESSED_BYTES", str(20 * 1024 * 1024)))
    )
    upload_enabled: bool = field(
        default_factory=lambda: os.getenv("GCS_UPLOAD_ENABLED", "true").lower() == "true"
    )
    # Phase 4 — graph construction and per-request limits
    graph_max_entities: int = field(default_factory=lambda: int(os.getenv("GRAPH_MAX_ENTITIES", "6000")))
    graph_max_relationships: int = field(
        default_factory=lambda: int(os.getenv("GRAPH_MAX_RELATIONSHIPS", "30000"))
    )
    graph_default_node_limit: int = field(
        default_factory=lambda: int(os.getenv("GRAPH_DEFAULT_NODE_LIMIT", "80"))
    )
    graph_default_edge_limit: int = field(
        default_factory=lambda: int(os.getenv("GRAPH_DEFAULT_EDGE_LIMIT", "200"))
    )
    graph_community_max_nodes: int = field(
        default_factory=lambda: int(os.getenv("GRAPH_COMMUNITY_MAX_NODES", "2000"))
    )
    # Phase 5 — reinforcement learning (bounded, advisory only)
    rl_max_timesteps: int = field(default_factory=lambda: int(os.getenv("RL_MAX_TIMESTEPS", "4096")))
    rl_default_timesteps: int = field(default_factory=lambda: int(os.getenv("RL_DEFAULT_TIMESTEPS", "512")))
    rl_max_episode_steps: int = field(default_factory=lambda: int(os.getenv("RL_MAX_EPISODE_STEPS", "20")))
    rl_checkpoint_dir: str = field(
        default_factory=lambda: os.path.abspath(
            os.getenv("RL_CHECKPOINT_DIR", os.path.join(os.path.dirname(__file__), "..", "..", ".rl_checkpoints"))
        )
    )
    rl_training_enabled: bool = field(
        default_factory=lambda: os.getenv("RL_TRAINING_ENABLED", "true").lower() == "true"
    )
    # Phase 6 — database, auth, reports, extraction capabilities
    database_url: str | None = field(default_factory=lambda: os.getenv("DATABASE_URL"))
    db_pool_size: int = field(default_factory=lambda: int(os.getenv("DB_POOL_SIZE", "5")))
    db_max_overflow: int = field(default_factory=lambda: int(os.getenv("DB_MAX_OVERFLOW", "10")))
    db_pool_timeout: int = field(default_factory=lambda: int(os.getenv("DB_POOL_TIMEOUT", "30")))
    jwt_secret: str | None = field(default_factory=lambda: os.getenv("JWT_SECRET"))
    jwt_algorithm: str = field(default_factory=lambda: os.getenv("JWT_ALGORITHM", "HS256"))
    access_token_minutes: int = field(default_factory=lambda: int(os.getenv("ACCESS_TOKEN_MINUTES", "30")))
    refresh_token_days: int = field(default_factory=lambda: int(os.getenv("REFRESH_TOKEN_DAYS", "7")))
    auth_enabled: bool = field(
        default_factory=lambda: os.getenv("AUTH_ENABLED", "false").lower() == "true"
    )
    admin_bootstrap_email: str | None = field(default_factory=lambda: os.getenv("ADMIN_BOOTSTRAP_EMAIL"))
    admin_bootstrap_password: str | None = field(default_factory=lambda: os.getenv("ADMIN_BOOTSTRAP_PASSWORD"))
    transcription_provider: str = field(default_factory=lambda: os.getenv("TRANSCRIPTION_PROVIDER", "none"))
    ocr_enabled: bool = field(default_factory=lambda: os.getenv("OCR_ENABLED", "true").lower() == "true")
    video_frame_sampling: bool = field(
        default_factory=lambda: os.getenv("VIDEO_FRAME_SAMPLING", "false").lower() == "true"
    )
    report_max_rows: int = field(default_factory=lambda: int(os.getenv("REPORT_MAX_ROWS", "1000")))
    data_pipeline_enabled: bool = field(
        default_factory=lambda: os.getenv("DATA_PIPELINE_ENABLED", "false").lower() == "true"
    )
    phase: int = 7


settings = Settings()
