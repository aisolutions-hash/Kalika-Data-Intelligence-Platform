import { AlertCircle, ChevronLeft, ChevronRight, Search, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { useGraph } from '@/context/GraphContext';
import { api, ApiError } from '@/services/api';
import { formatNumber, formatTimestamp, cn } from '@/lib/utils';
import type { DuplicateCandidate, GraphEntitiesPage, GraphEntity, GraphRelationship } from '@/types';
import { GRAPH_TYPE_COLORS } from '@/components/graph/GraphCanvas';

const PAGE_SIZE = 20;

export function EntityExplorerPage() {
  const { statistics, status } = useGraph();
  const [page, setPage] = useState<GraphEntitiesPage | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<GraphEntity | null>(null);
  const [detailRels, setDetailRels] = useState<GraphRelationship[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const handle = window.setTimeout(() => {
      api.getGraphEntities({ entity_type: entityType || undefined, search: search || undefined, limit: PAGE_SIZE, offset })
        .then((result) => { if (active) setPage(result); })
        .catch((cause: unknown) => {
          if (active) setError(cause instanceof ApiError ? cause.message : 'Entities unavailable.');
        })
        .finally(() => { if (active) setLoading(false); });
    }, search ? 300 : 0);
    return () => { active = false; window.clearTimeout(handle); };
  }, [entityType, search, offset]);

  useEffect(() => {
    api.getGraphDuplicates().then(setDuplicates).catch(() => setDuplicates([]));
  }, []);

  useEffect(() => setOffset(0), [entityType, search]);

  const openDetail = async (entity: GraphEntity) => {
    setDetail(entity);
    setDetailRels([]);
    try {
      setDetailRels(await api.getGraphEntityRelationships(entity.id));
    } catch {
      setDetailRels([]);
    }
  };

  const totalPages = Math.max(1, Math.ceil((page?.total ?? 0) / PAGE_SIZE));

  return (
    <>
      <DashboardHeader
        title="Entity Explorer"
        subtitle="Real entities, connections, source references and merge suggestions."
        showControls={false}
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <Card index={0}>
          <p className="caps-label">Total entities</p>
          <p className="mt-3 text-[1.7rem] font-semibold tracking-[-0.04em] text-ink">{formatNumber(statistics?.entity_count ?? 0)}</p>
          <p className="mt-1 text-2xs text-ink-faint">From {formatNumber(status?.source_files ?? 0)} GCS files</p>
        </Card>
        <Card index={1}>
          <p className="caps-label">Entity types</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {Object.entries(statistics?.entity_types ?? {}).map(([type, count]) => (
              <span key={type} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-2xs text-ink-soft">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: GRAPH_TYPE_COLORS[type] ?? '#94A3B8' }} />
                {type} · {count}
              </span>
            ))}
          </div>
        </Card>
        <Card index={2}>
          <p className="caps-label">Duplicate candidates</p>
          <p className="mt-3 text-[1.7rem] font-semibold tracking-[-0.04em] text-ink">{formatNumber(duplicates.length)}</p>
          <p className="mt-1 text-2xs text-ink-faint">Suggestions only · no automatic merges</p>
        </Card>
      </div>

      <Card index={3} className="mt-5">
        <CardHeader
          title="Entities"
          subtitle={`${page?.total ?? 0} entities · sorted by degree`}
          eyebrow="Directory"
          action={<StatusBadge tone="neutral">{status?.persistence ?? 'ephemeral'}</StatusBadge>}
        />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search size={13} className="absolute left-3 top-2.5 text-ink-faint" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search entity names…"
              aria-label="Search entities"
              className="w-full rounded-control border border-line bg-surface py-2 pl-8 pr-3 text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brand/40"
            />
          </div>
          <select
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            aria-label="Filter entity type"
            className="rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink-soft"
          >
            <option value="">All entity types</option>
            {Object.keys(statistics?.entity_types ?? {}).map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </div>

        <div className="mt-4">
          {loading && !page ? (
            <div className="space-y-2">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-11" />)}</div>
          ) : error ? (
            <EmptyState title="Entities unavailable" description={error} compact pattern="lines" caption="Graph · error" />
          ) : page && page.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left">
                <thead>
                  <tr className="border-b border-line-soft text-2xs uppercase tracking-[0.06em] text-ink-faint">
                    <th className="py-2 font-semibold">Entity</th>
                    <th className="py-2 font-semibold">Type</th>
                    <th className="py-2 font-semibold">Connections</th>
                    <th className="py-2 font-semibold">First seen</th>
                    <th className="py-2 font-semibold">Last seen</th>
                    <th className="py-2 font-semibold">Sources</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((entity) => (
                    <tr key={entity.id} className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-line-soft/50" onClick={() => void openDetail(entity)}>
                      <td className="max-w-[240px] truncate py-2.5 text-xs font-medium text-ink" title={entity.name}>{entity.name}</td>
                      <td className="py-2.5"><StatusBadge tone="brand">{entity.entity_type}</StatusBadge></td>
                      <td className="py-2.5 text-2xs tabular-nums text-ink-soft">{formatNumber(entity.degree)}</td>
                      <td className="py-2.5 text-2xs text-ink-faint">{formatTimestamp(entity.first_seen)}</td>
                      <td className="py-2.5 text-2xs text-ink-faint">{formatTimestamp(entity.last_seen)}</td>
                      <td className="py-2.5 text-2xs text-ink-faint">{entity.source_refs.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No entities" description="No entities match these filters." compact pattern="lines" caption="Graph · empty" />
          )}
        </div>

        {page && page.total > PAGE_SIZE && (
          <div className="mt-4 flex items-center justify-between border-t border-line-soft pt-4">
            <span className="text-2xs text-ink-faint">Page {Math.floor(offset / PAGE_SIZE) + 1} of {totalPages}</span>
            <div className="flex gap-2">
              <Button aria-label="Previous entities" disabled={offset === 0} onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}><ChevronLeft size={13} /> Previous</Button>
              <Button aria-label="Next entities" disabled={offset + PAGE_SIZE >= page.total} onClick={() => setOffset((value) => value + PAGE_SIZE)}>Next <ChevronRight size={13} /></Button>
            </div>
          </div>
        )}
      </Card>

      <Card index={4} className="mt-5">
        <CardHeader title="Merge suggestions" subtitle="Probable duplicates require manual review" eyebrow="Data quality" action={<ShieldAlert size={15} className="mt-1 text-caution" />} />
        <div className="mt-4">
          {duplicates.length > 0 ? (
            <div className="grid gap-2 md:grid-cols-2">
              {duplicates.slice(0, 8).map((candidate) => (
                <div key={`${candidate.entity_a}-${candidate.entity_b}`} className="rounded-xl border border-line bg-canvas/60 px-3 py-2.5 text-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-soft">Match {formatNumber(candidate.match_confidence * 100, 0)}%</span>
                    <StatusBadge tone="caution">Review</StatusBadge>
                  </div>
                  <p className="mt-1.5 truncate text-ink-muted" title={candidate.entity_a}>{candidate.entity_a}</p>
                  <p className="truncate text-ink-muted" title={candidate.entity_b}>{candidate.entity_b}</p>
                  <p className="mt-1.5 text-ink-faint">{candidate.evidence} · {candidate.suggestion}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-2xs text-ink-faint">No duplicate candidates detected.</p>
          )}
        </div>
      </Card>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title="Entity details" description={detail?.id}>
        {detail && (
          <div className="space-y-3 text-2xs">
            <div className="flex items-center justify-between"><span className="text-ink-muted">Type</span><StatusBadge tone="brand">{detail.entity_type}</StatusBadge></div>
            <div className="flex items-center justify-between"><span className="text-ink-muted">Connections</span><span className="font-semibold text-ink">{formatNumber(detail.degree)}</span></div>
            <div className="flex items-center justify-between"><span className="text-ink-muted">First / last seen</span><span className="text-ink">{formatTimestamp(detail.first_seen)} · {formatTimestamp(detail.last_seen)}</span></div>
            <p className={cn('rounded-lg bg-canvas px-3 py-2 text-ink-faint')}>
              Timestamps: {detail.timestamp_kind ?? 'static'} (file metadata, not business events).
            </p>
            <div className="rounded-lg border border-line px-3 py-2.5">
              <p className="caps-label mb-1.5">Attributes & metrics</p>
              {Object.entries({ ...detail.attributes, ...detail.metrics }).slice(0, 10).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-3 py-0.5"><span className="text-ink-faint">{key}</span><span className="truncate font-medium text-ink-soft">{String(value ?? '—')}</span></div>
              ))}
            </div>
            <div>
              <p className="caps-label mb-1.5">Source files · {detail.source_refs.length}</p>
              <div className="max-h-[100px] space-y-1 overflow-y-auto">
                {detail.source_refs.slice(0, 10).map((ref) => <p key={ref} className="truncate rounded bg-line-soft px-2 py-1 text-ink-muted" title={ref}>{ref}</p>)}
              </div>
            </div>
            <div>
              <p className="caps-label mb-1.5">Relationships · {detailRels.length}</p>
              <div className="max-h-[140px] space-y-1 overflow-y-auto">
                {detailRels.slice(0, 12).map((rel) => (
                  <p key={rel.id} className="truncate rounded bg-line-soft px-2 py-1 text-ink-muted" title={rel.evidence ?? undefined}>
                    {rel.relationship_type} · {rel.source === detail.id ? rel.target : rel.source} · {rel.timestamp_kind ?? 'static'}
                  </p>
                ))}
                {detailRels.length === 0 && <p className="text-ink-faint">No relationships recorded.</p>}
              </div>
            </div>
            {detail.source_refs.length === 0 && <p className="flex items-center gap-1.5 text-ink-faint"><AlertCircle size={12} /> Derived entity without direct source reference.</p>}
          </div>
        )}
      </Modal>
    </>
  );
}
