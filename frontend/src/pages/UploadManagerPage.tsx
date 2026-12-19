import { CheckCircle2, FolderPlus, HardDrive, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { FolderBrowser } from '@/components/data/FolderBrowser';
import { UploadDropzone } from '@/components/data/UploadDropzone';
import { UploadHistoryList } from '@/components/data/UploadHistoryList';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/Badge';
import { useGcs } from '@/context/GcsContext';
import { api, ApiError } from '@/services/api';
import { formatBytes } from '@/lib/utils';
import type { UploadCapabilities, UploadHistoryItem } from '@/types';

export function UploadManagerPage() {
  const { refresh } = useGcs();
  const [prefix, setPrefix] = useState('');
  const [destination, setDestination] = useState('');
  const [capability, setCapability] = useState<UploadCapabilities | null>(null);
  const [history, setHistory] = useState<UploadHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const loadHistory = () => {
    setHistoryLoading(true);
    setHistoryError(null);
    api
      .getUploadHistory()
      .then(setHistory)
      .catch((cause: unknown) =>
        setHistoryError(cause instanceof ApiError ? cause.message : 'Unable to load upload history.'),
      )
      .finally(() => setHistoryLoading(false));
  };

  useEffect(() => {
    api.getUploadStatus().then(setCapability).catch(() => setCapability(null));
  }, []);
  useEffect(() => loadHistory(), [refreshKey]);

  const afterUpload = () => {
    setRefreshKey((key) => key + 1);
    refresh(); // refresh the shared GCS dashboard inventory
  };

  const createFolder = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const result = await api.createFolder(prefix, folderName.trim());
      setDestination(result.prefix);
      setPrefix(result.prefix);
      setRefreshKey((key) => key + 1);
      setCreateOpen(false);
      setFolderName('');
      refresh();
    } catch (cause) {
      setCreateError(cause instanceof ApiError ? cause.message : 'Could not create the folder.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <DashboardHeader
        title="Upload Manager"
        subtitle="Browse folders, create destinations and upload files into gs://kalika_enterprises."
        showControls={false}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card index={0} className="lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="caps-label">Selected bucket</p>
              <p className="mt-2 flex items-center gap-2 text-base font-semibold tracking-tight text-ink">
                <HardDrive size={16} className="text-brand" /> gs://kalika_enterprises
              </p>
              <p className="mt-1.5 text-2xs leading-relaxed text-ink-muted">
                Only this configured bucket is accessible. Object creation uses a separate write-scoped ADC client.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={capability?.verified ? 'positive' : 'negative'}>
                {capability?.verified ? 'Write access verified' : 'Checking write access'}
              </StatusBadge>
              <Button onClick={() => setCreateOpen(true)} disabled={!capability?.verified} className="whitespace-nowrap">
                <FolderPlus size={13} /> Create Folder
              </Button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 border-t border-line-soft pt-4 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-canvas/60 px-3.5 py-3">
              <p className="caps-label">Upload destination</p>
              <p className="mt-1 break-all text-xs font-medium text-ink-soft">
                gs://kalika_enterprises/{destination}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-canvas/60 px-3.5 py-3">
              <p className="caps-label">Limits & safety</p>
              <p className="mt-1 text-2xs leading-relaxed text-ink-muted">
                Max {formatBytes(capability?.max_upload_bytes ?? 0)} per file · streaming upload · no silent overwrites
              </p>
            </div>
          </div>
        </Card>

        <Card index={1}>
          <div className="flex items-center gap-2">
            <ShieldCheck size={15} className="text-brand" />
            <p className="text-sm font-semibold text-ink">Upload safety</p>
          </div>
          <ul className="mt-4 space-y-2.5">
            {[
              'Original objects are never modified or deleted.',
              'Existing names require explicit overwrite confirmation.',
              'Files are streamed to GCS, not loaded into backend memory.',
              'Every attempt is recorded in upload history.',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2 text-2xs leading-relaxed text-ink-muted">
                <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-positive" /> {line}
              </li>
            ))}
          </ul>
          {capability?.reason && (
            <p className="mt-4 rounded-lg border border-negative/25 bg-negative-soft/50 px-3 py-2 text-2xs leading-relaxed text-ink-soft">
              {capability.reason}
            </p>
          )}
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <FolderBrowser
          prefix={prefix}
          onPrefixChange={setPrefix}
          mode="destination"
          onSelect={setDestination}
          refreshKey={refreshKey}
          title="Choose destination folder"
        />
        <UploadDropzone destination={destination} capability={capability} onUploaded={afterUpload} />
      </div>

      <div className="mt-5">
        <UploadHistoryList
          items={history}
          loading={historyLoading}
          error={historyError}
          onRefresh={() => setRefreshKey((key) => key + 1)}
        />
      </div>

      <Modal
        open={createOpen}
        onClose={() => { setCreateOpen(false); setCreateError(null); }}
        title="Create new folder"
        description={`Parent: gs://kalika_enterprises/${prefix}`}
      >
        <label className="caps-label" htmlFor="folder-name">Folder name</label>
        <input
          id="folder-name"
          value={folderName}
          onChange={(event) => setFolderName(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') void createFolder(); }}
          placeholder="e.g. Sales_2026"
          className="mt-2 w-full rounded-control border border-line bg-surface px-3 py-2.5 text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brand/40"
        />
        <p className="mt-2 text-2xs leading-relaxed text-ink-faint">
          Letters, numbers, spaces, hyphens, underscores, dots and parentheses. Existing folders are never overwritten.
        </p>
        {createError && (
          <p className="mt-3 rounded-lg border border-negative/25 bg-negative-soft/60 px-3 py-2 text-2xs text-ink-soft">
            {createError}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={createFolder} disabled={creating || !folderName.trim()}>
            {creating ? 'Creating…' : 'Create folder'}
          </Button>
        </div>
      </Modal>
    </>
  );
}
