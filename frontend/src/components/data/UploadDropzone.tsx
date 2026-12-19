import { motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, CheckCircle2, FileUp, RotateCw, UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { api, ApiError } from '@/services/api';
import { cn, formatBytes } from '@/lib/utils';
import type { UploadCapabilities, UploadJob, UploadResultItem } from '@/types';
import { FileTypeIcon } from './FileTypeIcon';

interface UploadDropzoneProps {
  destination: string;
  capability: UploadCapabilities | null;
  onUploaded: () => void;
}

const statusTone = (status: string) =>
  status === 'success' ? 'positive' : status === 'conflict' ? 'caution' : 'negative';

export function UploadDropzone({ destination, capability, onUploaded }: UploadDropzoneProps) {
  const reduced = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [job, setJob] = useState<UploadJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [triggerProcessing, setTriggerProcessing] = useState(false);
  const [processingLimit, setProcessingLimit] = useState(3);

  const maxBytes = capability?.max_upload_bytes ?? 50 * 1024 * 1024;
  const enabled = Boolean(capability?.enabled && capability?.verified);

  const addFiles = (incoming: FileList | File[]) => {
    const list = Array.from(incoming);
    const tooLarge = list.filter((file) => file.size > maxBytes);
    const invalid = list.filter((file) => /[/\\]/.test(file.name) || file.name.startsWith('.'));
    if (tooLarge.length) {
      setValidation(`${tooLarge.map((f) => f.name).join(', ')} exceed the ${formatBytes(maxBytes)} limit.`);
    } else if (invalid.length) {
      setValidation('File names must not contain path separators or start with a dot.');
    } else {
      setValidation(null);
    }
    setFiles((current) => {
      const names = new Set(current.map((file) => file.name));
      return [...current, ...list.filter((f) => !tooLarge.length && !invalid.length && !names.has(f.name))];
    });
    setJob(null);
    setError(null);
  };

  const runUpload = async (toUpload: File[], allowOverwrite: boolean) => {
    if (toUpload.length === 0) return;
    setUploading(true);
    setProgress(0);
    setError(null);
    try {
      const result = await api.uploadFiles(
        toUpload, destination, allowOverwrite, setProgress, triggerProcessing, processingLimit,
      );
      setJob(result);
      setProgress(100);
      onUploaded();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Upload failed. Check the connection and try again.');
    } finally {
      setUploading(false);
    }
  };

  const failed = job?.items.filter((item) => item.status !== 'success') ?? [];
  const retry = () => {
    const names = new Set(failed.map((item) => item.filename));
    runUpload(files.filter((file) => names.has(file.name)), overwrite);
  };

  return (
    <Card className="min-w-0">
      <CardHeader
        title="Upload files"
        subtitle="Drag and drop or browse files to upload into the selected destination."
        eyebrow="Secure upload"
        action={
          <StatusBadge tone={enabled ? 'positive' : 'negative'}>
            {enabled ? 'Write access verified' : 'Write access unavailable'}
          </StatusBadge>
        }
      />

      <div className="mt-4 rounded-xl border border-line bg-canvas/60 px-3.5 py-3">
        <p className="caps-label">Selected destination</p>
        <p className="mt-1 break-all text-xs font-medium text-ink-soft">
          gs://kalika_enterprises/{destination}
        </p>
      </div>

      <motion.div
        whileHover={reduced || !enabled ? undefined : { scale: 1.005 }}
        onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragActive(false);
          if (enabled) addFiles(event.dataTransfer.files);
        }}
        className={cn(
          'mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-9 text-center transition-colors',
          dragActive ? 'border-brand bg-brand-sky/50' : 'border-line bg-line-soft/30',
          !enabled && 'opacity-60',
        )}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-brand">
          <UploadCloud size={20} strokeWidth={1.7} />
        </span>
        <p className="mt-3 text-sm font-semibold text-ink">Drag files here</p>
        <p className="mt-1 text-2xs text-ink-faint">
          Multiple files · max {formatBytes(maxBytes)} per file · no silent overwrites
        </p>
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          aria-label="Browse files"
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <Button onClick={() => input.current?.click()} disabled={!enabled} className="mt-4">
          <FileUp size={13} /> Browse Files
        </Button>
      </motion.div>

      {validation && (
        <p className="mt-3 flex items-center gap-1.5 text-2xs text-negative">
          <AlertCircle size={13} /> {validation}
        </p>
      )}
      {capability?.reason && !enabled && (
        <p className="mt-3 rounded-lg border border-negative/25 bg-negative-soft/50 px-3 py-2 text-2xs leading-relaxed text-ink-soft">
          {capability.reason}
        </p>
      )}

      {files.length > 0 && (
        <div className="mt-5">
          <p className="caps-label mb-2">Selected files · {files.length}</p>
          <div className="space-y-1.5">
            {files.map((file) => (
              <div key={file.name} className="flex items-center gap-2.5 rounded-lg border border-line px-3 py-2">
                <FileTypeIcon category="Other Files" className="h-7 w-7" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">{file.name}</span>
                <span className="shrink-0 text-2xs text-ink-faint">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles((current) => current.filter((item) => item.name !== file.name))}
                  className="text-ink-faint transition-colors hover:text-negative"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {files.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => runUpload(files, overwrite)} disabled={uploading || !enabled}>
            <UploadCloud size={13} /> {uploading ? 'Uploading…' : `Upload ${files.length} file${files.length > 1 ? 's' : ''}`}
          </Button>
          {failed.some((item) => item.status === 'conflict') && (
            <label className="flex items-center gap-2 text-2xs text-ink-muted">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(event) => setOverwrite(event.target.checked)}
                className="h-3.5 w-3.5 accent-brand"
              />
              Explicitly overwrite existing objects
            </label>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-canvas/50 px-3.5 py-3">
        <label className="flex items-center gap-2 text-2xs font-medium text-ink-soft">
          <input
            type="checkbox"
            checked={triggerProcessing}
            onChange={(event) => setTriggerProcessing(event.target.checked)}
            className="h-3.5 w-3.5 accent-brand"
          />
          Process uploaded files after upload (explicit)
        </label>
        {triggerProcessing && (
          <label className="flex items-center gap-2 text-2xs text-ink-muted">
            Batch limit
            <select
              value={processingLimit}
              onChange={(event) => setProcessingLimit(Number(event.target.value))}
              aria-label="Processing batch limit"
              className="rounded-control border border-line bg-surface px-2 py-1 text-2xs text-ink-soft"
            >
              {[1, 3, 5, 10].map((value) => <option key={value} value={value}>{value} files</option>)}
            </select>
          </label>
        )}
      </div>

      {uploading && (
        <div className="mt-4">
          <div className="flex items-center justify-between text-2xs text-ink-muted">
            <span>Uploading to GCS…</span>
            <span className="font-semibold tabular-nums text-ink">{progress}%</span>
          </div>
          <ProgressBar value={progress} className="mt-2" />
        </div>
      )}

      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-lg border border-negative/25 bg-negative-soft/60 px-3 py-2.5 text-2xs text-ink-soft">
          <AlertCircle size={13} className="shrink-0 text-negative" /> {error}
        </p>
      )}

      {job && (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-2">
            <p className="caps-label">Upload result</p>
            {job.status === 'completed' && (
              <span className="inline-flex items-center gap-1 text-2xs font-medium text-positive">
                <CheckCircle2 size={13} /> All files uploaded
              </span>
            )}
          </div>
          <div className="mt-2 space-y-1.5">
            {job.items.map((item: UploadResultItem) => (
              <div key={`${item.filename}-${item.status}`} className="flex items-center gap-2.5 rounded-lg border border-line px-3 py-2">
                <FileTypeIcon category="Other Files" className="h-7 w-7" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft" title={item.error_message ?? undefined}>
                  {item.filename}
                </span>
                <StatusBadge tone={statusTone(item.status)}>{item.status}</StatusBadge>
              </div>
            ))}
          </div>
          {failed.length > 0 && (
            <Button onClick={retry} disabled={uploading} className="mt-3">
              <RotateCw size={13} /> Retry failed uploads
            </Button>
          )}
          {job.processing && (
            <div className="mt-3 rounded-xl border border-line bg-canvas/60 px-3.5 py-3">
              <p className="caps-label">Processing pipeline · explicitly triggered</p>
              <p className="mt-1.5 text-2xs leading-relaxed text-ink-muted">
                {job.processing.error_message
                  ? job.processing.error_message
                  : `${job.processing.succeeded} of ${job.processing.processed} files processed · ${job.processing.records_extracted} records extracted`}
              </p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
