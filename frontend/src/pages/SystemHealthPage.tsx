import { Activity, AlertCircle, CheckCircle2, Cpu, RefreshCw, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatTimestamp } from '@/lib/utils';
import { api, ApiError } from '@/services/api';
import type { DataState, ExtractionCapabilities, SystemHealthResponse } from '@/types';

const tone = (status: 'healthy' | 'warning' | 'unavailable') =>
  status === 'healthy' ? 'positive' : status === 'warning' ? 'caution' : 'negative';

export function SystemHealthPage() {
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [caps, setCaps] = useState<ExtractionCapabilities | null>(null);
  const [state, setState] = useState<DataState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(() => {
    let active = true;
    setState('loading');
    setError(null);
    Promise.all([api.getSystemHealth(), api.getExtractionCapabilities()])
      .then(([h, c]) => {
        if (!active) return;
        setHealth(h);
        setCaps(c);
        setState('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'Unable to query system health.');
      });
    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => load(), [load]);

  return (
    <>
      <DashboardHeader
        title="System Health"
        subtitle="Live operational diagnostics for API, GCS, PostgreSQL, processing, graph, RL and background jobs."
        showControls={false}
      />

      <Card className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-sky text-brand">
              <Activity size={18} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-ink">Overall Platform Status</p>
                {health && (
                  <StatusBadge tone={tone(health.status)} className="capitalize">
                    {health.status}
                  </StatusBadge>
                )}
              </div>
              <p className="text-2xs text-ink-faint">
                Last checked: {formatTimestamp(health?.checked_at ?? null)} · Credentials and tokens are never exposed.
              </p>
            </div>
          </div>
          <Button onClick={() => setTick((t) => t + 1)} disabled={state === 'loading'}>
            <RefreshCw size={13} className={state === 'loading' ? 'animate-spin' : ''} /> Re-check
          </Button>
        </div>
      </Card>

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-negative/25 bg-negative-soft/60 px-4 py-3 text-xs text-negative">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {state === 'loading' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Card key={i}>
              <Skeleton className="h-28 w-full" />
            </Card>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(health?.components ?? []).map((comp, idx) => (
              <Card key={comp.name} index={idx}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-ink">{comp.name}</p>
                    <p className="mt-1 text-2xs text-ink-muted">{comp.summary}</p>
                  </div>
                  <StatusBadge tone={tone(comp.status)} className="shrink-0 capitalize">
                    {comp.status === 'healthy' ? (
                      <CheckCircle2 size={11} />
                    ) : comp.status === 'warning' ? (
                      <AlertCircle size={11} />
                    ) : (
                      <XCircle size={11} />
                    )}{' '}
                    {comp.status}
                  </StatusBadge>
                </div>
                {comp.error && (
                  <p className="mt-3 rounded-lg bg-negative-soft/50 px-2.5 py-1.5 text-2xs text-negative">
                    {comp.error}
                  </p>
                )}
                <p className="mt-3 text-2xs text-ink-faint">
                  Checked {formatTimestamp(comp.last_checked)}
                </p>
              </Card>
            ))}
          </div>

          {caps && (
            <Card className="mt-5">
              <CardHeader
                title="Extraction Capabilities"
                subtitle="Honest local binary and provider discovery"
                eyebrow="Phase 6 Processing"
                action={<Cpu size={15} className="text-brand" />}
              />
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-line bg-canvas/70 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-ink">OCR (JPG / JPEG / PNG)</p>
                    <StatusBadge tone={caps.ocr.available ? 'positive' : 'caution'}>
                      {caps.ocr.available ? `Tesseract ${caps.ocr.version ?? ''}` : 'Unavailable'}
                    </StatusBadge>
                  </div>
                  <p className="mt-2 text-2xs text-ink-muted">
                    {caps.ocr.reason ?? 'Tesseract OCR engine ready for image text extraction.'}
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-canvas/70 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-ink">Audio Transcription</p>
                    <StatusBadge tone={caps.transcription.available ? 'positive' : 'neutral'}>
                      {caps.transcription.available ? caps.transcription.provider : 'Disabled / Metadata'}
                    </StatusBadge>
                  </div>
                  <p className="mt-2 text-2xs text-ink-muted">
                    Formats: {caps.transcription.formats.join(', ').toUpperCase()}.{' '}
                    {caps.transcription.reason ?? 'Local transcription provider configured.'}
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-canvas/70 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-ink">Video Analysis (MP4)</p>
                    <StatusBadge tone={caps.video.available ? 'positive' : 'caution'}>
                      {caps.video.available ? 'ffprobe ready' : 'Unavailable'}
                    </StatusBadge>
                  </div>
                  <p className="mt-2 text-2xs text-ink-muted">
                    {caps.video.reason ?? 'Metadata extraction ready.'}
                  </p>
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}
