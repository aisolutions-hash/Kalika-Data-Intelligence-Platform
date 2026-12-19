import { Database, FolderTree, HardDrive } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { FolderBrowser } from '@/components/data/FolderBrowser';
import { Card } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { StatusBadge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { useGcs } from '@/context/GcsContext';
import { api } from '@/services/api';
import { formatBytes } from '@/lib/utils';
import type { FolderMetadata } from '@/types';

export function DataExplorerPage() {
  const { dashboard, state, refresh } = useGcs();
  const [prefix, setPrefix] = useState('');
  const [search, setSearch] = useState('');
  const [metadata, setMetadata] = useState<FolderMetadata | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadingMeta(true);
    api
      .getFolderMetadata(prefix)
      .then((result) => { if (active) setMetadata(result); })
      .catch(() => { if (active) setMetadata(null); })
      .finally(() => { if (active) setLoadingMeta(false); });
    return () => { active = false; };
  }, [prefix, refreshKey, dashboard?.last_updated]);

  return (
    <>
      <DashboardHeader
        title="Data Explorer"
        subtitle="Browse real objects and folders in the kalika_enterprises bucket."
        showControls={false}
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        <Card index={0}>
          <div className="flex items-center justify-between">
            <span className="caps-label">Bucket</span>
            <Database size={14} className="text-brand" />
          </div>
          <p className="mt-3 text-base font-semibold tracking-tight text-ink">kalika_enterprises</p>
          <p className="mt-1 text-2xs text-ink-faint">Read-only inventory · ADC</p>
          <StatusBadge tone={state === 'ready' ? 'positive' : 'neutral'} className="mt-3">
            {state === 'ready' ? 'Connected' : 'Checking connection'}
          </StatusBadge>
        </Card>
        <Card index={1}>
          <div className="flex items-center justify-between">
            <span className="caps-label">Current folder</span>
            <FolderTree size={14} className="text-brand" />
          </div>
          {loadingMeta ? <Skeleton className="mt-3 h-8 w-24" /> : (
            <>
              <Stat label="Subfolders" value={metadata?.folder_count ?? 0} />
              <Stat label="Files here" value={metadata?.file_count ?? 0} />
            </>
          )}
        </Card>
        <Card index={2}>
          <div className="flex items-center justify-between">
            <span className="caps-label">Folder storage</span>
            <HardDrive size={14} className="text-brand" />
          </div>
          {loadingMeta ? <Skeleton className="mt-3 h-8 w-28" /> : (
            <p className="mt-3 text-[1.7rem] font-semibold tracking-[-0.04em] text-ink">
              {formatBytes(metadata?.total_size_bytes ?? 0)}
            </p>
          )}
          <p className="mt-1 text-2xs text-ink-faint">Direct files in this prefix</p>
        </Card>
        <Card index={3}>
          <div className="flex items-center justify-between">
            <span className="caps-label">Bucket inventory</span>
            <StatusBadge tone="brand">{dashboard?.file_stats.distinct_extensions ?? 0} formats</StatusBadge>
          </div>
          <Stat label="Total files" value={dashboard?.file_stats.total_files ?? 0} />
          <p className="mt-2 text-2xs text-ink-faint">
            {formatBytes(dashboard?.file_stats.total_size_bytes ?? 0)} total storage
          </p>
        </Card>
      </div>

      <div className="mt-5">
        <FolderBrowser
          prefix={prefix}
          onPrefixChange={setPrefix}
          search={search}
          onSearchChange={setSearch}
          refreshKey={refreshKey}
          title="Bucket & folder browser"
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-2xs text-ink-faint">
        <span>Phase 3 · Data Explorer · GCS prefix browser</span>
        <button type="button" onClick={() => { refresh(); setRefreshKey((key) => key + 1); }} className="hover:text-brand">
          Refresh inventory data
        </button>
      </div>
    </>
  );
}
