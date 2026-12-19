import { Activity, Database, Layers3, Play, RefreshCw } from 'lucide-react';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Stat } from '@/components/ui/Stat';
import { Skeleton } from '@/components/ui/Skeleton';
import { areaOption, donutOption } from '@/lib/chart-options';
import { formatBytes, formatNumber } from '@/lib/utils';
import type { DataState, ProcessingAnalytics } from '@/types';

interface Props {
  analytics: ProcessingAnalytics | null;
  state: DataState;
  error: string | null;
  busy: boolean;
  canStart?: boolean;
  onStart: () => void;
  onRefresh: () => void;
}

const QUALITY_LABELS: Record<string, string> = {
  files_with_numerical_fields_pct: 'Files with numerical fields',
  files_with_categorical_fields_pct: 'Files with categorical fields',
  files_with_warnings_pct: 'Files with extraction warnings',
  empty_extraction_pct: 'Empty extraction results',
};

/** Real processing metrics — no fabricated KPIs. */
export function ProcessingAnalyticsCards({ analytics, state, error, busy, canStart = true, onStart, onRefresh }: Props) {
  const kpis = analytics
    ? [
        { label: 'Files discovered', value: analytics.total_files_discovered },
        { label: 'Files processed', value: analytics.total_files_processed },
        { label: 'Records extracted', value: analytics.total_records_extracted },
        { label: 'Failed files', value: analytics.failed_files },
        { label: 'Pending files', value: analytics.pending_files },
        { label: 'Uploaded files', value: analytics.uploaded_files },
      ]
    : [];

  const donut = analytics && analytics.format_distribution.length > 0
    ? donutOption(
        analytics.format_distribution.map((item) => ({ name: item.label, value: item.file_count })),
        { centerLabel: formatNumber(analytics.total_files_processed) },
      )
    : null;
  const timeline = analytics && analytics.activity_timeline.length > 0
    ? areaOption([{ name: 'Processed files', points: analytics.activity_timeline }])
    : null;

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
      <Card index={0} className="xl:col-span-8">
        <CardHeader
          title="Processing analytics"
          subtitle="Metrics derived from actual extraction runs in this workspace."
          eyebrow="Pipeline"
          action={
            <div className="flex items-center gap-2">
              <StatusBadge tone="brand">{analytics?.persistence === 'postgresql' ? 'PostgreSQL' : 'Runtime store'}</StatusBadge>
              <Button variant="icon" aria-label="Refresh analytics" onClick={onRefresh} disabled={busy || state === 'loading'}>
                <RefreshCw size={14} />
              </Button>
              <Button onClick={onStart} disabled={busy || !canStart} title={canStart ? 'Process batch' : 'Admin permission required'} className="whitespace-nowrap">
                <Play size={12} /> Process batch
              </Button>
            </div>
          }
        />
        {state === 'loading' && !analytics ? (
          <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-12" />)}
          </div>
        ) : state === 'error' ? (
          <p className="mt-6 rounded-lg border border-negative/25 bg-negative-soft/60 px-3 py-3 text-2xs text-ink-soft">
            {error ?? 'Processing analytics are unavailable.'}
          </p>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
            {kpis.map((kpi) => <Stat key={kpi.label} label={kpi.label} value={kpi.value} />)}
          </div>
        )}
        {analytics && (
          <div className="mt-6 grid gap-5 border-t border-line-soft pt-5 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-2xs font-medium text-ink-muted">
                  <Activity size={12} /> Processing success rate
                </span>
                <span className="text-xs font-semibold text-ink">{formatNumber(analytics.processing_success_rate, 1)}%</span>
              </div>
              <ProgressBar value={analytics.processing_success_rate} tone="positive" className="mt-2.5" />
            </div>
            <div className="rounded-xl border border-line bg-canvas/60 px-3.5 py-3">
              <span className="flex items-center gap-1.5 text-2xs font-medium text-ink-muted">
                <Database size={12} /> Total uploaded storage
              </span>
              <p className="mt-1.5 text-lg font-semibold tracking-tight text-ink">
                {formatBytes(analytics.total_uploaded_storage_bytes)}
              </p>
            </div>
          </div>
        )}
      </Card>

      <Card index={1} className="xl:col-span-4">
        <CardHeader
          title="Data quality indicators"
          subtitle="Derived from real extraction metadata."
          eyebrow="Quality"
          action={<Layers3 size={15} className="mt-1 text-brand" />}
        />
        <div className="mt-5 space-y-4">
          {analytics && Object.entries(analytics.data_quality).filter(([key]) => key in QUALITY_LABELS).length > 0 ? (
            Object.entries(analytics.data_quality)
              .filter(([key]) => key in QUALITY_LABELS)
              .map(([key, value]) => (
                <div key={key}>
                  <div className="flex items-center justify-between text-2xs text-ink-muted">
                    <span>{QUALITY_LABELS[key]}</span>
                    <span className="font-semibold tabular-nums text-ink">{formatNumber(value, 1)}%</span>
                  </div>
                  <ProgressBar value={value} className="mt-2" tone={key === 'files_with_warnings_pct' || key === 'empty_extraction_pct' ? 'caution' : 'brand'} />
                </div>
              ))
          ) : (
            <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-2xs text-ink-faint">
              Quality indicators appear after the first successful extraction run.
            </p>
          )}
          {analytics && (
            <p className="text-2xs text-ink-faint">
              Average records per file: {formatNumber(analytics.data_quality.average_records_per_file ?? 0, 2)}
            </p>
          )}
        </div>
      </Card>

      <Card index={2} className="md:col-span-1 xl:col-span-6">
        <CardHeader title="Format-wise processing" subtitle="Successfully processed files by format" eyebrow="Distribution" />
        <ChartFrame
          state={donut ? 'ready' : 'unavailable'}
          option={donut}
          ariaLabel="Format-wise processing distribution"
          height="220px"
          pattern="ring"
          emptyMessage="Process a batch of files to see format distribution."
        />
      </Card>

      <Card index={3} className="md:col-span-1 xl:col-span-6">
        <CardHeader title="Processing activity" subtitle="Completed extraction runs by date" eyebrow="Timeline" />
        <ChartFrame
          state={timeline ? 'ready' : 'unavailable'}
          option={timeline}
          ariaLabel="Processing activity timeline"
          height="220px"
          pattern="bars"
          emptyMessage="Processing activity appears after the first extraction run."
        />
      </Card>
    </div>
  );
}
