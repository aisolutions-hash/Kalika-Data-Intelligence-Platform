import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'brand' | 'positive' | 'caution' | 'negative';

const tones: Record<Tone, string> = {
  neutral: 'bg-line-soft text-ink-muted',
  brand: 'bg-brand-sky text-brand',
  positive: 'bg-positive-soft text-positive',
  caution: 'bg-caution-soft text-caution',
  negative: 'bg-negative-soft text-negative',
};

interface StatusBadgeProps {
  children: ReactNode;
  tone?: Tone;
  pulse?: boolean;
  className?: string;
}

export function StatusBadge({ children, tone = 'neutral', pulse, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-2xs font-semibold',
        tones[tone],
        className,
      )}
    >
      {pulse && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full rounded-full bg-current animate-soft-pulse" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}
