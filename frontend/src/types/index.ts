/**
 * Shared data models. These mirror `backend/app/models/schemas.py`.
 * No field here carries a default/sample value — every number must come from the API.
 */

export type DataState = 'loading' | 'ready' | 'unavailable' | 'error';

export interface ApiEnvelope<T> {
  /** `ready` only when real analysed data is present. */
  status: 'ready' | 'unavailable' | 'error';
  data: T | null;
  message: string | null;
  last_updated: string | null;
  generated_at: string;
  source: {
    bucket: string;
    connected: boolean;
  };
}

export interface OverviewData {
  storage: {
    total_files: number;
    total_storage_bytes: number;
    processed_files: number;
    pending_files: number;
    storage_used_bytes: number;
    storage_limit_bytes: number;
    file_count_trend: TimePoint[];
  };
  file_distribution: Array<{
    category: string;
    file_count: number;
    storage_bytes: number;
    storage_percentage: number;
  }>;
  processing: {
    successful: number;
    failed: number;
    pending: number;
    records_extracted: number;
    daily_activity: Array<TimePoint & { failed?: number }>;
  };
  growth: {
    daily_uploads: TimePoint[];
    storage_growth: TimePoint[];
    monthly_trend: TimePoint[];
  };
  temporal_graph: {
    total_entities: number;
    total_relationships: number;
    time_based_events: number;
    processing_status: string;
    nodes: GraphNode[];
    edges: GraphEdge[];
    relationship_trend: TimePoint[];
  };
  reinforcement_learning: {
    available_algorithms: string[];
    training_status: string;
    training_episodes: number;
    average_reward: number;
    reward_progression: TimePoint[];
  };
  insights: Array<{
    id: string;
    category: string;
    title: string;
    detail: string;
    generated_at: string;
  }>;
  recent_activity: Array<{
    id: string;
    label: string;
    description: string;
    status: string;
    timestamp: string;
    kind: 'upload' | 'processing' | 'analytics' | 'model';
  }>;
}

export interface TimePoint {
  date: string;
  value: number;
}

export interface GraphNode {
  id: string;
  label: string;
  group: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
  phase: number;
}

/* ---------------- Phase 2 — GCS inventory models ---------------- */

export interface ConnectionStatus {
  connected: boolean;
  authenticated: boolean;
  auth_type: string;
  project: string | null;
  bucket: string;
  bucket_exists: boolean;
  list_permission: boolean;
  scope: string;
  runtime: string;
  error_code: string | null;
  error_message: string | null;
  checked_at: string;
}

export interface BucketInfo {
  name: string;
  exists: boolean;
  location: string | null;
  location_type: string | null;
  storage_class: string | null;
  time_created: string | null;
  updated: string | null;
  versioning_enabled: boolean | null;
  requester_pays: boolean | null;
  metageneration: number | null;
  object_count: number;
  folder_markers: number;
  file_count: number;
  total_size_bytes: number;
  last_modified: string | null;
  retrieved_at: string;
}

export interface GCSObject {
  name: string;
  path: string;
  gcs_uri: string;
  extension: string;
  mime_type: string | null;
  size_bytes: number;
  last_modified: string | null;
  created: string | null;
  storage_class: string | null;
  prefix: string | null;
  category: string;
  generation?: number | null;
}

export interface FileStats {
  total_objects: number;
  total_files: number;
  folder_markers: number;
  total_size_bytes: number;
  distinct_extensions: number;
  distinct_categories: number;
  distinct_prefixes: number;
  average_file_size_bytes: number;
  largest_file_size_bytes: number;
  first_created: string | null;
  last_modified: string | null;
  last_uploaded: string | null;
}

export interface FormatDistributionItem {
  extension: string;
  label: string;
  category: string;
  file_count: number;
  storage_bytes: number;
  storage_percentage: number;
  file_percentage: number;
}

export interface CategoryStatsItem {
  category: string;
  file_count: number;
  storage_bytes: number;
  storage_percentage: number;
  file_percentage: number;
  formats: string[];
}

export interface StorageStats {
  total_bytes: number;
  total_files: number;
  average_file_size_bytes: number;
  largest_file_size_bytes: number;
  by_storage_class: Array<{ storage_class: string; file_count: number; storage_bytes: number }>;
  top_prefixes: Array<{ prefix: string; file_count: number; storage_bytes: number }>;
  largest_files: GCSObject[];
}

export interface RecentUpload extends GCSObject {
  timestamp: string | null;
}

export interface PaginatedFiles {
  items: GCSObject[];
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
  filters: Record<string, string>;
}

/** Single cached payload that feeds the existing dashboard widgets. */
export interface GcsDashboard {
  status: ConnectionStatus;
  bucket: BucketInfo;
  file_stats: FileStats;
  formats: FormatDistributionItem[];
  categories: CategoryStatsItem[];
  storage: StorageStats;
  recent_uploads: RecentUpload[];
  daily_uploads: TimePoint[];
  cumulative_files: TimePoint[];
  last_updated: string | null;
  generated_at: string;
}

/* ---------------- Phase 3 — folders, uploads, processing ---------------- */

export interface FolderItem {
  name: string;
  prefix: string;
  gcs_uri: string;
}

export interface FolderFile extends GCSObject {
  processing_status: string;
}

export interface Breadcrumb {
  name: string;
  prefix: string;
}

export interface FolderContents {
  bucket: string;
  prefix: string;
  gcs_uri: string;
  folders: FolderItem[];
  files: FolderFile[];
  breadcrumbs: Breadcrumb[];
  page_size: number;
  next_page_token: string | null;
  has_more: boolean;
  folder_count: number;
  file_count: number;
  total_size_bytes: number;
  last_modified: string | null;
}

export interface FolderMetadata {
  bucket: string;
  prefix: string;
  folder_count: number;
  file_count: number;
  total_size_bytes: number;
  last_modified: string | null;
}

export interface UploadCapabilities {
  enabled: boolean;
  scope: string;
  max_upload_bytes: number;
  reason: string | null;
  verified: boolean;
}

export interface UploadResultItem {
  filename: string;
  destination: string;
  gcs_uri: string | null;
  size_bytes: number;
  content_type: string | null;
  generation: number | null;
  status: 'success' | 'failed' | 'conflict' | string;
  error_code: string | null;
  error_message: string | null;
}

export interface UploadJob {
  id: string;
  bucket: string;
  destination_prefix: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  items: UploadResultItem[];
  processing?: ProcessingTrigger | null;
}

export interface UploadHistoryItem {
  id: string;
  bucket_name: string;
  destination_folder: string;
  filename: string;
  file_size: number;
  upload_status: string;
  uploaded_at: string;
  error_message: string | null;
}

export interface FileProcessing {
  id: string;
  gcs_object_path: string;
  object_generation: number | null;
  filename: string;
  file_format: string;
  file_size: number;
  last_modified: string | null;
  processing_status: string;
  extracted_records: number;
  extracted_metadata: {
    columns?: string[];
    numerical_fields?: string[];
    categorical_fields?: string[];
    tables?: string[];
    details?: Record<string, unknown>;
  };
  processing_started_at: string | null;
  processing_completed_at: string | null;
  error_message: string | null;
  warnings: string[];
}

export interface ProcessingRunResult {
  run_id: string;
  discovered: number;
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  records_extracted: number;
  started_at: string;
  completed_at: string | null;
  items: FileProcessing[];
}

export interface ProcessingStatus {
  total_discovered: number;
  successful: number;
  failed: number;
  skipped: number;
  pending: number;
  records_extracted: number;
  last_run_at: string | null;
  persistence: string;
  database_configured: boolean;
}

export interface ProcessingFilesPage {
  items: FileProcessing[];
  total: number;
  limit: number;
  offset: number;
}

export interface ProcessingAnalytics {
  total_files_discovered: number;
  total_files_processed: number;
  total_records_extracted: number;
  processing_success_rate: number;
  failed_files: number;
  pending_files: number;
  skipped_files: number;
  uploaded_files: number;
  total_uploaded_storage_bytes: number;
  format_distribution: Array<{
    extension: string;
    label: string;
    category: string;
    file_count: number;
    storage_bytes: number;
    storage_percentage: number;
    file_percentage: number;
  }>;
  activity_timeline: TimePoint[];
  data_quality: Record<string, number>;
  persistence: string;
}

/* ---------------- Phase 4 — temporal graph ---------------- */

export interface GraphEntity {
  id: string;
  entity_type: string;
  name: string;
  attributes: Record<string, unknown>;
  first_seen: string | null;
  last_seen: string | null;
  timestamp_kind: string | null;
  source_refs: string[];
  degree: number;
  metrics: Record<string, number>;
}

export interface GraphRelationship {
  id: string;
  source: string;
  target: string;
  relationship_type: string;
  confidence: number;
  source_file: string | null;
  extraction_method: string;
  valid_from: string | null;
  valid_to: string | null;
  event_timestamp: string | null;
  timestamp_kind: string | null;
  evidence: string | null;
  object_generation: number | null;
}

export interface GraphStatus {
  built: boolean;
  entity_count: number;
  relationship_count: number;
  source_files: number;
  processed_records: number;
  persistence: string;
  timestamp_kind: string;
  limitations: string[];
  generated_at: string;
}

export interface GraphStatistics {
  entity_count: number;
  relationship_count: number;
  entity_types: Record<string, number>;
  relationship_types: Record<string, number>;
  connected_components: number;
  graph_density: number;
  average_degree: number;
  top_entities: GraphEntity[];
  centrality: Record<string, Array<{ id: string; name: string; value: number }>>;
  temporal_coverage: Record<string, string | number | null>;
  data_quality_warnings: string[];
}

export interface GraphNetwork {
  nodes: GraphEntity[];
  edges: GraphRelationship[];
  total_nodes: number;
  total_edges: number;
  limit_nodes: number;
  limit_edges: number;
  truncated: boolean;
  filters: Record<string, string>;
}

export interface GraphEntitiesPage {
  items: GraphEntity[];
  total: number;
  limit: number;
  offset: number;
}

export interface GraphRelationshipsPage {
  items: GraphRelationship[];
  total: number;
  limit: number;
  offset: number;
}

export interface GraphTimelinePoint {
  date: string;
  new_entities: number;
  relationships_created: number;
  active_entities: number;
  entity_count: number;
  relationship_count: number;
  timestamp_kind: string;
}

export interface GraphCommunity {
  id: number;
  size: number;
  members: string[];
  dominant_type: string | null;
}

export interface DuplicateCandidate {
  entity_a: string;
  entity_b: string;
  match_confidence: number;
  evidence: string;
  suggestion: string;
}

export interface GraphAnalytics {
  statistics: GraphStatistics;
  timeline: GraphTimelinePoint[];
  relationship_distribution: Array<{ type: string; count: number }>;
  entity_activity: TimePoint[];
  network_growth: TimePoint[];
  communities_available: boolean;
  community_reason: string | null;
  limitations: string[];
}

/* ---------------- Phase 5 — reinforcement learning ---------------- */

export interface RLStateSummary {
  entity_count: number;
  relationship_count: number;
  graph_density: number;
  connected_components: number;
  average_degree: number;
  top_pagerank: number;
  community_count: number;
  processed_ratio: number;
  duplicate_ratio: number;
  quality_gap: number;
  timeline_periods: number;
  features: number[];
}

export interface RLEngineStatus {
  available: boolean;
  algorithm: string;
  gymnasium_available: boolean;
  sb3_available: boolean;
  model_loaded: boolean;
  training_status: string;
  training_runs: number;
  episodes_completed: number;
  action_space: string[];
  observation_dim: number;
  persistence: string;
  database_configured: boolean;
  advisory_only: boolean;
  limitations: string[];
}

export interface RLTrainingConfig {
  timesteps: number;
  learning_rate: number;
  seed: number;
  n_steps: number;
  batch_size: number;
}

export interface RLTrainingRun {
  id: string;
  model_version: string;
  algorithm: string;
  config: Record<string, number>;
  status: string;
  started_at: string;
  completed_at: string | null;
  timesteps: number;
  episodes: number;
  average_reward: number;
  best_reward: number;
  episode_rewards: number[];
  action_distribution: Record<string, number>;
  evaluation: Record<string, number>;
  checkpoint_path: string | null;
  error_message: string | null;
  seed: number;
}

export interface RLEvaluation {
  model_version: string | null;
  algorithm: string;
  episodes: number;
  average_reward: number;
  best_reward: number;
  action_distribution: Record<string, number>;
  evaluation: Record<string, number>;
  checkpoint_path: string | null;
  advisory_only: boolean;
}

export interface RLActionRecord {
  id: string;
  run_id: string | null;
  action: string;
  reward: number;
  source: string;
  episode: number;
  timestamp: string;
  advisory: boolean;
}

export interface RLRecommendation {
  id: string;
  category: string;
  action: string;
  title: string;
  detail: string;
  score: number;
  source: 'computed_metric' | 'rl_recommendation' | 'actual_data' | string;
  evidence: Record<string, unknown>;
  advisory: boolean;
  generated_at: string;
}

export interface RLRecommendations {
  recommended_entities: RLRecommendation[];
  processing_priorities: RLRecommendation[];
  incomplete_metadata: RLRecommendation[];
  structural_anomalies: RLRecommendation[];
  next_actions: RLRecommendation[];
  quality_insights: RLRecommendation[];
  model_version: string | null;
  limitations: string[];
}

export interface RLHistoryPage {
  items: RLTrainingRun[];
  total: number;
  limit: number;
  offset: number;
}

export interface RLActionsPage {
  items: RLActionRecord[];
  total: number;
  limit: number;
  offset: number;
}

export interface ProcessingTrigger {
  requested: boolean;
  processed: number;
  succeeded: number;
  failed: number;
  records_extracted: number;
  run_id: string | null;
  error_message: string | null;
}

export interface GraphSnapshot {
  as_of: string | null;
  network: GraphNetwork;
  event_count: number;
  entity_count: number;
  relationship_count: number;
  timestamp_kind: string;
  limitation: string | null;
}

/* ---------------- Phase 6 & 7 — Auth, Reports, Capabilities, System Health ---------------- */

export type UserRole = 'admin' | 'analyst' | 'viewer';

export interface AuthStatus {
  auth_enabled: boolean;
  jwt_configured: boolean;
  database_configured: boolean;
  persistence: string;
  roles: UserRole[];
  access_token_minutes: number;
  refresh_token_days: number;
}

export interface AuthMe {
  authenticated: boolean;
  auth_enabled: boolean;
  role: UserRole;
  user_id: string | null;
  email: string | null;
  permissions: string[];
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  role: UserRole;
  email: string | null;
}

export interface UserView {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string | null;
  last_login_at: string | null;
}

export interface UserCreatePayload {
  email: string;
  password: string;
  full_name?: string;
  role: UserRole;
}

export interface UserUpdatePayload {
  role?: UserRole;
  is_active?: boolean;
  full_name?: string;
}

export type ReportCategory = 'dashboard' | 'processing' | 'graph' | 'rl';
export type ExportFormat = 'csv' | 'xlsx' | 'pdf' | 'json';

export interface ReportSection {
  title: string;
  columns: string[];
  rows: Array<Array<string | number | boolean | null>>;
  total_rows: number;
  source: string;
  kind: string;
}

export interface ReportPayload {
  category: ReportCategory;
  generated_at: string;
  filters: { date_from: string | null; date_to: string | null };
  sections: ReportSection[];
  metadata: {
    bucket: string;
    persistence: string;
    advisory_only: boolean;
    sources: string[];
  };
  limitations: string[];
}

export interface SystemHealthComponent {
  name: string;
  status: 'healthy' | 'warning' | 'unavailable';
  summary: string;
  error: string | null;
  last_checked: string;
  details: Record<string, unknown>;
}

export interface SystemHealthResponse {
  status: 'healthy' | 'warning' | 'unavailable';
  checked_at: string;
  components: SystemHealthComponent[];
}

export interface ExtractionCapabilities {
  ocr: {
    available: boolean;
    enabled: boolean;
    binary: string | null;
    version: string | null;
    formats: string[];
    reason: string | null;
  };
  transcription: {
    available: boolean;
    provider: string;
    formats: string[];
    requires_paid_api: boolean;
    reason: string | null;
  };
  video: {
    available: boolean;
    ffprobe_available: boolean;
    ffmpeg_available: boolean;
    formats: string[];
    metadata_fields: string[];
    frame_sampling_enabled: boolean;
    reason: string | null;
  };
  limits: Record<string, number>;
}

/* ---------------- Explainability (XAI) ---------------- */

export interface XAIFeatureItem {
  index: number;
  key: string;
  label: string;
  formula: string;
  source: string;
  env_note: string | null;
  raw_value: number;
  normalized_value: number;
  importance: number;
  importance_method: string;
}

export interface XAIUtilityFactor {
  feature: string;
  label: string;
  contribution: number;
  direction: 'positive' | 'negative' | 'neutral' | string;
}

export interface XAIPPOFactor {
  feature: string;
  label: string;
  feature_value: number;
  probability_sensitivity: number;
  input_gradient: number;
  signed_contribution: number;
  value_sensitivity: number;
  direction: 'positive' | 'negative' | 'neutral' | string;
}

export interface XAIActionExplanation {
  action: string;
  label: string;
  utility_score: number;
  utility_formula: string;
  utility_factors: XAIUtilityFactor[];
  ppo_probability: number | null;
  ppo_factors: XAIPPOFactor[];
}

export interface XAIRecommendationExplanation {
  id: string;
  group: string;
  action: string;
  title: string;
  detail: string;
  score: number;
  source: string;
  advisory: boolean;
  evidence: Record<string, unknown>;
  utility_factors: XAIUtilityFactor[];
  ppo_factors: XAIPPOFactor[];
  traceability: {
    bucket: string;
    source_refs: string[];
    entity_id: string | null;
    graph_signature: string;
    timestamp_kind: string;
  };
}

export interface XAIOverview {
  model: {
    algorithm: string;
    ppo_available: boolean;
    model_version: string | null;
    model_source: string;
    state_value: number | null;
    policy_entropy: number | null;
    observation_dim: number;
    advisory_only: boolean;
  };
  methods: {
    active: string[];
    unavailable: Array<{ method: string; reason: string }>;
  };
  features: XAIFeatureItem[];
  action_explanations: XAIActionExplanation[];
  recommendation_explanations: XAIRecommendationExplanation[];
  limitations: string[];
}

export interface BusinessKPIItem {
  id: string;
  category: string;
  name: string;
  value: number | null;
  formatted_value: string;
  formula: string;
  source_file: string;
  sheet_or_table: string;
  source_columns: string[];
  record_count: number;
  sample_ids: string[];
  freshness: string | null;
  status: 'available' | 'unavailable';
  notes: string;
}

export interface BusinessKPIsResponse {
  status: 'ready' | 'unavailable';
  bucket: string;
  error: string | null;
  kpis: BusinessKPIItem[];
}
