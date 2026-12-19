import { cn } from '@/lib/utils';

/** Original Kalika mark: interlocking data nodes forming a stylised K. */
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-ink shadow-[0_4px_12px_-6px_rgba(17,26,46,0.8)]">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M4 3.5v13" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M15.5 3.5 8 10l7.5 6.5" stroke="#8FA6FF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="15.5" cy="3.5" r="2" fill="#FFFFFF" />
          <circle cx="15.5" cy="16.5" r="2" fill="#FFFFFF" />
        </svg>
      </span>
      {!compact && (
        <span className="flex items-baseline gap-1.5">
          <span className="text-[1.15rem] font-bold tracking-[-0.045em] text-ink">kalika</span>
          <span className="rounded-[4px] bg-brand-sky px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-brand">
            AI
          </span>
          <span className="hidden text-[9px] font-medium uppercase tracking-[0.09em] text-ink-faint xl:inline">
            Data Intelligence
          </span>
        </span>
      )}
    </div>
  );
}

export function BrandLink({ className }: { className?: string }) {
  return (
    <a href="/" aria-label="Kalika AI home" className={cn('shrink-0', className)}>
      <Brand />
    </a>
  );
}
