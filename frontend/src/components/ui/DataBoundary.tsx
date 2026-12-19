import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DataState } from '@/types';
import { ChartSkeleton, Skeleton } from './Skeleton';
import { EmptyState, RetryButton, type EmptyPattern } from './EmptyState';

interface DataBoundaryProps {
  state: DataState;
  /** Rendered only when `state === 'ready'` with real data. */
  children: ReactNode;
  onRetry?: () => void;
  error?: string | null;
  message?: string | null;
  variant?: 'stat' | 'chart' | 'list';
  pattern?: EmptyPattern;
  caption?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Single source of truth for loading / empty / error rendering across widgets.
 * Prevents every card from re-implementing states and guarantees no placeholder
 * business values ever reach the screen.
 */
export function DataBoundary({
  state,
  children,
  onRetry,
  error,
  message,
  variant = 'chart',
  pattern = 'bars',
  caption,
  compact = false,
  className,
}: DataBoundaryProps) {
  if (state === 'ready') return <>{children}</>;

  if (state === 'loading') {
    if (variant === 'stat') {
      return (
        <div className={className} aria-busy="true">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="mt-3 h-9 w-28" />
          <Skeleton className="mt-4 h-1.5 w-full" />
        </div>
      );
    }
    if (variant === 'list') {
      return (
        <div className={className} aria-busy="true">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center gap-3 py-3">
              <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-2.5 w-2/5" />
                <Skeleton className="h-2 w-3/5" />
              </div>
            </div>
          ))}
        </div>
      );
    }
    return <ChartSkeleton className={className ?? 'h-[170px]'} />;
  }

  const isError = state === 'error';
  return (
    <EmptyState
      compact={compact}
      pattern={pattern}
      caption={caption}
      className={className}
      icon={isError ? AlertCircle : undefined}
      title={isError ? 'Data service unavailable' : 'Awaiting data'}
      description={
        isError
          ? (error ?? message ?? 'The backend could not be reached. Please try again.')
          : (message ??
            'Connect the Kalika data pipeline to populate this view. No sample values are shown.')
      }
      action={isError && onRetry ? <RetryButton onClick={onRetry} /> : undefined}
    />
  );
}
