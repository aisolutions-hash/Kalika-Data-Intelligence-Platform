import { ChartFrame } from '@/components/charts/ChartFrame';
import { Card } from '@/components/ui/Card';
import { DataBoundary } from '@/components/ui/DataBoundary';
import { StatusBadge } from '@/components/ui/Badge';
import { Divider, Stat } from '@/components/ui/Stat';
import { areaOption, CHART_COLORS } from '@/lib/chart-options';
import { WidgetHeader } from './WidgetMenu';
import type { WidgetProps } from './types';

const EMPTY_MESSAGE =
  'Upload history requires dated GCS object metadata. No modelled values are shown.';

export function DataGrowthWidget({
  gcs,
  gcsState = 'unavailable',
  gcsError,
  onGcsRetry,
  index,
}: WidgetProps) {
  const series = gcs
    ? [
        { name: 'Daily uploads', points: gcs.daily_uploads, color: CHART_COLORS[0] },
        { name: 'Cumulative files', points: gcs.cumulative_files, color: CHART_COLORS[2] },
      ].filter((item) => item.points.length > 0)
    : [];
  const option = series.length > 0 ? areaOption(series, { showLegend: true }) : null;
  const latest = (points?: { value: number }[]) =>
    points && points.length > 0 ? points[points.length - 1].value : 0;

  return (
    <Card index={index} className="md:col-span-2 lg:col-span-4 xl:col-span-8">
      <WidgetHeader
        widgetName="Data Growth"
        description="Real upload history and cumulative file growth derived from GCS object timestamps."
        eyebrow="Trends"
        subtitle="Daily upload activity and cumulative file growth"
        action={<StatusBadge tone="brand">Date derived</StatusBadge>}
        onRefresh={onGcsRetry}
      />

      <div className="mt-5 flex flex-1 flex-col">
        <DataBoundary
          state={gcsState}
          variant="chart"
          pattern="bars"
          caption="GCS · not connected"
          message={EMPTY_MESSAGE}
          error={gcsError}
          onRetry={onGcsRetry}
          className="min-h-[200px]"
        >
          {gcs && (
            <>
              <ChartFrame
                state={gcsState}
                option={option}
                ariaLabel="Daily uploads and cumulative file growth"
                height="220px"
                pattern="bars"
                emptyMessage={EMPTY_MESSAGE}
              />
              <Divider className="my-5" />
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <Stat label="Latest daily uploads" value={latest(gcs.daily_uploads)} />
                <Stat label="Cumulative files" value={latest(gcs.cumulative_files)} />
                <Stat label="File formats" value={gcs.file_stats.distinct_extensions} />
              </div>
            </>
          )}
        </DataBoundary>
      </div>
    </Card>
  );
}
