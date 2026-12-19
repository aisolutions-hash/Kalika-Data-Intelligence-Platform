import { HardDrive } from 'lucide-react';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { Card } from '@/components/ui/Card';
import { DataBoundary } from '@/components/ui/DataBoundary';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { StatusBadge } from '@/components/ui/Badge';
import { Stat } from '@/components/ui/Stat';
import { areaOption } from '@/lib/chart-options';
import type { CategoryStatsItem } from '@/types';
import { formatBytes, formatNumber } from '@/lib/utils';
import { WidgetHeader } from './WidgetMenu';
import type { WidgetProps } from './types';

const EMPTY_MESSAGE =
  'Storage totals appear after the GCS inventory is connected. No estimated values are displayed.';

export function StorageOverviewWidget({
  gcs,
  gcsState = 'unavailable',
  gcsError,
  onGcsRetry,
  index,
}: WidgetProps) {
  const stats = gcs?.file_stats;
  const storage = gcs?.storage;
  const topCategory = gcs?.categories.reduce<CategoryStatsItem | undefined>(
    (largest, item) => (!largest || item.storage_bytes > largest.storage_bytes ? item : largest),
    undefined,
  );
  const topFormat = gcs?.formats[0];
  const standardClass = storage?.by_storage_class.find((item) => item.storage_class === 'STANDARD');
  const standardShare = storage?.total_files
    ? ((standardClass?.file_count ?? 0) / storage.total_files) * 100
    : 0;
  const option =
    gcs && gcs.cumulative_files.length > 0
      ? areaOption([{ name: 'Files', points: gcs.cumulative_files }])
      : null;

  return (
    <Card index={index} className="md:col-span-2 lg:col-span-4 xl:col-span-8">
      <WidgetHeader
        widgetName="Data Storage Overview"
        description="Live inventory metrics derived from the kalika_enterprises GCS bucket."
        eyebrow="GCS · kalika_enterprises"
        subtitle="Inventory, distribution and file-count trends"
        action={
          <StatusBadge
            tone={gcsState === 'ready' ? 'positive' : gcsState === 'error' ? 'negative' : 'neutral'}
          >
            {gcsState === 'ready'
              ? 'Connected · read-only'
              : gcsState === 'error'
                ? 'Connection error'
                : gcsState === 'loading'
                  ? 'Connecting'
                  : 'Not connected'}
          </StatusBadge>
        }
        onRefresh={onGcsRetry}
      />

      <div className="mt-6 flex flex-1 flex-col">
        <DataBoundary
          state={gcsState}
          variant="stat"
          pattern="bars"
          caption="GCS · not connected"
          message={EMPTY_MESSAGE}
          error={gcsError}
          onRetry={onGcsRetry}
        >
          {stats && storage && gcs && (
            <div className="flex flex-1 flex-col">
              <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                <div className="flex flex-col justify-between gap-5">
                  <Stat
                    label="Total files"
                    value={stats.total_files}
                    size="lg"
                    hint={`${formatBytes(stats.total_size_bytes)} total storage`}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <Stat label="File formats" value={stats.distinct_extensions} />
                    <Stat label="Folders / prefixes" value={stats.distinct_prefixes} />
                  </div>
                </div>

                <div className="rounded-xl border border-line bg-canvas/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-2xs font-medium text-ink-muted">
                      <HardDrive size={12} /> {topCategory ? `${topCategory.category} share` : 'Storage share'}
                    </span>
                    <span className="text-xs font-semibold text-ink">
                      {formatNumber(topCategory?.storage_percentage ?? 0, 1)}%
                    </span>
                  </div>
                  <ProgressBar value={topCategory?.storage_percentage ?? 0} className="mt-3" />
                  <div className="mt-2 flex justify-between text-2xs text-ink-faint">
                    <span>{formatBytes(topCategory?.storage_bytes ?? 0)} in {topCategory?.category ?? '—'}</span>
                    <span>{formatNumber(topCategory?.file_count ?? 0)} files</span>
                  </div>

                  <div className="my-4 h-px bg-line" />

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xs font-medium text-ink-muted">Standard storage class</span>
                    <span className="text-xs font-semibold text-ink">{formatNumber(standardShare, 1)}%</span>
                  </div>
                  <ProgressBar value={standardShare} tone="positive" className="mt-3" delay={0.15} />
                  <div className="mt-2 flex justify-between text-2xs text-ink-faint">
                    <span>{formatNumber(standardClass?.file_count ?? 0)} standard objects</span>
                    <span>{formatNumber(stats.total_files)} files indexed</span>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-2xs text-ink-faint">
                <span>
                  {gcs.bucket.location} · {gcs.bucket.location_type} · {gcs.bucket.storage_class} ·{' '}
                  {formatNumber(stats.total_objects)} objects ({formatNumber(stats.folder_markers)} folder markers)
                </span>
                <span>
                  {topFormat ? `Top format ${topFormat.label} · ${formatNumber(topFormat.file_count)} files` : ''}
                </span>
              </div>

              <div className="mt-5 flex items-center justify-between">
                <p className="caps-label">Cumulative file growth</p>
                <span className="text-2xs text-ink-faint">By upload date</span>
              </div>
              <ChartFrame
                state={gcsState}
                option={option}
                ariaLabel="Cumulative file growth by upload date"
                height="140px"
                pattern="bars"
                caption="GCS · not connected"
                emptyMessage="Upload history appears once GCS object metadata has been indexed."
                error={gcsError}
                onRetry={onGcsRetry}
                className="mt-2"
              />
            </div>
          )}
        </DataBoundary>
      </div>
    </Card>
  );
}
