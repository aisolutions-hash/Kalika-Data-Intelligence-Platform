import { motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, Sparkles } from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatTimestamp } from '@/lib/utils';
import type { WidgetProps } from './types';

/**
 * Highlight card. Only ever renders insight records returned by the analytics API;
 * the empty state explicitly states that no insights are generated yet.
 */
export function AIInsightsWidget({ state, data, error, onRetry, index }: WidgetProps) {
  const reduced = useReducedMotion();
  const insights = data?.insights ?? [];
  const ready = state === 'ready' && insights.length > 0;

  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: reduced ? 0 : index * 0.06, ease: [0.22, 1, 0.36, 1] }}
      whileHover={reduced ? undefined : { y: -3 }}
      className="relative flex min-w-0 flex-col overflow-hidden rounded-card bg-gradient-to-br from-[#182448] via-[#33419C] to-[#6C5BD0] p-5 text-white shadow-card transition-shadow duration-300 hover:shadow-card-hover sm:p-6 md:col-span-2 lg:col-span-2 xl:col-span-3"
    >
      {/* Soft decorative geometry — no data meaning */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -right-16 -top-20 h-56 w-56 rounded-full border border-white/10" />
        <div className="absolute -right-6 -top-10 h-40 w-40 rounded-full border border-white/10" />
        <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-white/[0.04]" />
      </div>

      <div className="relative flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-2xs font-semibold backdrop-blur-sm">
          <Sparkles size={11} /> AI Insights
        </span>
        <span className="text-2xs text-white/60">Data-derived</span>
      </div>

      <div className="relative mt-6 flex flex-1 flex-col">
        {state === 'loading' && (
          <div aria-busy="true" className="space-y-3">
            <Skeleton className="h-3 w-24 bg-white/20" />
            <Skeleton className="h-7 w-40 bg-white/20" />
            <Skeleton className="h-3 w-full bg-white/10" />
            <Skeleton className="h-3 w-4/5 bg-white/10" />
          </div>
        )}

        {ready && (
          <div className="scrollbar-none max-h-[300px] space-y-3 overflow-y-auto pr-1">
            {insights.map((insight) => (
              <div key={insight.id} className="rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm">
                <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-white/70">
                  {insight.category}
                </p>
                <p className="mt-1.5 text-sm font-semibold leading-snug">{insight.title}</p>
                <p className="mt-1.5 text-2xs leading-relaxed text-white/75">{insight.detail}</p>
                <p className="mt-2.5 text-2xs text-white/50">{formatTimestamp(insight.generated_at)}</p>
              </div>
            ))}
          </div>
        )}

        {(state === 'unavailable' || state === 'error' || (state === 'ready' && !ready)) && (
          <div className="flex flex-1 flex-col justify-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-white/10">
              {state === 'error' ? <AlertCircle size={18} /> : <Sparkles size={18} />}
            </span>
            <p className="mt-5 text-[1.35rem] font-semibold leading-tight tracking-[-0.03em]">
              {state === 'error' ? 'Data service unavailable' : 'Insights await analysed data'}
            </p>
            <p className="mt-2 text-2xs leading-relaxed text-white/70">
              {state === 'error'
                ? (error ?? 'The analytics service could not be reached. Please try again.')
                : 'Observations on data quality, business trends, temporal patterns, relationships and model performance are generated only from actual analysed datasets.'}
            </p>
            {state === 'error' && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-4 w-fit rounded-control border border-white/25 bg-white/10 px-3 py-1.5 text-2xs font-medium transition-colors hover:bg-white/20"
              >
                Retry connection
              </button>
            )}
          </div>
        )}
      </div>

      <div className="relative mt-6 border-t border-white/15 pt-4">
        <div className="flex items-center justify-between text-2xs text-white/60">
          <span>No fabricated insights</span>
          <span>{ready ? `${insights.length} generated` : 'Awaiting analysis'}</span>
        </div>
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/15">
          <motion.div
            className="h-full rounded-full bg-white/70"
            initial={reduced ? false : { width: 0 }}
            animate={{ width: ready ? '100%' : '8%' }}
            transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>
    </motion.section>
  );
}
