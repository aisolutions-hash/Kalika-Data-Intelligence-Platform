import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { AnimatedNumber } from './AnimatedNumber';

interface StatProps {
  label: string;
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  format?: (value: number) => string;
  hint?: string;
  icon?: ReactNode;
  size?: 'sm' | 'lg';
}

/** KPI display with a count-up animation driven exclusively by real values. */
export function Stat({ label, value, decimals, prefix, suffix, format, hint, icon, size = 'sm' }: StatProps) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5">
        {icon}
        <p className="truncate text-2xs font-medium text-ink-muted">{label}</p>
      </div>
      <AnimatedNumber
        value={value}
        decimals={decimals}
        prefix={prefix}
        suffix={suffix}
        format={format}
        className={cn(
          'mt-1.5 block font-semibold tracking-[-0.04em] text-ink',
          size === 'lg' ? 'text-[2.35rem] leading-none sm:text-[2.9rem]' : 'text-xl',
        )}
      />
      {hint && <p className="mt-1.5 text-2xs text-ink-faint">{hint}</p>}
    </div>
  );
}

export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-4', className)}>{children}</div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-line-soft', className)} />;
}
