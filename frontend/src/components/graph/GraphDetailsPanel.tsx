import { ArrowUpRight, CalendarClock, FileText, GitBranch } from 'lucide-react';
import { StatusBadge } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatNumber, formatTimestamp } from '@/lib/utils';
import type { GraphEntity, GraphNetwork } from '@/types';
import { GRAPH_TYPE_COLORS } from './GraphCanvas';

interface Props {
  entity: GraphEntity | null;
  network: GraphNetwork | null;
  onExpand?: (id: string) => void;
}

/** Node/edge details with source references — no raw document contents. */
export function GraphDetailsPanel({ entity, network, onExpand }: Props) {
  if (!entity) {
    return (
      <Card>
        <CardHeader title="Entity details" subtitle="Select a node to inspect it" eyebrow="Inspector" />
        <div className="mt-4">
          <EmptyState
            title="No entity selected"
            description="Click a node in the graph to see its type, metrics, timestamps and source file references."
            compact
            pattern="nodes"
            caption="Graph · inspector"
          />
        </div>
      </Card>
    );
  }

  const rels = (network?.edges ?? []).filter((edge) => edge.source === entity.id || edge.target === entity.id);
  const names = Object.fromEntries((network?.nodes ?? []).map((node) => [node.id, node.name]));

  return (
    <Card>
      <CardHeader
        title="Entity details"
        subtitle={entity.name}
        eyebrow="Inspector"
        action={
          <StatusBadge tone="brand">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: GRAPH_TYPE_COLORS[entity.entity_type] ?? '#94A3B8' }} />
            {entity.entity_type}
          </StatusBadge>
        }
      />

      <div className="mt-5 space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Degree', value: formatNumber(entity.degree) },
            { label: 'Degree centrality', value: formatNumber(entity.metrics.degree_centrality ?? 0, 3) },
            { label: 'Betweenness', value: formatNumber(entity.metrics.betweenness_centrality ?? 0, 3) },
            { label: 'PageRank', value: formatNumber(entity.metrics.pagerank ?? 0, 4) },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-line bg-canvas/60 px-3 py-2.5">
              <p className="caps-label">{metric.label}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-ink">{metric.value}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-line px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-2xs font-medium text-ink-muted">
            <CalendarClock size={12} /> Temporal coverage
            <StatusBadge tone="neutral" className="ml-auto">{entity.timestamp_kind ?? 'static'}</StatusBadge>
          </p>
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-2xs text-ink-faint">
            <span>First seen: {formatTimestamp(entity.first_seen)}</span>
            <span>Last seen: {formatTimestamp(entity.last_seen)}</span>
          </div>
          <p className="mt-2 text-2xs leading-relaxed text-ink-faint">
            Timestamps are GCS file metadata timestamps, not business event times.
          </p>
        </div>

        {Object.keys(entity.attributes).length > 0 && (
          <div className="rounded-xl border border-line bg-canvas/60 px-3.5 py-3">
            <p className="caps-label mb-2">Attributes</p>
            <div className="space-y-1.5">
              {Object.entries(entity.attributes).slice(0, 8).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-3 text-2xs">
                  <span className="text-ink-faint">{key}</span>
                  <span className="max-w-[65%] truncate text-right font-medium text-ink-soft" title={String(value)}>
                    {String(value ?? '—')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="caps-label mb-2 flex items-center gap-1.5"><FileText size={11} /> Source files · {entity.source_refs.length}</p>
          <div className="scrollbar-none max-h-[120px] space-y-1 overflow-y-auto">
            {entity.source_refs.slice(0, 20).map((ref) => (
              <p key={ref} className="truncate rounded-lg bg-line-soft px-2.5 py-1.5 text-2xs text-ink-muted" title={ref}>{ref}</p>
            ))}
            {entity.source_refs.length === 0 && <p className="text-2xs text-ink-faint">No direct source references.</p>}
          </div>
        </div>

        <div>
          <p className="caps-label mb-2 flex items-center gap-1.5"><GitBranch size={11} /> Relationships · {rels.length}</p>
          <div className="scrollbar-none max-h-[190px] space-y-1.5 overflow-y-auto pr-1">
            {rels.slice(0, 20).map((rel) => (
              <div key={rel.id} className="rounded-lg border border-line px-2.5 py-2 text-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink-soft">{rel.relationship_type}</span>
                  <span className="text-ink-faint">{rel.event_timestamp ? formatTimestamp(rel.event_timestamp) : 'static'}</span>
                </div>
                <p className="mt-1 truncate text-ink-faint" title={names[rel.target === entity.id ? rel.source : rel.target]}>
                  {rel.source === entity.id ? '→ ' : '← '}{names[rel.target === entity.id ? rel.source : rel.target] ?? (rel.target === entity.id ? rel.source : rel.target)}
                </p>
                {rel.evidence && <p className="mt-1 truncate text-ink-faint/80" title={rel.evidence}>{rel.evidence}</p>}
              </div>
            ))}
            {rels.length === 0 && <p className="text-2xs text-ink-faint">No relationships in the current filtered network.</p>}
          </div>
          {onExpand && (
            <button type="button" onClick={() => onExpand(entity.id)} className="mt-3 inline-flex items-center gap-1 text-2xs font-medium text-brand hover:underline">
              Expand around this entity <ArrowUpRight size={12} />
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}
