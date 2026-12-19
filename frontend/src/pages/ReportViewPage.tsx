import { AlertCircle, CalendarDays, Download, FileBarChart2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { formatTimestamp } from '@/lib/utils';
import { api, ApiError } from '@/services/api';
import type { DataState, ExportFormat, ReportCategory, ReportPayload } from '@/types';

const META: Record<ReportCategory, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard Reports',
    subtitle: 'Actual GCS inventory totals, storage, file formats, upload activity and processing rate.',
  },
  processing: {
    title: 'Data Processing Reports',
    subtitle: 'Processed files, extracted records, duration, format-wise breakdown and quality indicators.',
  },
  graph: {
    title: 'Graph Analytics Reports',
    subtitle: 'Entities, relationships, centrality metrics, communities and metadata temporal coverage.',
  },
  rl: {
    title: 'RL Performance Reports',
    subtitle: 'Simulated PPO training runs, timesteps, mean reward, evaluation and action distribution.',
  },
};

function sourceBadge(source: string) {
  if (source.startsWith('simulated_rl')) return { label: 'Simulated RL', tone: 'caution' as const };
  if (source.startsWith('computed_metric')) return { label: 'Computed Metric', tone: 'brand' as const };
  return { label: 'Actual Data', tone: 'positive' as const };
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportViewPage({ category }: { category: ReportCategory }) {
  const { hasMinRole } = useAuth();
  const canExport = hasMinRole('analyst');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [applied, setApplied] = useState<{ from?: string; to?: string }>({});
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [state, setState] = useState<DataState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(() => {
    let active = true;
    setState('loading');
    setError(null);
    api
      .getReport(category, applied.from, applied.to)
      .then((data) => {
        if (!active) return;
        setReport(data);
        setState('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'Unable to generate report.');
      });
    return () => {
      active = false;
    };
  }, [category, applied.from, applied.to, tick]);

  useEffect(() => load(), [load]);

  const handleExport = async (fmt: ExportFormat) => {
    setExporting(fmt);
    setError(null);
    try {
      const { blob, filename } = await api.exportReport(category, fmt, applied.from, applied.to);
      triggerDownload(blob, filename);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Failed to export ${fmt.toUpperCase()}.`);
    } finally {
      setExporting(null);
    }
  };

  const meta = META[category];

  return (
    <>
      <DashboardHeader title={meta.title} subtitle={meta.subtitle} showControls={false} />

      <Card className="mb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="caps-label flex items-center gap-1">
                <CalendarDays size={11} /> From date
              </span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="mt-1.5 rounded-control border border-line bg-surface px-3 py-1.5 text-xs text-ink"
              />
            </label>
            <label className="block">
              <span className="caps-label">To date</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="mt-1.5 rounded-control border border-line bg-surface px-3 py-1.5 text-xs text-ink"
              />
            </label>
            <Button
              variant="primary"
              onClick={() => setApplied({ from: dateFrom || undefined, to: dateTo || undefined })}
            >
              Apply filter
            </Button>
            {(applied.from || applied.to) && (
              <Button
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                  setApplied({});
                }}
              >
                Clear
              </Button>
            )}
            <Button onClick={() => setTick((t) => t + 1)} disabled={state === 'loading'}>
              <RefreshCw size={13} className={state === 'loading' ? 'animate-spin' : ''} /> Refresh
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['csv', 'xlsx', 'pdf', 'json'] as ExportFormat[]).map((fmt) => (
              <Button
                key={fmt}
                disabled={!canExport || exporting !== null}
                onClick={() => void handleExport(fmt)}
                title={canExport ? `Download ${fmt.toUpperCase()}` : 'Export requires Analyst or Admin role'}
              >
                <Download size={12} /> {exporting === fmt ? 'Exporting…' : fmt.toUpperCase()}
              </Button>
            ))}
          </div>
        </div>

        {report && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-soft pt-3 text-2xs text-ink-faint">
            <span className="flex items-center gap-1.5 text-ink-soft">
              <ShieldCheck size={13} className="text-brand" /> Bucket: <code>{report.metadata.bucket}</code>
            </span>
            <span>Persistence: {report.metadata.persistence}</span>
            <span>Generated: {formatTimestamp(report.generated_at)}</span>
            {report.metadata.advisory_only && (
              <StatusBadge tone="brand">Advisory / Verified Data Only</StatusBadge>
            )}
          </div>
        )}
      </Card>

      {error && (
        <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-negative/25 bg-negative-soft/60 px-4 py-3 text-xs text-negative">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {state === 'loading' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i}>
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-4 h-36 w-full" />
            </Card>
          ))}
        </div>
      )}

      {state === 'ready' && report && (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {report.sections.map((section, idx) => {
              const badge = sourceBadge(section.source);
              return (
                <Card key={section.title} index={idx}>
                  <CardHeader
                    title={section.title}
                    subtitle={`${section.total_rows} row(s) · ${section.source}`}
                    eyebrow="Report Section"
                    action={<StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}
                  />
                  {section.rows.length === 0 ? (
                    <EmptyState
                      icon={FileBarChart2}
                      title="No rows for this filter"
                      description="No matching records exist for the selected date range."
                    />
                  ) : (
                    <div className="mt-4 overflow-x-auto rounded-xl border border-line">
                      <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                        <thead className="bg-canvas text-2xs uppercase tracking-wider text-ink-faint">
                          <tr>
                            {section.columns.map((col) => (
                              <th key={col} className="border-b border-line px-3 py-2 font-semibold">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line-soft">
                          {section.rows.slice(0, 50).map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-canvas/60">
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-3 py-2 text-ink-soft">
                                  {cell === null || cell === undefined || cell === '' ? '—' : String(cell)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

          <Card className="mt-5">
            <p className="caps-label">Report Notes & Limitations</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-muted">
              {report.limitations.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
