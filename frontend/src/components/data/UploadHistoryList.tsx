import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatBytes, formatTimestamp } from '@/lib/utils';
import type { UploadHistoryItem } from '@/types';

interface UploadHistoryListProps {
  items: UploadHistoryItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function UploadHistoryList({ items, loading, error, onRefresh }: UploadHistoryListProps) {
  return (
    <Card className="min-w-0">
      <CardHeader
        title="Upload history"
        subtitle="Recent upload attempts for this workspace."
        eyebrow="Activity"
        action={
          <Button variant="icon" aria-label="Refresh upload history" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </Button>
        }
      />
      <div className="mt-4">
        {loading && items.length === 0 ? (
          <div className="space-y-2">{[0, 1, 2].map((row) => <Skeleton key={row} className="h-10" />)}</div>
        ) : error ? (
          <EmptyState title="History unavailable" description={error} compact pattern="lines" caption="Uploads · error" />
        ) : items.length === 0 ? (
          <EmptyState
            title="No uploads yet"
            description="Files uploaded through this manager will appear here with their status."
            compact
            pattern="lines"
            caption="Uploads · empty"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left">
              <thead>
                <tr className="border-b border-line-soft text-2xs uppercase tracking-[0.06em] text-ink-faint">
                  <th className="py-2 font-semibold">File</th>
                  <th className="py-2 font-semibold">Destination</th>
                  <th className="py-2 font-semibold">Size</th>
                  <th className="py-2 font-semibold">Uploaded</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {items.slice(0, 20).map((item) => (
                  <tr key={item.id} className="border-b border-line-soft last:border-0">
                    <td className="max-w-[180px] truncate py-2.5 text-xs font-medium text-ink" title={item.error_message ?? undefined}>
                      {item.filename}
                    </td>
                    <td className="max-w-[180px] truncate py-2.5 text-2xs text-ink-muted" title={item.destination_folder}>
                      {item.destination_folder || '(root)'}
                    </td>
                    <td className="py-2.5 text-2xs tabular-nums text-ink-muted">{formatBytes(item.file_size)}</td>
                    <td className="py-2.5 text-2xs text-ink-faint">{formatTimestamp(item.uploaded_at)}</td>
                    <td className="py-2.5">
                      <StatusBadge tone={item.upload_status === 'success' ? 'positive' : item.upload_status === 'conflict' ? 'caution' : 'negative'}>
                        {item.upload_status}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
