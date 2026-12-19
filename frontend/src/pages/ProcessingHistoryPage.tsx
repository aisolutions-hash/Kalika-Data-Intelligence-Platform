import { AlertCircle, RefreshCw, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { ProcessingAnalyticsCards } from '@/components/data/ProcessingAnalyticsCards';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { api, ApiError } from '@/services/api';
import { formatBytes, formatNumber, formatTimestamp } from '@/lib/utils';
import type {
  DataState,
  FileProcessing,
  ProcessingAnalytics,
  ProcessingFilesPage,
  ProcessingStatus,
} from '@/types';

const tone = (status: string) =>
  status === 'success' ? 'positive' : status === 'failed' ? 'negative' : status === 'skipped' ? 'caution' : 'neutral';

export function ProcessingHistoryPage() {
  const { hasMinRole } = useAuth();
  const isAdmin = hasMinRole('admin');
  const [analytics, setAnalytics] = useState<ProcessingAnalytics | null>(null);
  const [status, setStatus] = useState<ProcessingStatus | null>(null);
  const [files, setFiles] = useState<ProcessingFilesPage | null>(null);
  const [state, setState] = useState<DataState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<FileProcessing | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [filter, setFilter] = useState('');

  const load = useCallback(() => {
    let active = true;
    setState('loading');
    setError(null);
    Promise.all([
      api.getProcessingAnalytics(),
      api.getProcessingStatus(),
      api.getProcessingFiles({ limit: 100, status: filter || undefined }),
    ])
      .then(([a, s, f]: [ProcessingAnalytics, ProcessingStatus, ProcessingFilesPage]) => {
        if (!active) return;
        setAnalytics(a);
        setStatus(s);
        setFiles(f);
        setState('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'Processing data is unavailable.');
      });
    return () => { active = false; };
  }, [filter, refreshKey]);

  useEffect(() => load(), [load]);

  const runAction = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setRefreshKey((key) => key + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DashboardHeader
        title="Processing History"
        subtitle="Real extraction results, processing metrics and retry controls."
        showControls={false}
      />

      <ProcessingAnalyticsCards
        analytics={analytics}
        state={state}
        error={error}
        busy={busy}
        canStart={isAdmin}
        onStart={() => void runAction(() => api.startProcessing({ limit: 10 }))}
        onRefresh={() => setRefreshKey((key) => key + 1)}
      />

      <Card index={4} className="mt-5">
        <CardHeader
          title="Processed files"
          subtitle={`${files?.total ?? 0} processing records · ${status?.persistence ?? '—'} storage`}
          eyebrow="History"
          action={
            <div className="flex flex-wrap items-center gap-2">
              {['', 'success', 'failed', 'skipped'].map((value) => (
                <button
                  key={value || 'all'}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={
                    filter === value
                      ? 'rounded-full bg-ink px-3 py-1.5 text-2xs font-medium text-white'
                      : 'rounded-full border border-line px-3 py-1.5 text-2xs font-medium text-ink-muted hover:bg-line-soft'
                  }
                >
                  {value || 'All'}
                </button>
              ))}
              <Button variant="icon" aria-label="Refresh processing history" onClick={() => setRefreshKey((key) => key + 1)}>
                <RefreshCw size={14} />
              </Button>
              <Button
                onClick={() => void runAction(() => api.retryProcessing())}
                disabled={!isAdmin || busy || (status?.failed ?? 0) === 0}
                title={isAdmin ? 'Retry failed jobs' : 'Admin permission required'}
              >
                <RotateCw size={12} /> Retry failed
              </Button>
            </div>
          }
        />

        <div className="mt-5">
          {state === 'loading' && !files ? (
            <div className="space-y-2">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-11" />)}</div>
          ) : state === 'error' && !files ? (
            <EmptyState title="History unavailable" description={error ?? 'Processing service error.'} compact pattern="lines" caption="Processing · error" />
          ) : files && files.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="border-b border-line-soft text-2xs uppercase tracking-[0.06em] text-ink-faint">
                    <th className="py-2 font-semibold">File</th>
                    <th className="py-2 font-semibold">Format</th>
                    <th className="py-2 font-semibold">Status</th>
                    <th className="py-2 font-semibold">Records</th>
                    <th className="py-2 font-semibold">Size</th>
                    <th className="py-2 font-semibold">Processed</th>
                    <th className="py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {files.items.map((record) => (
                    <tr key={record.id} className="border-b border-line-soft last:border-0 hover:bg-line-soft/50">
                      <td className="max-w-[220px] py-2.5">
                        <button
                          type="button"
                          onClick={() => setDetail(record)}
                          className="block max-w-full truncate text-xs font-medium text-ink hover:text-brand"
                          title={record.gcs_object_path}
                        >
                          {record.filename}
                        </button>
                        <span className="block truncate text-2xs text-ink-faint">{record.gcs_object_path}</span>
                      </td>
                      <td className="py-2.5 text-2xs text-ink-muted">{record.file_format.toUpperCase() || '—'}</td>
                      <td className="py-2.5"><StatusBadge tone={tone(record.processing_status)}>{record.processing_status}</StatusBadge></td>
                      <td className="py-2.5 text-2xs tabular-nums text-ink-soft">{formatNumber(record.extracted_records)}</td>
                      <td className="py-2.5 text-2xs text-ink-faint">{formatBytes(record.file_size)}</td>
                      <td className="py-2.5 text-2xs text-ink-faint">{formatTimestamp(record.processing_completed_at)}</td>
                      <td className="py-2.5">
                        {record.processing_status === 'failed' ? (
                          <button
                            type="button"
                            onClick={() => void runAction(() => api.retryProcessing([record.id]))}
                            disabled={!isAdmin || busy}
                            className="inline-flex items-center gap-1 text-2xs font-medium text-brand hover:underline disabled:opacity-40"
                          >
                            <RotateCw size={11} /> Retry
                          </button>
                        ) : (
                          <button type="button" onClick={() => setDetail(record)} className="text-2xs text-ink-faint hover:text-brand">
                            Details
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No processing records"
              description="Run a processing batch to see extraction results, records and errors here."
              compact
              pattern="lines"
              caption="Processing · empty"
            />
          )}
        </div>
        {error && (
          <p className="mt-4 flex items-center gap-2 rounded-lg border border-negative/25 bg-negative-soft/60 px-3 py-2 text-2xs text-ink-soft">
            <AlertCircle size={13} className="text-negative" /> {error}
          </p>
        )}
      </Card>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title="Processing details" description={detail?.gcs_object_path}>
        {detail && (
          <div className="space-y-3 text-2xs">
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">Status</span>
              <StatusBadge tone={tone(detail.processing_status)}>{detail.processing_status}</StatusBadge>
            </div>
            <div className="flex items-center justify-between"><span className="text-ink-muted">Records extracted</span><span className="font-semibold text-ink">{formatNumber(detail.extracted_records)}</span></div>
            <div className="flex items-center justify-between"><span className="text-ink-muted">Object generation</span><span className="font-medium text-ink">{detail.object_generation ?? '—'}</span></div>
            <div className="flex items-center justify-between"><span className="text-ink-muted">Completed</span><span className="text-ink">{formatTimestamp(detail.processing_completed_at)}</span></div>
            {(detail.extracted_metadata.columns?.length ?? 0) > 0 && (
              <div className="rounded-lg border border-line bg-canvas/60 p-3">
                <p className="caps-label mb-1.5">Columns</p>
                <p className="break-words leading-relaxed text-ink-soft">{detail.extracted_metadata.columns?.join(', ')}</p>
              </div>
            )}
            {detail.warnings.length > 0 && (
              <div className="rounded-lg border border-caution/25 bg-caution-soft/50 p-3 text-ink-soft">
                {detail.warnings.join(' · ')}
              </div>
            )}
            {detail.error_message && (
              <p className="rounded-lg border border-negative/25 bg-negative-soft/60 p-3 text-ink-soft">{detail.error_message}</p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
