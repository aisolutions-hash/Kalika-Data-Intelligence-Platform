import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, FileText, FileJson, CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';
import { formatTimestamp } from '@/lib/utils';
import { api, ApiError } from '@/services/api';
import type { ExportFormat, ReportCategory } from '@/types';
import { triggerDownload } from './ReportViewPage';

const CATEGORIES: Array<{ value: ReportCategory; label: string; description: string }> = [
  { value: 'dashboard', label: 'Dashboard Reports', description: 'GCS inventory, storage, formats, uploads & processing rate' },
  { value: 'processing', label: 'Data Processing Reports', description: 'Processed files, records, durations, failures & data quality' },
  { value: 'graph', label: 'Graph Analytics Reports', description: 'Entities, relationships, centrality, communities & temporal coverage' },
  { value: 'rl', label: 'RL Performance Reports', description: 'Simulated PPO runs, timesteps, rewards & action distribution' },
];

const FORMATS: Array<{ value: ExportFormat; label: string; detail: string; icon: typeof FileText }> = [
  { value: 'csv', label: 'CSV', detail: 'Spreadsheet-compatible comma-separated sections', icon: FileText },
  { value: 'xlsx', label: 'Excel XLSX', detail: 'Multi-sheet workbook with one tab per section', icon: FileSpreadsheet },
  { value: 'pdf', label: 'PDF Report', detail: 'Formatted A4 executive summary document', icon: FileText },
  { value: 'json', label: 'JSON', detail: 'Structured payload with full metadata & limitations', icon: FileJson },
];

export function ExportCenterPage() {
  const { hasMinRole } = useAuth();
  const canExport = hasMinRole('analyst');
  const [category, setCategory] = useState<ReportCategory>('dashboard');
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<{ filename: string; generatedAt: string | null } | null>(null);

  const handleExport = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.exportReport(category, format, dateFrom || undefined, dateTo || undefined);
      triggerDownload(result.blob, result.filename);
      setLastExport({ filename: result.filename, generatedAt: result.generatedAt });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DashboardHeader
        title="Export Center"
        subtitle="Generate and download verified CSV, Excel XLSX, PDF and JSON reports."
        showControls={false}
      />

      {!canExport && (
        <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-caution/30 bg-caution-soft/60 px-4 py-3 text-xs text-ink-soft">
          <AlertCircle size={15} className="shrink-0 text-caution" />
          <span>Your current role is read-only. Analyst or Admin permissions are required to export reports.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="1. Select report category"
            subtitle="Every report uses real GCS, processing, graph and simulated RL records."
            eyebrow="Category"
          />
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CATEGORIES.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setCategory(item.value)}
                className={`rounded-xl border p-4 text-left transition-all ${
                  category === item.value
                    ? 'border-brand bg-brand-sky/40 shadow-card'
                    : 'border-line bg-surface hover:border-brand/40'
                }`}
              >
                <p className="text-xs font-semibold text-ink">{item.label}</p>
                <p className="mt-1 text-2xs leading-relaxed text-ink-muted">{item.description}</p>
              </button>
            ))}
          </div>

          <div className="mt-6">
            <p className="caps-label">2. Date filters (optional)</p>
            <div className="mt-2 flex flex-wrap gap-3">
              <label className="block">
                <span className="flex items-center gap-1 text-2xs text-ink-muted">
                  <CalendarDays size={11} /> From
                </span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="mt-1 rounded-control border border-line bg-surface px-3 py-1.5 text-xs text-ink"
                />
              </label>
              <label className="block">
                <span className="text-2xs text-ink-muted">To</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="mt-1 block rounded-control border border-line bg-surface px-3 py-1.5 text-xs text-ink"
                />
              </label>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="3. Export format"
            subtitle="Choose downloadable file format"
            eyebrow="Output"
            action={<StatusBadge tone="brand">{format.toUpperCase()}</StatusBadge>}
          />
          <div className="mt-4 space-y-2.5">
            {FORMATS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setFormat(item.value)}
                className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all ${
                  format === item.value
                    ? 'border-brand bg-brand-sky/40'
                    : 'border-line bg-surface hover:border-brand/40'
                }`}
              >
                <item.icon size={16} className="shrink-0 text-brand" />
                <div>
                  <p className="text-xs font-semibold text-ink">{item.label}</p>
                  <p className="text-2xs text-ink-faint">{item.detail}</p>
                </div>
              </button>
            ))}
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-negative/25 bg-negative-soft/60 px-3 py-2 text-2xs text-negative">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {lastExport && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft/60 px-3 py-2.5 text-2xs text-ink-soft">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-positive" />
              <div>
                <p className="font-semibold">Downloaded {lastExport.filename}</p>
                {lastExport.generatedAt && (
                  <p className="text-ink-faint">Generated at {formatTimestamp(lastExport.generatedAt)}</p>
                )}
              </div>
            </div>
          )}

          <Button
            variant="primary"
            disabled={!canExport || busy}
            onClick={() => void handleExport()}
            className="mt-5 w-full justify-center py-2.5"
          >
            <Download size={14} /> {busy ? 'Generating export…' : `Download ${format.toUpperCase()} Report`}
          </Button>
        </Card>
      </div>
    </>
  );
}
