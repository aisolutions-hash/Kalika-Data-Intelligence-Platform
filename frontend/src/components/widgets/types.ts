import type {
  DataState, GcsDashboard, GraphNetwork, GraphStatistics, GraphTimelinePoint,
  OverviewData, ProcessingAnalytics, RLEngineStatus, RLEvaluation, RLHistoryPage,
} from '@/types';

export interface WidgetProps {
  state: DataState;
  data: OverviewData | null;
  message?: string | null;
  error?: string | null;
  onRetry?: () => void;
  index: number;
  /** Phase 2: real GCS inventory payload (metadata only). */
  gcs?: GcsDashboard | null;
  gcsState?: DataState;
  gcsError?: string | null;
  onGcsRetry?: () => void;
  /** Phase 3: real processing analytics for the processing widget. */
  processing?: ProcessingAnalytics | null;
  processingState?: DataState;
  processingError?: string | null;
  onProcessingRetry?: () => void;
  /** Phase 4: real graph statistics, bounded preview network and timeline. */
  graph?: GraphStatistics | null;
  graphState?: DataState;
  graphError?: string | null;
  onGraphRetry?: () => void;
  graphPreview?: GraphNetwork | null;
  graphTimeline?: GraphTimelinePoint[];
  /** Phase 5: real RL engine status, evaluation and training history. */
  rlStatus?: RLEngineStatus | null;
  rlEvaluation?: RLEvaluation | null;
  rlHistory?: RLHistoryPage | null;
  rlState?: DataState;
  rlError?: string | null;
  onRLRetry?: () => void;
}
