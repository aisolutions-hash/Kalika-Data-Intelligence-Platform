import { ChartFrame } from '@/components/charts/ChartFrame';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { CHART_COLORS, donutOption } from '@/lib/chart-options';
import { formatNumber } from '@/lib/utils';
import { WidgetHeader } from './WidgetMenu';
import type { WidgetProps } from './types';

export const FILE_CATEGORIES = [
  'CSV', 'XLSX', 'PDF', 'DOC / DOCX', 'JSON',
  'Images', 'Videos', 'Audio', 'ZIP', 'Other formats',
];

const EMPTY_MESSAGE = 'File counts and storage share appear once the GCS inventory has been indexed.';

export function FileDistributionWidget({
  gcs,
  gcsState = 'unavailable',
  gcsError,
  onGcsRetry,
  index,
}: WidgetProps) {
  const formats = gcs?.formats ?? [];
  const total = gcs?.file_stats.total_files ?? formats.reduce((sum, item) => sum + item.file_count, 0);
  const option =
    formats.length > 0
      ? donutOption(
          formats.map((item) => ({ name: item.label, value: item.file_count })),
          { centerLabel: formatNumber(total) },
        )
      : null;

  const rows =
    gcsState === 'ready'
      ? formats.map((item) => ({
          name: item.label,
          count: formatNumber(item.file_count),
          percent: `${formatNumber(item.storage_percentage, 1)}%`,
        }))
      : FILE_CATEGORIES.map((name) => ({ name, count: '—', percent: '—' }));

  return (
    <Card index={index} className="md:col-span-1 lg:col-span-2 xl:col-span-4">
      <WidgetHeader
        widgetName="File Distribution"
        description="Format-level counts and storage share from the indexed bucket inventory."
        eyebrow="Formats"
        subtitle="By file count and storage share"
        action={
          <StatusBadge tone={gcsState === 'ready' ? 'brand' : 'neutral'}>
            {gcsState === 'ready' ? `${formats.length} formats` : 'Not indexed'}
          </StatusBadge>
        }
        onRefresh={onGcsRetry}
      />

      <div className="mt-4 flex flex-1 flex-col">
        <ChartFrame
          state={gcsState}
          option={option}
          ariaLabel="File distribution by format"
          height="180px"
          compact
          pattern="ring"
          emptyMessage={EMPTY_MESSAGE}
          error={gcsError}
          onRetry={onGcsRetry}
        />

        <p className="caps-label mb-2 mt-4">Formats</p>
        <div className="scrollbar-none max-h-[190px] flex-1 space-y-1 overflow-y-auto pr-1">
          {rows.map((row, rowIndex) => (
            <div
              key={row.name}
              className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-2xs transition-colors hover:bg-line-soft"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: CHART_COLORS[rowIndex % CHART_COLORS.length] }}
              />
              <span className="min-w-0 flex-1 truncate font-medium text-ink-soft">{row.name}</span>
              <span className="tabular-nums text-ink-faint">{row.percent}</span>
              <span className="w-12 text-right font-semibold tabular-nums text-ink">{row.count}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-2xs leading-relaxed text-ink-faint">
          {gcsState === 'ready'
            ? 'Donut shows file counts; percentages show storage share.'
            : 'Format counts and percentages are shown only for indexed files.'}
        </p>
      </div>
    </Card>
  );
}
