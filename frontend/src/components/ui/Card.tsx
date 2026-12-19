import { motion, useReducedMotion } from 'framer-motion';
import { MoreHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface CardProps {
  children: ReactNode;
  className?: string;
  /** Delay in seconds for the staggered dashboard entrance. */
  index?: number;
  as?: 'section' | 'article' | 'div';
}

/** Elevated white surface with subtle hover elevation and staggered entrance. */
export function Card({ children, className, index = 0, as = 'section' }: CardProps) {
  const reduced = useReducedMotion();
  const MotionTag = motion[as];

  return (
    <MotionTag
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: reduced ? 0 : index * 0.06, ease: [0.22, 1, 0.36, 1] }}
      whileHover={reduced ? undefined : { y: -3 }}
      className={cn(
        'card-surface relative flex min-w-0 flex-col overflow-hidden p-5 transition-shadow duration-300 hover:shadow-card-hover sm:p-6',
        className,
      )}
    >
      {children}
    </MotionTag>
  );
}

interface CardHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  action?: ReactNode;
  onMenuClick?: () => void;
  className?: string;
}

export function CardHeader({
  title,
  subtitle,
  eyebrow,
  action,
  onMenuClick,
  className,
}: CardHeaderProps) {
  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="caps-label mb-1.5">{eyebrow}</p>}
        <h2 className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
        {subtitle && <p className="mt-1 text-xs leading-relaxed text-ink-muted">{subtitle}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {/* At the 6-column laptop grid, badges would squeeze card titles. */}
        {action && <span className="inline-flex shrink-0 lg:hidden xl:inline-flex">{action}</span>}
        {onMenuClick && (
          <button
            type="button"
            aria-label={`Options for ${title}`}
            onClick={onMenuClick}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-ink-faint transition-colors hover:border-brand/30 hover:bg-brand-sky hover:text-brand"
          >
            <MoreHorizontal size={15} strokeWidth={2} />
          </button>
        )}
      </div>
    </div>
  );
}
