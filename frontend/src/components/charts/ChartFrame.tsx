import { lazy, Suspense } from 'react';
import { DataBoundary } from '@/components/ui/DataBoundary';
import type { EmptyPattern } from '@/components/ui/EmptyState';
import { ChartSkeleton } from '@/components/ui/Skeleton';
import type { DataState } from '@/types';
import type { ChartOption } from './EChart';

// ECharts loads only when a real chart needs to render.
const EChart = lazy(() => import('./EChart').then((module) => ({ default: module.EChart })));

interface ChartFrameProps {
  option: ChartOption | null;
  state: DataState;
  height?: string;
  ariaLabel?: string;
  emptyMessage?: string | null;
  error?: string | null;
  onRetry?: () => void;
  compact?: boolean;
  pattern?: EmptyPattern;
  caption?: string;
  className?: string;
}

/** Data-bound chart surface with shared loading / empty / error behaviour. */
export function ChartFrame({
  option,
  state,
  height = '190px',
  ariaLabel,
  emptyMessage,
  error,
  onRetry,
  compact,
  pattern,
  caption,
  className,
}: ChartFrameProps) {
  return (
    <div className={className} style={{ height }}>
      <DataBoundary
        state={option && state === 'ready' ? 'ready' : state === 'ready' ? 'unavailable' : state}
        variant="chart"
        compact={compact}
        pattern={pattern}
        caption={caption}
        className="h-full"
        message={emptyMessage}
        error={error}
        onRetry={onRetry}
      >
        <Suspense fallback={<ChartSkeleton className="h-full" />}>
          {option && <EChart option={option} ariaLabel={ariaLabel} />}
        </Suspense>
      </DataBoundary>
    </div>
  );
}
