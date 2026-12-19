import { AlertCircle, Filter, Info, RefreshCw, Search, Share2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { GraphCanvas, GRAPH_TYPE_COLORS } from '@/components/graph/GraphCanvas';
import { GraphDetailsPanel } from '@/components/graph/GraphDetailsPanel';
import { GraphTimeline } from '@/components/graph/GraphTimeline';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { useGraph } from '@/context/GraphContext';
import { api, ApiError } from '@/services/api';
import { formatNumber } from '@/lib/utils';
import type { GraphNetwork, GraphTimelinePoint } from '@/types';

export function TemporalGraphExplorerPage() {
  const { statistics, status, refresh: refreshOverview } = useGraph();
  const [network, setNetwork] = useState<GraphNetwork | null>(null);
  const [timeline, setTimeline] = useState<GraphTimelinePoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entityTypes, setEntityTypes] = useState<string[]>([]);
  const [relationshipTypes, setRelationshipTypes] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [limitNodes, setLimitNodes] = useState(80);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [timelineIndex, setTimelineIndex] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [centered, setCentered] = useState<string | null>(null);

  const types = Object.keys(statistics?.entity_types ?? {});
  const relTypes = Object.keys(statistics?.relationship_types ?? {});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const handle = window.setTimeout(() => {
      api.getGraphNetwork({
        entity_types: entityTypes.join(',') || undefined,
        relationship_types: relationshipTypes.join(',') || undefined,
        search: search || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        limit_nodes: limitNodes,
        limit_edges: Math.min(400, limitNodes * 3),
      })
        .then((result) => { if (active) setNetwork(result); })
        .catch((cause: unknown) => {
          if (active) setError(cause instanceof ApiError ? cause.message : 'Graph network unavailable.');
        })
        .finally(() => { if (active) setLoading(false); });
    }, search ? 300 : 0);
    return () => { active = false; window.clearTimeout(handle); };
  }, [entityTypes, relationshipTypes, search, dateFrom, dateTo, limitNodes, refreshKey]);

  useEffect(() => {
    let active = true;
    api.getGraphTimeline(dateFrom || undefined, dateTo || undefined)
      .then((points) => {
        if (!active) return;
        setTimeline(points);
        setTimelineIndex((current) => Math.min(current, Math.max(0, points.length - 1)));
      })
      .catch(() => { if (active) setTimeline([]); });
    return () => { active = false; };
  }, [dateFrom, dateTo, refreshKey]);

  const onSelect = useCallback((id: string | null) => setSelectedId(id), []);
  const selected = network?.nodes.find((node) => node.id === selectedId) ?? null;

  const toggle = (value: string, list: string[], setter: (next: string[]) => void) =>
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

  const expand = async (id: string) => {
    setCentered(id);
    setSelectedId(id);
    setLoading(true);
    try {
      setNetwork(await api.getGraphEntityNetwork(id, 1));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not expand entity network.');
    } finally {
      setLoading(false);
    }
  };

  const refresh = () => {
    setCentered(null);
    setSelectedId(null);
    setRefreshKey((key) => key + 1);
    refreshOverview();
  };

  const onTimelineChange = (index: number) => {
    setTimelineIndex(index);
    const point = timeline[index];
    if (point) setDateTo(point.date);
  };

  return (
    <>
      <DashboardHeader
        title="Temporal Graph Explorer"
        subtitle="Explore the actual entity network built from GCS inventory and Phase 3 extraction."
        showControls={false}
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Entities', value: statistics?.entity_count ?? 0 },
          { label: 'Relationships', value: statistics?.relationship_count ?? 0 },
          { label: 'Connected components', value: statistics?.connected_components ?? 0 },
          { label: 'Graph density', value: statistics?.graph_density ?? 0 },
        ].map((item, index) => (
          <Card key={item.label} index={index}>
            <p className="caps-label">{item.label}</p>
            <p className="mt-3 text-[1.7rem] font-semibold tracking-[-0.04em] text-ink">
              {formatNumber(item.value, item.label === 'Graph density' ? 4 : 0)}
            </p>
            <p className="mt-1 text-2xs text-ink-faint">Computed from real graph data</p>
          </Card>
        ))}
      </div>

      <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface/70 px-4 py-3">
        <Info size={15} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-2xs leading-relaxed text-ink-muted">
          <span className="font-semibold text-ink-soft">Temporal limitation.</span>{' '}
          {status?.limitations[0] ?? 'Temporal timestamps are GCS file metadata timestamps, not business event timestamps.'}
        </p>
      </div>

      <Card index={4} className="mt-5">
        <CardHeader
          title="Network filters"
          subtitle="Filter entity types, relationship types, date range and graph size"
          eyebrow="Controls"
          action={
            <div className="flex items-center gap-2">
              <StatusBadge tone="brand">{status?.persistence ?? 'ephemeral'}</StatusBadge>
              <Button variant="icon" aria-label="Refresh graph" onClick={refresh} disabled={loading}>
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </Button>
            </div>
          }
        />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search size={13} className="absolute left-3 top-2.5 text-ink-faint" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search entities…"
              aria-label="Search graph entities"
              className="w-full rounded-control border border-line bg-surface py-2 pl-8 pr-3 text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brand/40"
            />
          </div>
          <select
            value={limitNodes}
            onChange={(event) => setLimitNodes(Number(event.target.value))}
            aria-label="Node limit"
            className="rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink-soft"
          >
            {[30, 50, 80, 150, 250].map((value) => <option key={value} value={value}>{value} nodes max</option>)}
          </select>
          {centered && <Button onClick={() => setCentered(null)}><Filter size={12} /> Clear expansion</Button>}
        </div>
        <div className="mt-4 grid gap-4 border-t border-line-soft pt-4 sm:grid-cols-2">
          <div>
            <p className="caps-label mb-2">Entity types</p>
            <div className="flex flex-wrap gap-1.5">
              {types.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => toggle(type, entityTypes, setEntityTypes)}
                  className={entityTypes.length === 0 || entityTypes.includes(type)
                    ? 'inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-2.5 py-1 text-2xs font-medium text-ink-soft'
                    : 'rounded-full border border-line px-2.5 py-1 text-2xs text-ink-faint opacity-60'}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: GRAPH_TYPE_COLORS[type] ?? '#94A3B8' }} />
                  {type} ({statistics?.entity_types[type] ?? 0})
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="caps-label mb-2">Relationship types</p>
            <div className="flex flex-wrap gap-1.5">
              {relTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => toggle(type, relationshipTypes, setRelationshipTypes)}
                  className={relationshipTypes.length === 0 || relationshipTypes.includes(type)
                    ? 'rounded-full border border-line bg-canvas px-2.5 py-1 text-2xs font-medium text-ink-soft'
                    : 'rounded-full border border-line px-2.5 py-1 text-2xs text-ink-faint opacity-60'}
                >
                  {type} ({statistics?.relationship_types[type] ?? 0})
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card index={5} className="xl:col-span-8">
          <CardHeader
            title="Interactive network"
            subtitle="Zoom, pan, drag and select nodes to inspect relationships"
            eyebrow="Cytoscape.js"
            action={<Share2 size={15} className="mt-1 text-brand" />}
          />
          <div className="mt-4">
            {error ? (
              <EmptyState title="Network unavailable" description={error} pattern="nodes" caption="Graph · error" />
            ) : (
              <GraphCanvas
                network={network}
                loading={loading}
                selectedId={selectedId}
                onSelect={onSelect}
                height="480px"
              />
            )}
          </div>
          {network?.truncated && (
            <p className="mt-3 flex items-center gap-1.5 text-2xs text-ink-faint">
              <AlertCircle size={12} /> Displaying a bounded subnetwork ({network.nodes.length}/{network.total_nodes} nodes). Use filters or search to explore further.
            </p>
          )}
        </Card>
        <div className="xl:col-span-4">
          <GraphDetailsPanel entity={selected} network={network} onExpand={expand} />
        </div>
      </div>

      <div className="mt-5">
        <GraphTimeline
          points={timeline}
          index={timelineIndex}
          onIndexChange={onTimelineChange}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
        />
      </div>
    </>
  );
}
