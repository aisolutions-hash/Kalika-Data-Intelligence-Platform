import {
  AlertTriangle,
  BrainCircuit,
  Database,
  FileCheck2,
  Files,
  GitBranch,
  HardDrive,
  Network,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { Skeleton } from '@/components/ui/Skeleton';
import { AIInsightsWidget } from '@/components/widgets/AIInsightsWidget';
import { DataGrowthWidget } from '@/components/widgets/DataGrowthWidget';
import { FileDistributionWidget } from '@/components/widgets/FileDistributionWidget';
import { ProcessingActivityWidget } from '@/components/widgets/ProcessingActivityWidget';
import { RecentActivityWidget } from '@/components/widgets/RecentActivityWidget';
import { ReinforcementLearningWidget } from '@/components/widgets/ReinforcementLearningWidget';
import { StorageOverviewWidget } from '@/components/widgets/StorageOverviewWidget';
import { TemporalGraphWidget } from '@/components/widgets/TemporalGraphWidget';
import type { WidgetProps } from '@/components/widgets/types';
import { useGcs } from '@/context/GcsContext';
import { useGraph } from '@/context/GraphContext';
import { useRL } from '@/context/RLContext';
import { useOverviewData } from '@/hooks/useOverviewData';
import { useProcessingAnalytics } from '@/hooks/useProcessingAnalytics';
import { areaOption, CHART_COLORS } from '@/lib/chart-options';
import { formatBytes, formatNumber, formatTimestamp } from '@/lib/utils';
import { api } from '@/services/api';
import type { BusinessKPIItem, TimePoint, UploadHistoryItem } from '@/types';

function cutoffIso(range: string): string | null {
  if (range === 'all') return null;
  const now = new Date();
  if (range === '7d') now.setDate(now.getDate() - 7);
  else if (range === '30d') now.setDate(now.getDate() - 30);
  else if (range === 'qtd') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    return new Date(now.getFullYear(), qStartMonth, 1).toISOString().slice(0, 10);
  } else if (range === 'ytd') {
    return `${now.getFullYear()}-01-01`;
  }
  return now.toISOString().slice(0, 10);
}

function filterPoints(points: TimePoint[], cutoff: string | null): TimePoint[] {
  if (!cutoff) return points;
  return points.filter((p) => p.date.slice(0, 10) >= cutoff);
}

export function Overview() {
  const { state, payload, error, refresh } = useOverviewData();
  const { state: gcsState, dashboard: gcs, error: gcsError, errorCode, refresh: gcsRefresh } = useGcs();
  const processing = useProcessingAnalytics();
  const graph = useGraph();
  const rl = useRL();
  const [dateRange, setDateRange] = useState('all');
  const [uploadHistory, setUploadHistory] = useState<UploadHistoryItem[]>([]);
  const [businessKpis, setBusinessKpis] = useState<BusinessKPIItem[]>([]);
  const [businessLoading, setBusinessLoading] = useState(true);

  const loadUploads = useCallback(() => {
    api.getUploadHistory(100).then(setUploadHistory).catch(() => setUploadHistory([]));
  }, []);

  const loadBusiness = useCallback((force = false) => {
    setBusinessLoading(true);
    api
      .getBusinessKPIs(force)
      .then((res) => setBusinessKpis(res.kpis.filter((k) => k.status === 'available')))
      .catch(() => setBusinessKpis([]))
      .finally(() => setBusinessLoading(false));
  }, []);

  useEffect(() => {
    loadUploads();
    loadBusiness(false);
  }, [loadUploads, loadBusiness]);

  const refreshAll = useCallback(() => {
    gcsRefresh();
    processing.refresh();
    graph.refresh();
    rl.refresh();
    refresh();
    loadUploads();
    loadBusiness(true);
  }, [gcsRefresh, processing, graph, rl, refresh, loadUploads, loadBusiness]);

  const cutoff = cutoffIso(dateRange);

  const filteredGcs = useMemo(() => {
    if (!gcs) return null;
    if (!cutoff) return gcs;
    return {
      ...gcs,
      daily_uploads: filterPoints(gcs.daily_uploads, cutoff),
      cumulative_files: filterPoints(gcs.cumulative_files, cutoff),
    };
  }, [gcs, cutoff]);

  const filteredTimeline = useMemo(
    () => (cutoff ? graph.timeline.filter((p) => p.date.slice(0, 10) >= cutoff) : graph.timeline),
    [graph.timeline, cutoff],
  );

  const uploadChartPoints = useMemo<TimePoint[]>(() => {
    const counts = new Map<string, number>();
    for (const item of uploadHistory) {
      const day = item.uploaded_at.slice(0, 10);
      if (cutoff && day < cutoff) continue;
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    if (counts.size === 0 && filteredGcs?.daily_uploads.length) {
      return filteredGcs.daily_uploads;
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value }));
  }, [uploadHistory, cutoff, filteredGcs]);

  const uploadChartOption =
    uploadChartPoints.length > 0
      ? areaOption([{ name: 'Uploads', points: uploadChartPoints, color: CHART_COLORS[1] }])
      : null;

  const data = state === 'ready' ? payload?.data ?? null : null;

  const shared: Omit<WidgetProps, 'index'> = {
    state,
    data,
    message: payload?.message ?? null,
    error,
    onRetry: refresh,
    gcs: gcsState === 'ready' ? filteredGcs : null,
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
    graphTimeline: filteredTimeline,
    rlStatus: rl.status,
    rlEvaluation: rl.evaluation,
    rlHistory: rl.history,
    rlState: rl.state,
    rlError: rl.error,
    onRLRetry: rl.refresh,
  };

  const kpis = [
    {
      label: 'Total Files',
      value: gcs ? formatNumber(gcs.file_stats.total_files) : '—',
      hint: gcs ? `${gcs.file_stats.distinct_extensions} formats` : 'GCS offline',
      icon: Files,
      loading: gcsState === 'loading',
    },
    {
      label: 'Total Storage',
      value: gcs ? formatBytes(gcs.file_stats.total_size_bytes) : '—',
      hint: gcs ? `Bucket ${gcs.bucket.name}` : 'GCS offline',
      icon: HardDrive,
      loading: gcsState === 'loading',
    },
    {
      label: 'Processed Files',
      value: processing.analytics ? formatNumber(processing.analytics.total_files_processed) : '—',
      hint: processing.analytics ? `${processing.analytics.processing_success_rate}% success` : 'Processing',
      icon: FileCheck2,
      loading: processing.state === 'loading',
    },
    {
      label: 'Extracted Records',
      value: processing.analytics ? formatNumber(processing.analytics.total_records_extracted) : '—',
      hint: processing.analytics ? `${processing.analytics.pending_files} pending` : 'Processing',
      icon: Database,
      loading: processing.state === 'loading',
    },
    {
      label: 'Graph Entities',
      value: graph.statistics ? formatNumber(graph.statistics.entity_count) : '—',
      hint: graph.statistics ? `${graph.statistics.connected_components} components` : 'Graph',
      icon: Network,
      loading: graph.state === 'loading',
    },
    {
      label: 'Graph Relationships',
      value: graph.statistics ? formatNumber(graph.statistics.relationship_count) : '—',
      hint: graph.statistics ? `Avg degree ${graph.statistics.average_degree}` : 'Graph',
      icon: GitBranch,
      loading: graph.state === 'loading',
    },
    {
      label: 'RL Training Runs',
      value: rl.status ? formatNumber(rl.status.training_runs) : '—',
      hint: rl.status ? `${rl.status.episodes_completed} episodes (sim)` : 'RL Engine',
      icon: BrainCircuit,
      loading: rl.state === 'loading',
    },
    {
      label: 'Upload Activity',
      value: formatNumber(uploadHistory.length || (gcs?.recent_uploads.length ?? 0)),
      hint: uploadHistory.length > 0 ? 'Session upload logs' : 'Recent bucket objects',
      icon: UploadCloud,
      loading: gcsState === 'loading',
    },
  ];

  return (
    <>
      <DashboardHeader
        title="Overview"
        subtitle="Your unified AI-powered business data intelligence workspace."
        onRefresh={refreshAll}
        refreshing={gcsState === 'loading'}
        lastUpdated={gcs?.last_updated ?? null}
        dataState={gcsState}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
      />

      {gcsState === 'error' && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-negative/25 bg-negative-soft/60 px-4 py-3">
          <AlertTriangle size={15} className="shrink-0 text-negative" />
          <p className="min-w-0 flex-1 text-2xs leading-relaxed text-ink-soft">
            <span className="font-semibold">GCS connection error{errorCode ? ` (${errorCode})` : ''}.</span>{' '}
            {gcsError ?? 'Unable to reach the GCS inventory service.'}
          </p>
          <Button onClick={refreshAll} className="shrink-0">Retry connection</Button>
        </div>
      )}

      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface/70 px-4 py-3">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-2xs leading-relaxed text-ink-muted">
          <span className="font-semibold text-ink-soft">Data integrity.</span> Inventory metrics come from object
          metadata in <code className="rounded bg-line-soft px-1 py-0.5 text-ink-soft">gs://kalika_enterprises</code>.
          RL outputs remain strictly advisory.
          {gcs && (
            <>
              {' '}Authenticated via <span className="font-medium text-ink-soft">{gcs.status.auth_type}</span> ({gcs.status.runtime});
              last scan {formatTimestamp(gcs.last_updated)}.
            </>
          )}
        </p>
      </div>

      <ErrorBoundary fallbackTitle="KPI overview failed to render">
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {kpis.map((kpi, idx) => (
            <Card key={kpi.label} index={idx} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="caps-label truncate">{kpi.label}</span>
                <kpi.icon size={13} className="shrink-0 text-brand" />
              </div>
              {kpi.loading ? (
                <Skeleton className="mt-2.5 h-6 w-16" />
              ) : (
                <p className="mt-2 text-lg font-semibold tabular-nums tracking-[-0.03em] text-ink">
                  {kpi.value}
                </p>
              )}
              <p className="mt-1 truncate text-2xs text-ink-faint">{kpi.hint}</p>
            </Card>
          ))}
        </div>
      </ErrorBoundary>

      <ErrorBoundary fallbackTitle="Kalika business data counts failed to render">
        <Card className="mb-5">
          <CardHeader
            title="Kalika Enterprises Business Data Counts"
            subtitle="Actual record counts and totals from Sales, Marketing, Orders, Production, Procurement & Customer datasets in gs://kalika_enterprises"
            eyebrow="Actual Business Data"
            action={
              <Link to="/xai" className="text-2xs font-semibold text-brand hover:underline">
                Inspect formulas & traceability →
              </Link>
            }
          />
          {businessLoading ? (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          ) : businessKpis.length === 0 ? (
            <p className="mt-3 text-2xs text-ink-muted">
              Business dataset counts are unavailable until GCS inventory is connected.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {businessKpis.map((item) => (
                <div key={item.id} className="rounded-xl border border-line bg-canvas/60 p-3.5">
                  <p className="caps-label truncate">{item.category}</p>
                  <p className="mt-1.5 text-lg font-semibold tabular-nums tracking-[-0.03em] text-ink">
                    {formatNumber(item.record_count)}
                    <span className="ml-1 text-2xs font-normal text-ink-faint">records</span>
                  </p>
                  <p className="mt-1 truncate text-2xs font-medium text-brand" title={item.formatted_value}>
                    {item.formatted_value}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </ErrorBoundary>

      <ErrorBoundary fallbackTitle="Dashboard analytics widgets encountered an error">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-6 xl:grid-cols-12">
          <StorageOverviewWidget {...shared} index={0} />
          <FileDistributionWidget {...shared} index={1} />
          <ProcessingActivityWidget {...shared} index={2} />
          <DataGrowthWidget {...shared} index={3} />
          <TemporalGraphWidget {...shared} index={4} />
          <ReinforcementLearningWidget {...shared} index={5} />
          <Card index={6} className="md:col-span-2 lg:col-span-6 xl:col-span-12">
            <CardHeader
              title="Upload History Timeline"
              subtitle="Verified upload events and object ingestion dates"
              eyebrow="Ingestion"
              action={
                <StatusBadge tone={uploadChartPoints.length > 0 ? 'positive' : 'neutral'}>
                  {uploadHistory.length > 0 ? `${uploadHistory.length} upload jobs` : 'Bucket timeline'}
                </StatusBadge>
              }
            />
            <div className="mt-4">
              <ChartFrame
                state={gcsState === 'loading' ? 'loading' : 'ready'}
                option={uploadChartOption}
                ariaLabel="Upload history timeline"
                height="190px"
                pattern="bars"
                emptyMessage="Upload activity will appear here once uploads or bucket timestamps are available."
              />
            </div>
          </Card>
          <AIInsightsWidget {...shared} index={7} />
          <RecentActivityWidget {...shared} index={8} />
        </div>
      </ErrorBoundary>

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-2xs text-ink-faint">
        <span>Kalika AI · Data Intelligence Platform</span>
        <span>Phase 7 · GCS inventory + processing + graph + advisory RL + reports + RBAC</span>
      </footer>
    </>
  );
}
