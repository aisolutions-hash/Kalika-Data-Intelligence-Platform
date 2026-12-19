import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Construction } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { NavItem } from '@/config/navigation';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { StatusBadge } from '@/components/ui/Badge';

const CAPABILITIES: Record<string, string[]> = {
  '/data-explorer': [
    'Browse objects and prefixes in the GCS bucket',
    'Inspect file formats and metadata',
    'Filter by date, size and processing state',
  ],
  '/analytics': [
    'Analysed trends and data quality metrics',
    'Distribution and correlation views',
    'Exportable analytical summaries',
  ],
  '/temporal-graph': [
    'Temporal entity and relationship exploration',
    'Time-sliced graph views with NetworkX analytics',
    'Interactive Cytoscape.js network canvas',
  ],
  '/reinforcement-learning': [
    'Algorithm and environment configuration',
    'Training run monitoring with Gymnasium',
    'Reward progression and model performance',
  ],
  '/reports': [
    'Scheduled analytical reports',
    'Export to shareable formats',
    'Report history and delivery settings',
  ],
};

/** Honest placeholder for modules that arrive in later phases. */
export function ModulePage({ item }: { item: NavItem }) {
  const reduced = useReducedMotion();
  const Icon = item.icon;

  return (
    <>
      <DashboardHeader title={item.label} subtitle={item.description} showControls={false} />

      <motion.div
        initial={reduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="card-surface flex flex-col items-center p-7 text-center sm:p-12"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-sky text-brand">
          <Icon size={22} strokeWidth={1.7} />
        </span>
        <StatusBadge tone="brand" className="mt-5">Planned module</StatusBadge>
        <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
          {item.label} is not connected yet
        </h2>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-ink-muted sm:text-sm">
          This module is part of a later implementation phase. No sample data or simulated results are displayed.
        </p>

        <div className="mt-7 w-full max-w-md rounded-xl border border-line bg-canvas/70 p-5 text-left">
          <p className="caps-label mb-3">Planned capabilities</p>
          <ul className="space-y-2.5">
            {(CAPABILITIES[item.path] ?? []).map((capability) => (
              <li key={capability} className="flex items-start gap-2.5 text-2xs leading-relaxed text-ink-soft">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                {capability}
              </li>
            ))}
          </ul>
        </div>

        <Link
          to="/"
          className="mt-7 inline-flex items-center gap-1.5 rounded-control bg-ink px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-ink-soft"
        >
          Back to Overview <ArrowUpRight size={13} />
        </Link>
      </motion.div>

      <div className="mt-5 flex items-center gap-2 text-2xs text-ink-faint">
        <Construction size={13} /> Phase 1 delivers the dashboard foundation and UI design system only.
      </div>
    </>
  );
}
