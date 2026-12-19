import { motion, useReducedMotion } from 'framer-motion';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  children?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary:
    'bg-ink text-white hover:bg-ink-soft shadow-[0_2px_8px_-4px_rgba(17,26,46,0.7)] px-3.5 py-2.5',
  secondary:
    'border border-line bg-surface text-ink-soft hover:border-brand/30 hover:text-brand hover:shadow-card px-3 py-2',
  ghost: 'text-ink-muted hover:bg-line-soft hover:text-ink px-3 py-2',
  icon: 'h-9 w-9 justify-center text-ink-muted hover:bg-line-soft hover:text-ink',
};

export function Button({
  variant = 'secondary',
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const reduced = useReducedMotion();
  return (
    <motion.button
      type="button"
      whileTap={reduced || disabled ? undefined : { scale: 0.97 }}
      disabled={disabled}
      className={cn(
        'inline-flex items-center gap-2 rounded-control text-xs font-medium transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className,
      )}
      {...(props as React.ComponentProps<typeof motion.button>)}
    >
      {children}
    </motion.button>
  );
}
