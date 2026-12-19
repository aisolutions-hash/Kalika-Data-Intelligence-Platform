import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { Button } from '@/components/ui/Button';
import { AIInsightsWidget } from '@/components/widgets/AIInsightsWidget';
import { DataGrowthWidget } from '@/components/widgets/DataGrowthWidget';
import { FileDistributionWidget } from '@/components/widgets/FileDistributionWidget';
import { ProcessingActivityWidget } from '@/components/widgets/ProcessingActivityWidget';
import { RecentActivityWidget } from '@/components/widgets/RecentActivityWidget';
import { ReinforcementLearningWidget } from '@/components/widgets/ReinforcementLearningWidget';
import { StorageOverviewWidget } from '@/components/widgets/StorageOverviewWidget';
import { TemporalGraphWidget } from '@/components/widgets/TemporalGraphWidget';
import { useGcs } from '@/context/GcsContext';
import { useGraph } from '@/context/GraphContext';
import { useRL } from '@/context/RLContext';
import { useOverviewData } from '@/hooks/useOverviewData';
import { useProcessingAnalytics } from '@/hooks/useProcessingAnalytics';
import { formatTimestamp } from '@/lib/utils';
import type { WidgetProps } from '@/components/widgets/types';

export function Overview() {
  const { state, payload, error, refresh } = useOverviewData();
  const { state: gcsState, dashboard: gcs, error: gcsError, errorCode, refresh: gcsRefresh } = useGcs();
  const processing = useProcessingAnalytics();
  const graph = useGraph();
  const rl = useRL();
  const data = state === 'ready' ? payload?.data ?? null : null;

  const shared: Omit<WidgetProps, 'index'> = {
    state,
    data,
    message: payload?.message ?? null,
    error,
    onRetry: refresh,
    gcs: gcsState === 'ready' ? gcs : null,
    gcsState,
    gcsError,
    onGcsRetry: gcsRefresh,
    processing: processing.state === 'ready' ? processing.analytics : null,
    processingState: processing.state,
    processingError: processing.error,
    onProcessingRetry: processing.refresh,
    graph: graph.state === 'ready' ? graph.statistics : null,
    graphState: graph.state,
    graphError: graph.error,
    onGraphRetry: graph.refresh,
    graphPreview: graph.preview,
    graphTimeline: graph.timeline,
    rlStatus: rl.status,
    rlEvaluation: rl.evaluation,
    rlHistory: rl.history,
    rlState: rl.state,
    rlError: rl.error,
    onRLRetry: rl.refresh,
  };

  return (
    <>
      <DashboardHeader
        title="Overview"
        subtitle="Your unified AI-powered business data intelligence workspace."
        onRefresh={gcsRefresh}
        refreshing={gcsState === 'loading'}
        lastUpdated={gcs?.last_updated ?? null}
        dataState={gcsState}
      />

      {gcsState === 'error' && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-negative/25 bg-negative-soft/60 px-4 py-3">
          <AlertTriangle size={15} className="shrink-0 text-negative" />
          <p className="min-w-0 flex-1 text-2xs leading-relaxed text-ink-soft">
            <span className="font-semibold">GCS connection error{errorCode ? ` (${errorCode})` : ''}.</span>{' '}
            {gcsError ?? 'Unable to reach the GCS inventory service.'}
          </p>
          <Button onClick={gcsRefresh} className="shrink-0">Retry connection</Button>
        </div>
      )}

      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface/70 px-4 py-3">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-2xs leading-relaxed text-ink-muted">
          <span className="font-semibold text-ink-soft">Data integrity.</span> Inventory metrics come from object
          metadata in <code className="rounded bg-line-soft px-1 py-0.5 text-ink-soft">gs://kalika_enterprises</code>{' '}
          using read-only ADC credentials. File contents are never downloaded.
          {gcs && (
            <>
              {' '}Authenticated via <span className="font-medium text-ink-soft">{gcs.status.auth_type}</span> ({gcs.status.runtime});
              last scan {formatTimestamp(gcs.last_updated)}.
            </>
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-6 xl:grid-cols-12">
        <StorageOverviewWidget {...shared} index={0} />
        <FileDistributionWidget {...shared} index={1} />
        <ProcessingActivityWidget {...shared} index={2} />
        <DataGrowthWidget {...shared} index={3} />
        <TemporalGraphWidget {...shared} index={4} />
        <ReinforcementLearningWidget {...shared} index={5} />
        <AIInsightsWidget {...shared} index={6} />
        <RecentActivityWidget {...shared} index={7} />
      </div>

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-2xs text-ink-faint">
        <span>Kalika AI · Data Intelligence Platform</span>
        <span>Phase 5 · GCS inventory + processing + graph intelligence + advisory RL</span>
      </footer>
    </>
  );
}
