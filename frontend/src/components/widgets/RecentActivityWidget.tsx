import { Activity, BrainCircuit, FileUp, ListChecks } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { DataBoundary } from '@/components/ui/DataBoundary';
import { StatusBadge } from '@/components/ui/Badge';
import { formatBytes, formatTimestamp } from '@/lib/utils';
import { WidgetHeader } from './WidgetMenu';
import type { WidgetProps } from './types';

const KIND_ICONS = {
  upload: FileUp,
  processing: ListChecks,
  analytics: Activity,
  model: BrainCircuit,
} as const;

const EMPTY_MESSAGE =
  'Recent uploads appear here once the GCS object metadata has been indexed.';

export function RecentActivityWidget({
  gcs,
  gcsState = 'unavailable',
  gcsError,
  onGcsRetry,
  index,
}: WidgetProps) {
  const uploads = gcs?.recent_uploads ?? [];
  const activities = uploads.map((upload) => ({
    id: upload.gcs_uri,
    label: upload.name,
    description: `${upload.prefix || '(root)'} · ${formatBytes(upload.size_bytes)} · ${upload.category}`,
    status: upload.storage_class ?? 'Indexed',
    timestamp: upload.timestamp ?? upload.last_modified,
    kind: 'upload' as const,
  }));

  return (
    <Card index={index} className="md:col-span-2 lg:col-span-6 xl:col-span-12">
      <WidgetHeader
        widgetName="Recent Activity"
        description="Latest objects uploaded to the GCS bucket, by creation time."
        eyebrow="Workspace log"
        subtitle="Recent uploads from kalika_enterprises"
        action={
          <StatusBadge tone="neutral">
            {gcsState === 'ready' ? `${activities.length} recent uploads` : 'No events yet'}
          </StatusBadge>
        }
        onRefresh={onGcsRetry}
      />

      <div className="mt-5 flex flex-1 flex-col">
        <DataBoundary
          state={gcsState}
          variant="list"
          pattern="lines"
          compact
          message={EMPTY_MESSAGE}
          error={gcsError}
          onRetry={onGcsRetry}
        >
          {activities.length > 0 ? (
            <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
              {activities.map((item) => {
                const Icon = KIND_ICONS[item.kind] ?? Activity;
                return (
                  <div key={item.id} className="flex items-start gap-3 border-b border-line-soft py-3.5 last:border-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-brand">
                      <Icon size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-ink" title={item.label}>{item.label}</p>
                        <span className="shrink-0 text-2xs text-ink-faint">{formatTimestamp(item.timestamp)}</span>
                      </div>
                      <p className="mt-1 truncate text-2xs text-ink-muted" title={item.description}>
                        {item.description}
                      </p>
                      <StatusBadge tone={item.status === 'STANDARD' ? 'positive' : 'neutral'} className="mt-2">
                        {item.status}
                      </StatusBadge>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center text-2xs text-ink-faint">
              The connected bucket contains no objects yet.
            </div>
          )}
        </DataBoundary>
      </div>
    </Card>
  );
}
