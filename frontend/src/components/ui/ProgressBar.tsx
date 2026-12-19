import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface ProgressBarProps {
  /** 0–100. Only real measured values should be passed. */
  value: number;
  tone?: 'brand' | 'positive' | 'caution' | 'negative' | 'blue' | 'violet';
  className?: string;
  delay?: number;
}

const tones = {
  brand: 'bg-brand',
  positive: 'bg-positive',
  caution: 'bg-caution',
  negative: 'bg-negative',
  blue: 'bg-chart-blue',
  violet: 'bg-chart-violet',
};

export function ProgressBar({ value, tone = 'brand', className, delay = 0 }: ProgressBarProps) {
  const reduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, value));

  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-line-soft', className)}>
      <motion.div
        className={cn('h-full rounded-full', tones[tone])}
        initial={reduced ? false : { width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: reduced ? 0 : 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}
