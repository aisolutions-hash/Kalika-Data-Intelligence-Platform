"""Pydantic models mirroring `frontend/src/types/index.ts`.

`OverviewData` describes future analytics results; the overview endpoint keeps
returning `data=None` until those services exist. Phase 2 adds models for real
GCS inventory metadata (never file contents).
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class TimePoint(BaseModel):
    date: str
    value: float


class StorageOverview(BaseModel):
    total_files: int = 0
    total_storage_bytes: float = 0
    processed_files: int = 0
    pending_files: int = 0
    storage_used_bytes: float = 0
    storage_limit_bytes: float = 0
    file_count_trend: list[TimePoint] = Field(default_factory=list)


class FileDistributionItem(BaseModel):
    category: str
    file_count: int = 0
    storage_bytes: float = 0
    storage_percentage: float = 0


class DailyActivity(TimePoint):
    failed: float = 0


class ProcessingActivity(BaseModel):
    successful: int = 0
    failed: int = 0
    pending: int = 0
    records_extracted: int = 0
    daily_activity: list[DailyActivity] = Field(default_factory=list)


class DataGrowth(BaseModel):
    daily_uploads: list[TimePoint] = Field(default_factory=list)
    storage_growth: list[TimePoint] = Field(default_factory=list)
    monthly_trend: list[TimePoint] = Field(default_factory=list)


class GraphNode(BaseModel):
    id: str
    label: str
    group: str


class GraphEdge(BaseModel):
    source: str
    target: str
    weight: float = 1


class TemporalGraphInsights(BaseModel):
    total_entities: int = 0
    total_relationships: int = 0
    time_based_events: int = 0
    processing_status: str = "Not started"
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
    relationship_trend: list[TimePoint] = Field(default_factory=list)


class ReinforcementLearningOverview(BaseModel):
    available_algorithms: list[str] = Field(default_factory=list)
    training_status: str = "Not configured"
    training_episodes: int = 0
    average_reward: float = 0
    reward_progression: list[TimePoint] = Field(default_factory=list)


class Insight(BaseModel):
    id: str
    category: str
    title: str
    detail: str
    generated_at: str


class ActivityEvent(BaseModel):
    id: str
    label: str
    description: str
    status: str
    timestamp: str
    kind: Literal["upload", "processing", "analytics", "model"]


class OverviewData(BaseModel):
    storage: StorageOverview
    file_distribution: list[FileDistributionItem]
    processing: ProcessingActivity
    growth: DataGrowth
    temporal_graph: TemporalGraphInsights
    reinforcement_learning: ReinforcementLearningOverview
    insights: list[Insight]
    recent_activity: list[ActivityEvent]


class DataSourceInfo(BaseModel):
    bucket: str
    connected: bool = False


class ApiEnvelope(BaseModel, Generic[T]):
    status: Literal["ready", "unavailable", "error"] = "unavailable"
    data: T | None = None
    message: str | None = None
    last_updated: str | None = None
    generated_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    source: DataSourceInfo


class HealthResponse(BaseModel):
    status: str = "ok"
    service: str
    environment: str
    phase: int


class CapabilityStatus(BaseModel):
    name: str
    implemented: bool = False
    phase: int


class MetaStatus(BaseModel):
    phase: int
    gcs_bucket: str
    data_pipeline_connected: bool
    capabilities: list[CapabilityStatus]


# ---------------------------------------------------------------------------
# Phase 2 — GCS connection, bucket metadata and file inventory
# ---------------------------------------------------------------------------


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


class ConnectionStatus(BaseModel):
    connected: bool = False
    authenticated: bool = False
    auth_type: str = "unknown"
    project: str | None = None
    bucket: str
    bucket_exists: bool = False
    list_permission: bool = False
    scope: str = "devstorage.read_only"
    runtime: str = "local"
    error_code: str | None = None
    error_message: str | None = None
    checked_at: str = Field(default_factory=_utcnow)


class BucketInfo(BaseModel):
    name: str
    exists: bool = False
    location: str | None = None
    location_type: str | None = None
    storage_class: str | None = None
    time_created: str | None = None
    updated: str | None = None
    versioning_enabled: bool | None = None
    requester_pays: bool | None = None
    metageneration: int | None = None
    object_count: int = 0
    folder_markers: int = 0
    file_count: int = 0
    total_size_bytes: int = 0
    last_modified: str | None = None
    retrieved_at: str = Field(default_factory=_utcnow)


class GCSObject(BaseModel):
    """Metadata for one real GCS object — no file content is ever read."""

    name: str
    path: str
    gcs_uri: str
    extension: str
    mime_type: str | None = None
    size_bytes: int = 0
    last_modified: str | None = None
    created: str | None = None
    storage_class: str | None = None
    prefix: str | None = None
    category: str
    generation: int | None = None


class FileStats(BaseModel):
    total_objects: int = 0
    total_files: int = 0
    folder_markers: int = 0
    total_size_bytes: int = 0
    distinct_extensions: int = 0
    distinct_categories: int = 0
    distinct_prefixes: int = 0
    average_file_size_bytes: float = 0
    largest_file_size_bytes: int = 0
    first_created: str | None = None
    last_modified: str | None = None
    last_uploaded: str | None = None


class FormatDistributionItem(BaseModel):
    extension: str
    label: str
    category: str
    file_count: int = 0
    storage_bytes: int = 0
    storage_percentage: float = 0
    file_percentage: float = 0


class CategoryStatsItem(BaseModel):
    category: str
    file_count: int = 0
    storage_bytes: int = 0
    storage_percentage: float = 0
    file_percentage: float = 0
    formats: list[str] = Field(default_factory=list)


class StorageClassUsage(BaseModel):
    storage_class: str
    file_count: int = 0
    storage_bytes: int = 0


class PrefixUsage(BaseModel):
    prefix: str
    file_count: int = 0
    storage_bytes: int = 0


class StorageStats(BaseModel):
    total_bytes: int = 0
    total_files: int = 0
    average_file_size_bytes: float = 0
    largest_file_size_bytes: int = 0
    by_storage_class: list[StorageClassUsage] = Field(default_factory=list)
    top_prefixes: list[PrefixUsage] = Field(default_factory=list)
    largest_files: list[GCSObject] = Field(default_factory=list)


class RecentUpload(GCSObject):
    timestamp: str | None = None


class PaginatedFiles(BaseModel):
    items: list[GCSObject] = Field(default_factory=list)
    page: int = 1
    page_size: int = 50
    total_items: int = 0
    total_pages: int = 0
    has_next: bool = False
    has_previous: bool = False
    filters: dict[str, str] = Field(default_factory=dict)


class GcsDashboard(BaseModel):
    """One cached payload feeding the existing dashboard widgets."""

    status: ConnectionStatus
    bucket: BucketInfo
    file_stats: FileStats
    formats: list[FormatDistributionItem]
    categories: list[CategoryStatsItem]
    storage: StorageStats
    recent_uploads: list[RecentUpload]
    daily_uploads: list[TimePoint] = Field(default_factory=list)
    cumulative_files: list[TimePoint] = Field(default_factory=list)
    last_updated: str | None = None
    generated_at: str = Field(default_factory=_utcnow)


# ---------------------------------------------------------------------------
# Phase 3 — folder browsing, uploads, processing and analytics
# ---------------------------------------------------------------------------

PROCESSING_STATUSES = ("pending", "success", "failed", "skipped")


class FolderItem(BaseModel):
    name: str
    prefix: str
    gcs_uri: str


class FolderFile(GCSObject):
    processing_status: str = "pending"


class Breadcrumb(BaseModel):
    name: str
    prefix: str


class FolderContents(BaseModel):
    bucket: str
    prefix: str
    gcs_uri: str
    folders: list[FolderItem] = Field(default_factory=list)
    files: list[FolderFile] = Field(default_factory=list)
    breadcrumbs: list[Breadcrumb] = Field(default_factory=list)
    page_size: int = 50
    next_page_token: str | None = None
    has_more: bool = False
    folder_count: int = 0
    file_count: int = 0
    total_size_bytes: int = 0
    last_modified: str | None = None


class FolderMetadata(BaseModel):
    bucket: str
    prefix: str
    folder_count: int = 0
    file_count: int = 0
    total_size_bytes: int = 0
    last_modified: str | None = None


class CreateFolderRequest(BaseModel):
    prefix: str = ""
    name: str = Field(min_length=1, max_length=80)


class CreateFolderResult(BaseModel):
    bucket: str
    prefix: str
    gcs_uri: str
    created: bool
    marker_path: str | None = None


class UploadCapabilities(BaseModel):
    enabled: bool
    scope: str = "devstorage.read_write"
    max_upload_bytes: int
    reason: str | None = None
    verified: bool = False


class UploadResultItem(BaseModel):
    filename: str
    destination: str
    gcs_uri: str | None = None
    size_bytes: int = 0
    content_type: str | None = None
    generation: int | None = None
    status: str = "success"
    error_code: str | None = None
    error_message: str | None = None


class ProcessingTrigger(BaseModel):
    requested: bool = False
    processed: int = 0
    succeeded: int = 0
    failed: int = 0
    records_extracted: int = 0
    run_id: str | None = None
    error_message: str | None = None


class UploadJob(BaseModel):
    id: str
    bucket: str
    destination_prefix: str
    status: str = "in_progress"
    created_at: str = Field(default_factory=_utcnow)
    completed_at: str | None = None
    items: list[UploadResultItem] = Field(default_factory=list)
    processing: ProcessingTrigger | None = None


class UploadHistoryItem(BaseModel):
    id: str
    bucket_name: str
    destination_folder: str
    filename: str
    file_size: int = 0
    upload_status: str
    uploaded_at: str = Field(default_factory=_utcnow)
    error_message: str | None = None


class ExtractionResult(BaseModel):
    """Derived data only — never the raw source file content."""

    file_format: str
    extracted_records: int = 0
    columns: list[str] = Field(default_factory=list)
    numerical_fields: list[str] = Field(default_factory=list)
    categorical_fields: list[str] = Field(default_factory=list)
    tables: list[str] = Field(default_factory=list)
    text_preview: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    warnings: list[str] = Field(default_factory=list)


class FileProcessing(BaseModel):
    id: str
    gcs_object_path: str
    object_generation: int | None = None
    filename: str
    file_format: str
    file_size: int = 0
    last_modified: str | None = None
    processing_status: str = "pending"
    extracted_records: int = 0
    extracted_metadata: dict[str, Any] = Field(default_factory=dict)
    processing_started_at: str | None = None
    processing_completed_at: str | None = None
    error_message: str | None = None
    warnings: list[str] = Field(default_factory=list)


class ProcessingRunRequest(BaseModel):
    limit: int = Field(default=10, ge=1, le=50)
    prefix: str | None = None
    force: bool = False


class ProcessingRunResult(BaseModel):
    run_id: str
    discovered: int = 0
    processed: int = 0
    succeeded: int = 0
    failed: int = 0
    skipped: int = 0
    records_extracted: int = 0
    started_at: str = Field(default_factory=_utcnow)
    completed_at: str | None = None
    items: list[FileProcessing] = Field(default_factory=list)


class ProcessingStatus(BaseModel):
    total_discovered: int = 0
    successful: int = 0
    failed: int = 0
    skipped: int = 0
    pending: int = 0
    records_extracted: int = 0
    last_run_at: str | None = None
    persistence: str = "ephemeral"
    database_configured: bool = False


class ProcessingRetryRequest(BaseModel):
    ids: list[str] | None = None


class ProcessingFilesPage(BaseModel):
    items: list[FileProcessing] = Field(default_factory=list)
    total: int = 0
    limit: int = 50
    offset: int = 0


class ProcessingAnalytics(BaseModel):
    total_files_discovered: int = 0
    total_files_processed: int = 0
    total_records_extracted: int = 0
    processing_success_rate: float = 0
    failed_files: int = 0
    pending_files: int = 0
    skipped_files: int = 0
    uploaded_files: int = 0
    total_uploaded_storage_bytes: int = 0
    format_distribution: list[FormatDistributionItem] = Field(default_factory=list)
    activity_timeline: list[TimePoint] = Field(default_factory=list)
    data_quality: dict[str, float] = Field(default_factory=dict)
    persistence: str = "ephemeral"


# ---------------------------------------------------------------------------
# Phase 4 — temporal graph, entities, relationships and analytics
# ---------------------------------------------------------------------------

FILE_TIMESTAMP_KIND = "gcs_file_metadata"


class GraphEntity(BaseModel):
    id: str
    entity_type: str
    name: str
    attributes: dict[str, Any] = Field(default_factory=dict)
    first_seen: str | None = None
    last_seen: str | None = None
    timestamp_kind: str | None = FILE_TIMESTAMP_KIND
    source_refs: list[str] = Field(default_factory=list)
    degree: int = 0
    metrics: dict[str, float] = Field(default_factory=dict)


class GraphRelationship(BaseModel):
    id: str
    source: str
    target: str
    relationship_type: str
    confidence: float = 1.0
    source_file: str | None = None
    extraction_method: str = ""
    valid_from: str | None = None
    valid_to: str | None = None
    event_timestamp: str | None = None
    timestamp_kind: str | None = FILE_TIMESTAMP_KIND
    evidence: str | None = None
    object_generation: int | None = None


class GraphStatus(BaseModel):
    built: bool = False
    entity_count: int = 0
    relationship_count: int = 0
    source_files: int = 0
    processed_records: int = 0
    persistence: str = "ephemeral"
    timestamp_kind: str = FILE_TIMESTAMP_KIND
    limitations: list[str] = Field(default_factory=list)
    generated_at: str = Field(default_factory=_utcnow)


class GraphStatistics(BaseModel):
    entity_count: int = 0
    relationship_count: int = 0
    entity_types: dict[str, int] = Field(default_factory=dict)
    relationship_types: dict[str, int] = Field(default_factory=dict)
    connected_components: int = 0
    graph_density: float = 0
    average_degree: float = 0
    top_entities: list[GraphEntity] = Field(default_factory=list)
    centrality: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)
    temporal_coverage: dict[str, Any] = Field(default_factory=dict)
    data_quality_warnings: list[str] = Field(default_factory=list)


class GraphNetwork(BaseModel):
    nodes: list[GraphEntity] = Field(default_factory=list)
    edges: list[GraphRelationship] = Field(default_factory=list)
    total_nodes: int = 0
    total_edges: int = 0
    limit_nodes: int = 0
    limit_edges: int = 0
    truncated: bool = False
    filters: dict[str, str] = Field(default_factory=dict)


class GraphEntitiesPage(BaseModel):
    items: list[GraphEntity] = Field(default_factory=list)
    total: int = 0
    limit: int = 50
    offset: int = 0


class GraphRelationshipsPage(BaseModel):
    items: list[GraphRelationship] = Field(default_factory=list)
    total: int = 0
    limit: int = 50
    offset: int = 0


class GraphTimelinePoint(BaseModel):
    date: str
    new_entities: int = 0
    relationships_created: int = 0
    active_entities: int = 0
    entity_count: int = 0
    relationship_count: int = 0
    timestamp_kind: str = FILE_TIMESTAMP_KIND


class GraphCommunity(BaseModel):
    id: int
    size: int = 0
    members: list[str] = Field(default_factory=list)
    dominant_type: str | None = None


class DuplicateCandidate(BaseModel):
    entity_a: str
    entity_b: str
    match_confidence: float = 0
    evidence: str = ""
    suggestion: str = "Review manually"


class GraphAnalytics(BaseModel):
    statistics: GraphStatistics
    timeline: list[GraphTimelinePoint] = Field(default_factory=list)
    relationship_distribution: list[dict[str, Any]] = Field(default_factory=list)
    entity_activity: list[TimePoint] = Field(default_factory=list)
    network_growth: list[TimePoint] = Field(default_factory=list)
    communities_available: bool = False
    community_reason: str | None = None
    limitations: list[str] = Field(default_factory=list)


class GraphSnapshot(BaseModel):
    as_of: str | None = None
    network: GraphNetwork
    event_count: int = 0
    entity_count: int = 0
    relationship_count: int = 0
    timestamp_kind: str = FILE_TIMESTAMP_KIND
    limitation: str | None = None


# ---------------------------------------------------------------------------
# Phase 5 — reinforcement learning & decision intelligence
# ---------------------------------------------------------------------------

RL_ACTIONS = (
    "explore_neighborhood",
    "prioritize_processing",
    "investigate_duplicates",
    "recommend_processing_action",
    "inspect_missing_metadata",
)
RL_SOURCES = ("computed_metric", "rl_recommendation", "actual_data")


class RLStateSummary(BaseModel):
    """Normalized observation features derived only from real graph/processing data."""

    entity_count: int = 0
    relationship_count: int = 0
    graph_density: float = 0
    connected_components: int = 0
    average_degree: float = 0
    top_pagerank: float = 0
    community_count: int = 0
    processed_ratio: float = 0
    duplicate_ratio: float = 0
    quality_gap: float = 0
    timeline_periods: int = 0
    features: list[float] = Field(default_factory=list)


class RLEngineStatus(BaseModel):
    available: bool = False
    algorithm: str = "PPO"
    gymnasium_available: bool = False
    sb3_available: bool = False
    model_loaded: bool = False
    training_status: str = "idle"
    training_runs: int = 0
    episodes_completed: int = 0
    action_space: list[str] = Field(default_factory=lambda: list(RL_ACTIONS))
    observation_dim: int = 0
    persistence: str = "ephemeral"
    database_configured: bool = False
    advisory_only: bool = True
    limitations: list[str] = Field(default_factory=list)


class RLTrainingConfig(BaseModel):
    timesteps: int = Field(default=512, ge=64, le=4096)
    learning_rate: float = Field(default=0.0003, ge=0.00001, le=0.01)
    seed: int = Field(default=42, ge=0, le=100000)
    n_steps: int = Field(default=64, ge=8, le=512)
    batch_size: int = Field(default=32, ge=8, le=256)


class RLTrainingRun(BaseModel):
    id: str
    model_version: str
    algorithm: str = "PPO"
    config: dict[str, Any] = Field(default_factory=dict)
    status: str = "queued"
    started_at: str = Field(default_factory=_utcnow)
    completed_at: str | None = None
    timesteps: int = 0
    episodes: int = 0
    average_reward: float = 0
    best_reward: float = 0
    episode_rewards: list[float] = Field(default_factory=list)
    action_distribution: dict[str, int] = Field(default_factory=dict)
    evaluation: dict[str, float] = Field(default_factory=dict)
    checkpoint_path: str | None = None
    error_message: str | None = None
    seed: int = 42


class RLActionRecord(BaseModel):
    id: str
    run_id: str | None = None
    action: str
    reward: float = 0
    source: str = "training"
    episode: int = 0
    timestamp: str = Field(default_factory=_utcnow)
    advisory: bool = True


class RLRecommendation(BaseModel):
    id: str
    category: str
    action: str
    title: str
    detail: str
    score: float = 0
    source: str = "computed_metric"
    evidence: dict[str, Any] = Field(default_factory=dict)
    advisory: bool = True
    generated_at: str = Field(default_factory=_utcnow)


class RLRecommendations(BaseModel):
    recommended_entities: list[RLRecommendation] = Field(default_factory=list)
    processing_priorities: list[RLRecommendation] = Field(default_factory=list)
    incomplete_metadata: list[RLRecommendation] = Field(default_factory=list)
    structural_anomalies: list[RLRecommendation] = Field(default_factory=list)
    next_actions: list[RLRecommendation] = Field(default_factory=list)
    quality_insights: list[RLRecommendation] = Field(default_factory=list)
    model_version: str | None = None
    limitations: list[str] = Field(default_factory=list)


class RLFeedbackRequest(BaseModel):
    recommendation_id: str
    rating: str = Field(pattern="^(helpful|not_helpful|applied)$")
    note: str | None = Field(None, max_length=500)


class RLFeedback(BaseModel):
    id: str
    recommendation_id: str
    rating: str
    note: str | None = None
    created_at: str = Field(default_factory=_utcnow)


class RLEvaluation(BaseModel):
    model_version: str | None = None
    algorithm: str = "PPO"
    episodes: int = 0
    average_reward: float = 0
    best_reward: float = 0
    action_distribution: dict[str, int] = Field(default_factory=dict)
    evaluation: dict[str, float] = Field(default_factory=dict)
    checkpoint_path: str | None = None
    advisory_only: bool = True


class RLHistoryPage(BaseModel):
    items: list[RLTrainingRun] = Field(default_factory=list)
    total: int = 0
    limit: int = 50
    offset: int = 0


class RLActionsPage(BaseModel):
    items: list[RLActionRecord] = Field(default_factory=list)
    total: int = 0
    limit: int = 50
    offset: int = 0
