import { ChartFrame } from '@/components/charts/ChartFrame';
import { Card } from '@/components/ui/Card';
import { DataBoundary } from '@/components/ui/DataBoundary';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { StatusBadge } from '@/components/ui/Badge';
import { Stat, StatGrid } from '@/components/ui/Stat';
import { barOption } from '@/lib/chart-options';
import { formatNumber } from '@/lib/utils';
import { WidgetHeader } from './WidgetMenu';
import type { WidgetProps } from './types';

const EMPTY_MESSAGE =
  'Run a processing batch to see real extraction results here. No sample values are shown.';

export function ProcessingActivityWidget({
  processing,
  processingState = 'unavailable',
  processingError,
  onProcessingRetry,
  index,
}: WidgetProps) {
  const activity = processing?.activity_timeline ?? [];
  const option =
    activity.length > 0
      ? barOption(
          activity.map((point) => point.date.slice(5)),
          activity.map((point) => point.value),
        )
      : null;

  return (
    <Card index={index} className="md:col-span-1 lg:col-span-2 xl:col-span-4">
      <WidgetHeader
        widgetName="Data Processing Activity"
        description="Outcomes of bounded extraction runs over real GCS objects."
        eyebrow="Pipeline"
        subtitle="Successfully processed, failed and pending files"
        action={
          <StatusBadge tone={processingState === 'ready' ? 'positive' : 'neutral'}>
            {processingState === 'ready' ? 'Reporting' : 'Idle'}
          </StatusBadge>
        }
        onRefresh={onProcessingRetry}
      />

      <div className="mt-6 flex flex-1 flex-col">
        <DataBoundary
          state={processingState}
          variant="list"
          pattern="dots"
          message={EMPTY_MESSAGE}
          error={processingError}
          onRetry={onProcessingRetry}
        >
          {processing && (
            <>
              <StatGrid className="grid-cols-2 gap-y-5 sm:grid-cols-2">
                <Stat label="Successfully processed" value={processing.total_files_processed} />
                <Stat label="Processing failed" value={processing.failed_files} />
                <Stat label="Pending processing" value={processing.pending_files} />
                <Stat label="Records extracted" value={processing.total_records_extracted} />
              </StatGrid>

              <div className="mt-6 rounded-xl border border-line bg-canvas/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-2xs font-medium text-ink-muted">Success rate</span>
                  <span className="text-xs font-semibold text-ink">
                    {formatNumber(processing.processing_success_rate, 1)}%
                  </span>
                </div>
                <ProgressBar value={processing.processing_success_rate} tone="positive" className="mt-2.5" />
              </div>

              <div className="mt-6 flex items-center justify-between">
                <p className="caps-label">Daily processing activity</p>
                <span className="text-2xs text-ink-faint">By completion date</span>
              </div>
              <ChartFrame
                state={option ? 'ready' : 'unavailable'}
                option={option}
                ariaLabel="Daily processing activity"
                height="130px"
                compact
                pattern="bars"
                emptyMessage="Process a batch to see the activity timeline."
                className="mt-1"
              />
            </>
          )}
        </DataBoundary>
      </div>
    </Card>
  );
}
