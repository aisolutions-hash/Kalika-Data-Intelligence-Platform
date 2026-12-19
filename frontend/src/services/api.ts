import type {
  ApiEnvelope,
  BucketInfo,
  CategoryStatsItem,
  ConnectionStatus,
  FileProcessing,
  FileStats,
  FolderContents,
  FolderMetadata,
  FormatDistributionItem,
  GcsDashboard,
  GraphAnalytics,
  GraphCommunity,
  GraphEntitiesPage,
  GraphEntity,
  GraphNetwork,
  GraphRelationship,
  GraphRelationshipsPage,
  GraphSnapshot,
  GraphStatistics,
  GraphStatus,
  GraphTimelinePoint,
  DuplicateCandidate,
  HealthResponse,
  RLActionsPage,
  RLEngineStatus,
  RLEvaluation,
  RLHistoryPage,
  RLRecommendations,
  RLStateSummary,
  RLTrainingConfig,
  RLTrainingRun,
  OverviewData,
  PaginatedFiles,
  ProcessingAnalytics,
  ProcessingFilesPage,
  ProcessingRunResult,
  ProcessingStatus,
  RecentUpload,
  StorageStats,
  UploadCapabilities,
  UploadHistoryItem,
  UploadJob,
} from '@/types';

/**
 * Single entry point for backend communication.
 * Vite proxies `/api` to FastAPI in development; in production set VITE_API_BASE_URL.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parseError(response: Response): Promise<ApiError> {
  let message = `API request failed (${response.status})`;
  let code: string | undefined;
  try {
    const body = await response.json();
    const detail = body?.detail;
    if (typeof detail === 'string') message = detail;
    else if (detail && typeof detail === 'object') {
      message = detail.message ?? message;
      code = detail.code;
    }
  } catch {
    // Keep the status-based message when the body is not JSON.
  }
  return new ApiError(message, response.status, code);
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as T;
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as T;
}

export interface FileFilters {
  page?: number;
  page_size?: number;
  extension?: string;
  category?: string;
  prefix?: string;
  search?: string;
  refresh?: boolean;
}

function query(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      search.set(key, String(value));
    }
  }
  const suffix = search.toString();
  return suffix ? `?${suffix}` : '';
}

/** XHR upload so real byte-level progress can be reported. */
function uploadWithProgress(
  path: string,
  files: File[],
  destination: string,
  overwrite: boolean,
  onProgress?: (percent: number) => void,
  triggerProcessing = false,
  processingLimit = 3,
): Promise<UploadJob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE_URL}${path}`);
    xhr.responseType = 'text';
    const form = new FormData();
    for (const file of files) form.append('files', file, file.name);
    form.append('destination_prefix', destination);
    form.append('overwrite', String(overwrite));
    form.append('trigger_processing', String(triggerProcessing));
    form.append('processing_limit', String(processingLimit));

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      const text = xhr.responseText || '{}';
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(text) as UploadJob);
        } catch {
          reject(new ApiError('Invalid upload response', xhr.status));
        }
      } else {
        let message = `Upload failed (${xhr.status})`;
        let code: string | undefined;
        try {
          const detail = JSON.parse(text)?.detail;
          if (typeof detail === 'string') message = detail;
          else if (detail && typeof detail === 'object') {
            message = detail.message ?? message;
            code = detail.code;
          }
        } catch {
          // ignore malformed error body
        }
        reject(new ApiError(message, xhr.status, code));
      }
    };
    xhr.onerror = () => reject(new ApiError('Network error during upload', 0));
    xhr.onabort = () => reject(new ApiError('Upload was cancelled', 0));
    xhr.send(form);
  });
}

export const api = {
  getHealth: (signal?: AbortSignal) => request<HealthResponse>('/api/v1/health', signal),
  getOverview: (signal?: AbortSignal) =>
    request<ApiEnvelope<OverviewData>>('/api/v1/overview', signal),

  // Phase 2 — read-only GCS inventory APIs
  getGcsStatus: (refresh = false, signal?: AbortSignal) =>
    request<ConnectionStatus>(`/api/v1/gcs/status${query({ refresh })}`, signal),
  getGcsBucket: (refresh = false, signal?: AbortSignal) =>
    request<BucketInfo>(`/api/v1/gcs/bucket${query({ refresh })}`, signal),
  getGcsFileStats: (refresh = false, signal?: AbortSignal) =>
    request<FileStats>(`/api/v1/gcs/statistics/files${query({ refresh })}`, signal),
  getGcsFormats: (refresh = false, signal?: AbortSignal) =>
    request<FormatDistributionItem[]>(`/api/v1/gcs/statistics/formats${query({ refresh })}`, signal),
  getGcsCategories: (refresh = false, signal?: AbortSignal) =>
    request<CategoryStatsItem[]>(`/api/v1/gcs/statistics/categories${query({ refresh })}`, signal),
  getGcsStorage: (refresh = false, signal?: AbortSignal) =>
    request<StorageStats>(`/api/v1/gcs/statistics/storage${query({ refresh })}`, signal),
  getGcsFiles: (filters: FileFilters = {}, signal?: AbortSignal) =>
    request<PaginatedFiles>(`/api/v1/gcs/files${query(filters)}`, signal),
  getGcsRecent: (limit = 8, refresh = false, signal?: AbortSignal) =>
    request<RecentUpload[]>(`/api/v1/gcs/files/recent${query({ limit, refresh })}`, signal),
  getGcsDashboard: (refresh = false, signal?: AbortSignal) =>
    request<GcsDashboard>(`/api/v1/gcs/dashboard${query({ refresh })}`, signal),

  // Phase 3 — folder browser
  getFolders: (prefix = '', page_size = 50, page_token?: string | null, signal?: AbortSignal) =>
    request<FolderContents>(`/api/v1/gcs/folders${query({ prefix, page_size, page_token })}`, signal),
  getFolderMetadata: (prefix = '', signal?: AbortSignal) =>
    request<FolderMetadata>(`/api/v1/gcs/folders/metadata${query({ prefix })}`, signal),
  createFolder: (prefix: string, name: string) =>
    post<{ bucket: string; prefix: string; gcs_uri: string; created: boolean }>(
      '/api/v1/gcs/folders',
      { prefix, name },
    ),

  // Phase 3 — uploads
  getUploadStatus: (signal?: AbortSignal) =>
    request<UploadCapabilities>('/api/v1/uploads/status', signal),
  getUploadHistory: (limit = 50, signal?: AbortSignal) =>
    request<UploadHistoryItem[]>(`/api/v1/uploads/history${query({ limit })}`, signal),
  getUploadJob: (id: string, signal?: AbortSignal) =>
    request<UploadJob>(`/api/v1/uploads/jobs/${encodeURIComponent(id)}`, signal),
  uploadFiles: (
    files: File[],
    destination: string,
    overwrite = false,
    onProgress?: (percent: number) => void,
    triggerProcessing = false,
    processingLimit = 3,
  ) => uploadWithProgress('/api/v1/uploads', files, destination, overwrite, onProgress, triggerProcessing, processingLimit),

  // Phase 3 — processing
  startProcessing: (options: { limit?: number; prefix?: string; force?: boolean } = {}) =>
    post<ProcessingRunResult>('/api/v1/processing/start', options),
  retryProcessing: (ids?: string[]) => post<ProcessingRunResult>('/api/v1/processing/retry', { ids }),
  getProcessingStatus: (signal?: AbortSignal) =>
    request<ProcessingStatus>('/api/v1/processing/status', signal),
  getProcessingFiles: (options: { status?: string; limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    request<ProcessingFilesPage>(`/api/v1/processing/files${query(options)}`, signal),
  getProcessingFile: (id: string, signal?: AbortSignal) =>
    request<FileProcessing>(`/api/v1/processing/files/${encodeURIComponent(id)}`, signal),
  getProcessingAnalytics: (signal?: AbortSignal) =>
    request<ProcessingAnalytics>('/api/v1/processing/analytics', signal),

  // Phase 4 — temporal graph
  getGraphStatus: (refresh = false, signal?: AbortSignal) =>
    request<GraphStatus>(`/api/v1/graph/status${query({ refresh })}`, signal),
  getGraphStatistics: (refresh = false, signal?: AbortSignal) =>
    request<GraphStatistics>(`/api/v1/graph/statistics${query({ refresh })}`, signal),
  getGraphEntities: (options: { entity_type?: string; search?: string; limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    request<GraphEntitiesPage>(`/api/v1/graph/entities${query(options)}`, signal),
  getGraphEntity: (id: string, signal?: AbortSignal) =>
    request<GraphEntity>(`/api/v1/graph/entities/${encodeURIComponent(id)}`, signal),
  getGraphEntityRelationships: (id: string, relationship_type?: string, signal?: AbortSignal) =>
    request<GraphRelationship[]>(`/api/v1/graph/entities/${encodeURIComponent(id)}/relationships${query({ relationship_type })}`, signal),
  getGraphNetwork: (options: {
    entity_types?: string; relationship_types?: string; search?: string;
    date_from?: string; date_to?: string; limit_nodes?: number; limit_edges?: number; refresh?: boolean;
  } = {}, signal?: AbortSignal) =>
    request<GraphNetwork>(`/api/v1/graph/network${query(options)}`, signal),
  getGraphEntityNetwork: (id: string, depth = 1, signal?: AbortSignal) =>
    request<GraphNetwork>(`/api/v1/graph/network/${encodeURIComponent(id)}${query({ depth })}`, signal),
  getGraphRelationships: (options: {
    relationship_type?: string; source_file?: string; date_from?: string; date_to?: string;
    limit?: number; offset?: number;
  } = {}, signal?: AbortSignal) =>
    request<GraphRelationshipsPage>(`/api/v1/graph/relationships${query(options)}`, signal),
  getGraphAnalytics: (refresh = false, signal?: AbortSignal) =>
    request<GraphAnalytics>(`/api/v1/graph/analytics${query({ refresh })}`, signal),
  getGraphTimeline: (date_from?: string, date_to?: string, signal?: AbortSignal) =>
    request<GraphTimelinePoint[]>(`/api/v1/graph/timeline${query({ date_from, date_to })}`, signal),
  getGraphSnapshot: (date?: string, limit_nodes?: number, signal?: AbortSignal) =>
    request<GraphSnapshot>(`/api/v1/graph/snapshot${query({ date, limit_nodes })}`, signal),
  getGraphCommunities: (signal?: AbortSignal) =>
    request<GraphCommunity[]>('/api/v1/graph/communities', signal),
  getGraphDuplicates: (signal?: AbortSignal) =>
    request<DuplicateCandidate[]>('/api/v1/graph/quality/duplicates', signal),

  // Phase 5 — reinforcement learning & decision intelligence
  getRLStatus: (signal?: AbortSignal) => request<RLEngineStatus>('/api/v1/rl/status', signal),
  getRLConfig: (signal?: AbortSignal) => request<RLTrainingConfig>('/api/v1/rl/config', signal),
  setRLConfig: (config: RLTrainingConfig) => post<RLTrainingConfig>('/api/v1/rl/config', config),
  startRLTraining: (config?: RLTrainingConfig) =>
    post<RLTrainingRun>('/api/v1/rl/train', config ?? {}),
  getRLHistory: (limit = 50, offset = 0, signal?: AbortSignal) =>
    request<RLHistoryPage>(`/api/v1/rl/history${query({ limit, offset })}`, signal),
  getRLEvaluation: (version?: string, signal?: AbortSignal) =>
    request<RLEvaluation>(`/api/v1/rl/evaluation${query({ version })}`, signal),
  getRLRecommendations: (limit = 8, signal?: AbortSignal) =>
    request<RLRecommendations>(`/api/v1/rl/recommendations${query({ limit })}`, signal),
  getRLActions: (limit = 50, offset = 0, signal?: AbortSignal) =>
    request<RLActionsPage>(`/api/v1/rl/actions${query({ limit, offset })}`, signal),
  submitRLFeedback: (recommendationId: string, rating: string, note?: string) =>
    post<{ id: string; recommendation_id: string; rating: string }>('/api/v1/rl/feedback', {
      recommendation_id: recommendationId,
      rating,
      note,
    }),
  getRLState: (signal?: AbortSignal) => request<RLStateSummary>('/api/v1/rl/state', signal),
};
