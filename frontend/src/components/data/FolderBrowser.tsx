import { motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, FolderOpen, HardDrive, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Dropdown } from '@/components/ui/Dropdown';
import { api, ApiError } from '@/services/api';
import { formatBytes, formatTimestamp, cn } from '@/lib/utils';
import type { FolderContents, PaginatedFiles, ProcessingFilesPage } from '@/types';
import { FileTypeIcon } from './FileTypeIcon';

const FORMAT_OPTIONS = [
  { value: '', label: 'All formats' },
  ...['csv', 'json', 'xlsx', 'xls', 'pdf', 'docx', 'txt', 'md', 'html', 'zip', 'jpg', 'jpeg', 'png', 'mp3', 'aac', 'wav', 'm4a', 'mp4'].map(
    (value) => ({ value, label: value.toUpperCase() }),
  ),
];

interface FolderBrowserProps {
  prefix: string;
  onPrefixChange: (prefix: string) => void;
  /** 'destination' shows a "Use this folder" action for the upload manager. */
  mode?: 'explore' | 'destination';
  onSelect?: (prefix: string) => void;
  refreshKey?: number;
  search?: string;
  onSearchChange?: (value: string) => void;
  title?: string;
}

/** GCS prefix browser (delimiter-based folders + paginated real file metadata). */
export function FolderBrowser({
  prefix,
  onPrefixChange,
  mode = 'explore',
  onSelect,
  refreshKey = 0,
  search = '',
  onSearchChange,
  title = 'Bucket browser',
}: FolderBrowserProps) {
  const reduced = useReducedMotion();
  const [folders, setFolders] = useState<FolderContents | null>(null);
  const [files, setFiles] = useState<PaginatedFiles | null>(null);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [extension, setExtension] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      api.getFolders(prefix, 200),
      api.getGcsFiles({ prefix, page, page_size: 20, extension: extension || undefined, search: search || undefined }),
      api.getProcessingFiles({ limit: 200 }),
    ])
      .then(([folderData, fileData, processing]: [FolderContents, PaginatedFiles, ProcessingFilesPage]) => {
        if (!active) return;
        setFolders(folderData);
        setFiles(fileData);
        setStatuses(Object.fromEntries(processing.items.map((item) => [item.gcs_object_path, item.processing_status])));
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof ApiError ? cause.message : 'Unable to load bucket contents.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [prefix, page, extension, search, refreshKey, reloadKey]);

  useEffect(() => load(), [load]);
  useEffect(() => setPage(1), [prefix, extension, search]);

  const openFolder = (next: string) => {
    setPage(1);
    onPrefixChange(next);
  };

  const statusTone = (status: string) =>
    status === 'success' ? 'positive' : status === 'failed' ? 'negative' : 'neutral';

  return (
    <Card className="min-w-0">
      <CardHeader
        title={title}
        subtitle={folders ? `gs://${folders.bucket}/${folders.prefix}` : 'gs://kalika_enterprises/'}
        eyebrow="GCS · prefix browser"
        action={
          <Button
            variant="icon"
            aria-label="Refresh folder"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading && !reduced ? 'animate-spin' : ''} />
          </Button>
        }
      />

      {/* Breadcrumbs */}
      <div className="scrollbar-none mt-5 flex items-center gap-1 overflow-x-auto pb-1">
        {(folders?.breadcrumbs ?? [{ name: 'kalika_enterprises', prefix: '' }]).map((crumb, index, all) => (
          <span key={crumb.prefix} className="flex shrink-0 items-center gap-1">
            {index > 0 && <ChevronRight size={12} className="text-ink-faint" />}
            <button
              type="button"
              onClick={() => openFolder(crumb.prefix)}
              className={cn(
                'rounded-lg px-2 py-1 text-2xs font-medium transition-colors',
                index === all.length - 1
                  ? 'bg-brand-sky text-brand'
                  : 'text-ink-muted hover:bg-line-soft hover:text-ink',
              )}
            >
              {index === 0 && <HardDrive size={11} className="mr-1 inline" />}
              {crumb.name}
            </button>
          </span>
        ))}
      </div>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(event) => onSearchChange?.(event.target.value)}
          placeholder="Search files…"
          aria-label="Search files"
          className="min-w-[150px] flex-1 rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-brand/40"
        />
        <Dropdown
          value={extension}
          options={FORMAT_OPTIONS}
          onChange={setExtension}
          ariaLabel="Filter by file format"
        />
        {mode === 'destination' && (
          <Button onClick={() => onSelect?.(prefix)} className="whitespace-nowrap">
            <FolderOpen size={13} /> Use this folder
          </Button>
        )}
      </div>

      {/* Folders */}
      <p className="caps-label mb-2 mt-5">Folders · {folders?.folder_count ?? 0}</p>
      {loading && !folders ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[0, 1, 2].map((item) => <Skeleton key={item} className="h-11" />)}
        </div>
      ) : folders && folders.folders.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {folders.folders.map((folder) => (
            <motion.button
              key={folder.prefix}
              type="button"
              whileHover={reduced ? undefined : { y: -2 }}
              onClick={() => openFolder(folder.prefix)}
              className="flex items-center gap-2.5 rounded-xl border border-line bg-canvas/50 px-3 py-2.5 text-left transition-colors hover:border-brand/30 hover:bg-brand-sky/40"
            >
              <FileTypeIcon isFolder />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">{folder.name}</span>
              <ChevronRight size={13} className="shrink-0 text-ink-faint" />
            </motion.button>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-line px-3 py-3 text-2xs text-ink-faint">
          No subfolders in this location.
        </p>
      )}

      {/* Files */}
      <p className="caps-label mb-2 mt-6">Files · {files?.total_items ?? 0}</p>
      {error ? (
        <EmptyState
          title="Could not load folder"
          description={error}
          compact
          pattern="lines"
          caption="GCS · error"
          action={<Button onClick={() => setReloadKey((key) => key + 1)}>Retry</Button>}
        />
      ) : loading && !files ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-11" />)}
        </div>
      ) : files && files.items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead>
              <tr className="border-b border-line-soft text-2xs uppercase tracking-[0.06em] text-ink-faint">
                <th className="py-2 font-semibold">Name</th>
                <th className="py-2 font-semibold">Type</th>
                <th className="py-2 font-semibold">Size</th>
                <th className="py-2 font-semibold">Last modified</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {files.items.map((file) => (
                <tr key={file.path} className="border-b border-line-soft last:border-0 hover:bg-line-soft/50">
                  <td className="max-w-[240px] py-2.5">
                    <div className="flex items-center gap-2.5">
                      <FileTypeIcon category={file.category} className="h-7 w-7" />
                      <span className="truncate text-xs font-medium text-ink" title={file.name}>{file.name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 text-2xs text-ink-muted">{file.extension.toUpperCase() || '—'}</td>
                  <td className="py-2.5 text-2xs tabular-nums text-ink-muted">{formatBytes(file.size_bytes)}</td>
                  <td className="py-2.5 text-2xs text-ink-faint">{formatTimestamp(file.last_modified)}</td>
                  <td className="py-2.5">
                    <StatusBadge tone={statusTone(statuses[file.path] ?? 'pending')}>
                      {statuses[file.path] ?? 'pending'}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="No files here"
          description="This folder contains no matching files. Try another folder or clear the filters."
          compact
          pattern="lines"
          caption="GCS · empty"
        />
      )}

      {/* Pagination */}
      {files && files.total_pages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-line-soft pt-4">
          <span className="text-2xs text-ink-faint">
            Page {files.page} of {files.total_pages} · {files.total_items} files
          </span>
          <div className="flex gap-2">
            <Button aria-label="Previous page" disabled={!files.has_previous || loading} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={13} /> Previous
            </Button>
            <Button aria-label="Next page" disabled={!files.has_next || loading} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight size={13} />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
