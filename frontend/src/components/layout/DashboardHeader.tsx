import { motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, Link2, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { COMPARISON_PERIODS, DATE_RANGES, GRANULARITIES } from '@/config/navigation';
import { formatTimestamp } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Dropdown } from '@/components/ui/Dropdown';
import { StatusBadge } from '@/components/ui/Badge';
import { Tooltip } from '@/components/ui/Tooltip';
import type { DataState } from '@/types';
import { AddWidgetModal } from './AddWidgetModal';

interface DashboardHeaderProps {
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  lastUpdated?: string | null;
  showControls?: boolean;
  dataState?: DataState;
  dateRange?: string;
  onDateRangeChange?: (value: string) => void;
}

export function DashboardHeader({
  title,
  subtitle = 'Your unified AI-powered business data intelligence workspace.',
  onRefresh,
  refreshing = false,
  lastUpdated = null,
  showControls = true,
  dataState = 'unavailable',
  dateRange: controlledDateRange,
  onDateRangeChange,
}: DashboardHeaderProps) {
  const reduced = useReducedMotion();
  const [internalDateRange, setInternalDateRange] = useState('all');
  const dateRange = controlledDateRange ?? internalDateRange;
  const setDateRange = onDateRangeChange ?? setInternalDateRange;
  const [comparison, setComparison] = useState('none');
  const [granularity, setGranularity] = useState('daily');
  const [widgetModal, setWidgetModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mb-6 flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between xl:gap-8">
      <motion.div
        initial={reduced ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="min-w-0"
      >
        <div className="flex items-center gap-3">
          <h1 className="text-[2rem] font-semibold tracking-[-0.05em] text-ink sm:text-[2.5rem]">
            {title}
          </h1>
          <Tooltip label={copied ? 'Link copied' : 'Copy link to this page'}>
            <button
              type="button"
              onClick={copyLink}
              aria-label="Copy link to this page"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface text-ink-faint transition-colors hover:border-brand/30 hover:text-brand"
            >
              <Link2 size={13} />
            </button>
          </Tooltip>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted sm:text-sm">{subtitle}</p>
      </motion.div>

      {showControls && (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="flex min-w-0 flex-wrap items-center gap-2 xl:justify-end"
        >
          <Dropdown
            value={dateRange}
            options={DATE_RANGES}
            onChange={setDateRange}
            ariaLabel="Date range"
            icon={<CalendarDays size={13} className="text-ink-faint" />}
          />
          <span className="hidden text-2xs text-ink-faint sm:inline">compared to</span>
          <Dropdown
            value={comparison}
            options={COMPARISON_PERIODS}
            onChange={setComparison}
            ariaLabel="Comparison period"
          />
          <Dropdown
            value={granularity}
            options={GRANULARITIES}
            onChange={setGranularity}
            ariaLabel="Granularity"
          />
          <Button onClick={() => setWidgetModal(true)} className="whitespace-nowrap">
            Add widget <Plus size={13} />
          </Button>
          {onRefresh && (
            <Tooltip label="Refresh data">
              <Button variant="icon" aria-label="Refresh data" onClick={onRefresh} disabled={refreshing}>
                <RefreshCw size={15} className={refreshing && !reduced ? 'animate-spin' : ''} />
              </Button>
            </Tooltip>
          )}
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <StatusBadge
              tone={refreshing ? 'brand' : dataState === 'ready' ? 'positive' : dataState === 'error' ? 'negative' : 'neutral'}
              pulse={refreshing}
              className="shrink-0"
            >
              {refreshing
                ? 'Refreshing'
                : dataState === 'ready'
                  ? 'Data connected'
                  : dataState === 'error'
                    ? 'Service unreachable'
                    : dataState === 'loading'
                      ? 'Connecting'
                      : 'Data source offline'}
            </StatusBadge>
            <span className="text-2xs text-ink-faint">{formatTimestamp(lastUpdated)}</span>
          </div>
        </motion.div>
      )}
      <AddWidgetModal open={widgetModal} onClose={() => setWidgetModal(false)} />
    </div>
  );
}
