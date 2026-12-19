import { cn } from '@/lib/utils';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton', className)} />;
}

/** Chart-shaped loading placeholder — conveys structure, not data. */
export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('relative w-full overflow-hidden', className)}>
      <div className="absolute inset-0 flex flex-col justify-between">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="h-px w-full bg-line-soft" />
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex h-full items-end gap-[3%] px-1">
        {[32, 58, 44, 72, 50, 84, 62, 40, 68, 54].map((height, index) => (
          <div
            key={index}
            className="skeleton flex-1 rounded-t-sm"
            style={{ height: `${height}%`, opacity: 0.75 }}
          />
        ))}
      </div>
    </div>
  );
}

export function StatSkeleton() {
  return (
    <div className="space-y-2.5">
      <Skeleton className="h-2.5 w-24" />
      <Skeleton className="h-8 w-32" />
    </div>
  );
}
