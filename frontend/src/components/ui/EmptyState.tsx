import { motion, useReducedMotion } from 'framer-motion';
import { CloudOff, RefreshCw, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type EmptyPattern = 'bars' | 'ring' | 'dots' | 'lines' | 'nodes';

interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: LucideIcon;
  compact?: boolean;
  action?: ReactNode;
  className?: string;
  /** Decorative, non-data skeleton shapes that echo the card's chart type. */
  pattern?: EmptyPattern;
  /** Small corner label identifying which service is awaited. */
  caption?: string;
}

function Pattern({ kind }: { kind: EmptyPattern }) {
  if (kind === 'bars') {
    return (
      <div className="absolute inset-0 flex items-end gap-[3%] px-[8%] pb-[12%] opacity-70">
        {[38, 62, 46, 78, 55, 88, 66, 44, 72, 52].map((height, index) => (
          <div key={index} className="flex-1 rounded-t-md bg-line" style={{ height: `${height}%` }} />
        ))}
      </div>
    );
  }
  if (kind === 'ring') {
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="h-[62%] max-h-[150px] w-auto aspect-square rounded-full border-[14px] border-line/80" />
      </div>
    );
  }
  if (kind === 'dots') {
    return (
      <div className="absolute inset-0 flex items-center justify-center gap-[5px] opacity-70">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((column) => (
          <div key={column} className="flex flex-col gap-[5px]">
            {[0, 1, 2, 3].map((row) => (
              <span
                key={row}
                className="h-[5px] w-[5px] rounded-full bg-line"
                style={{ opacity: (row + column) % 3 === 0 ? 1 : 0.55 }}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }
  if (kind === 'nodes') {
    return (
      <div className="absolute inset-0 flex items-center justify-center gap-8 opacity-70">
        {[0, 1, 2, 3, 4].map((node) => (
          <span
            key={node}
            className="absolute rounded-full border-2 border-line bg-surface"
            style={{
              width: node % 2 ? 12 : 18,
              height: node % 2 ? 12 : 18,
              transform: `translate(${(node - 2) * 34}px, ${node % 2 ? 26 : -26}px)`,
            }}
          />
        ))}
        <div className="h-px w-32 rotate-[14deg] bg-line" />
      </div>
    );
  }
  return (
    <div className="absolute inset-0 flex flex-col justify-evenly px-[8%] py-[10%]">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center gap-3">
          <div className="h-6 w-6 shrink-0 rounded-md bg-line-soft" />
          <div className="h-1.5 rounded-full bg-line" style={{ width: `${45 + ((row * 13) % 40)}%` }} />
        </div>
      ))}
    </div>
  );
}

/** Honest empty state: no sample numbers, no invented insights. */
export function EmptyState({
  title = 'Awaiting data',
  description = 'Connect the Kalika data pipeline to populate this view. No sample values are shown.',
  icon: Icon = CloudOff,
  compact = false,
  action,
  className,
  pattern = 'bars',
  caption = 'No sample data',
}: EmptyStateProps) {
  const reduced = useReducedMotion();
  return (
    <div
      className={cn(
        'relative flex flex-1 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-line-soft/40 text-center',
        compact ? 'min-h-[120px] px-4 py-5' : 'min-h-[190px] px-6 py-8',
        className,
      )}
    >
      {/* Structure only — never a data series or a placeholder business value. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 flex flex-col justify-evenly px-5">
          {[0, 1, 2, 3].map((line) => (
            <div key={line} className="h-px w-full bg-line/70" />
          ))}
        </div>
        <Pattern kind={pattern} />
      </div>

      <motion.div
        initial={reduced ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          'relative flex max-w-[290px] flex-col items-center rounded-xl border border-line bg-surface/95 px-4 py-4 shadow-card backdrop-blur-[1px]',
          compact && 'px-3 py-3',
        )}
      >
        <span className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-canvas text-ink-faint">
          <Icon size={15} strokeWidth={1.8} />
        </span>
        <p className={cn('font-semibold text-ink-soft', compact ? 'text-2xs' : 'text-xs')}>{title}</p>
        <p className="mt-1.5 text-2xs leading-relaxed text-ink-faint">{description}</p>
        {action && <div className="mt-3">{action}</div>}
      </motion.div>

      {!compact && (
        <span className="absolute bottom-2.5 right-3 text-[9px] font-medium uppercase tracking-[0.09em] text-ink-faint/60">
          {caption}
        </span>
      )}
    </div>
  );
}

/** Small inline retry affordance for error states. */
export function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-3 py-1.5 text-2xs font-medium text-ink-soft transition-colors hover:border-brand/30 hover:text-brand"
    >
      <RefreshCw size={12} /> Retry
    </button>
  );
}
