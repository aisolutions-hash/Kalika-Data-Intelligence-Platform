import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface TooltipProps {
  label: string;
  children: ReactNode;
  side?: 'top' | 'bottom';
  className?: string;
}

/** Lightweight CSS tooltip; keyboard users get the same text via aria-label. */
export function Tooltip({ label, children, side = 'top', className }: TooltipProps) {
  return (
    <span className={cn('group/tt relative inline-flex', className)}>
      <span aria-label={label} className="inline-flex">
        {children}
      </span>
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute left-1/2 z-[60] hidden w-max max-w-[min(180px,calc(100vw-32px))] -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-center text-2xs font-medium leading-snug text-white shadow-popover group-hover/tt:block group-focus-within/tt:block',
          side === 'top' ? 'bottom-[calc(100%+8px)]' : 'top-[calc(100%+8px)]',
        )}
      >
        {label}
      </span>
    </span>
  );
}
