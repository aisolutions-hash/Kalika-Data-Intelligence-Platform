import { Info, Network, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { Stat } from '@/components/ui/Stat';
import { useGraph } from '@/context/GraphContext';
import { api, ApiError } from '@/services/api';
import { areaOption, barOption } from '@/lib/chart-options';
import { formatNumber } from '@/lib/utils';
import type { GraphAnalytics, GraphCommunity } from '@/types';

export function RelationshipAnalyticsPage() {
  const { statistics, status } = useGraph();
  const [analytics, setAnalytics] = useState<GraphAnalytics | null>(null);
  const [communities, setCommunities] = useState<GraphCommunity[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([api.getGraphAnalytics(), api.getGraphCommunities()])
      .then(([result, groups]) => {
        if (!active) return;
        setAnalytics(result);
        setCommunities(groups);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof ApiError ? cause.message : 'Graph analytics unavailable.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const distribution = analytics?.relationship_distribution ?? [];
  const distributionOption = distribution.length > 0
    ? barOption(distribution.map((item) => item.type), distribution.map((item) => item.count))
    : null;
  const activityOption = analytics && analytics.entity_activity.length > 0
    ? areaOption([{ name: 'New entities', points: analytics.entity_activity }])
    : null;
  const growthOption = analytics && analytics.network_growth.length > 0
    ? areaOption([{ name: 'Cumulative relationships', points: analytics.network_growth }])
    : null;
  const centrality = analytics?.statistics.centrality.pagerank ?? [];
  const centralityOption = centrality.length > 0
    ? barOption(centrality.slice(0, 8).map((item) => item.name.slice(0, 14)), centrality.slice(0, 8).map((item) => item.value))
    : null;

  return (
    <>
      <DashboardHeader
        title="Relationship Analytics"
        subtitle="Computed network metrics from actual structural relationships — not business conclusions."
        showControls={false}
      />

      <Card index={0}>
        <CardHeader
          title="Network metrics"
          subtitle="Graph-theoretic measures computed with NetworkX"
          eyebrow="Computed metrics"
          action={<StatusBadge tone="brand">{status?.persistence ?? 'ephemeral'}</StatusBadge>}
        />
        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 xl:grid-cols-6">
          <Stat label="Entities" value={statistics?.entity_count ?? 0} />
          <Stat label="Relationships" value={statistics?.relationship_count ?? 0} />
          <Stat label="Components" value={statistics?.connected_components ?? 0} />
          <Stat label="Density" value={statistics?.graph_density ?? 0} decimals={4} />
          <Stat label="Average degree" value={statistics?.average_degree ?? 0} decimals={2} />
          <Stat label="Top PageRank" value={centrality[0]?.value ?? 0} decimals={4} />
        </div>
        {error && <p className="mt-4 rounded-lg border border-negative/25 bg-negative-soft/60 px-3 py-2 text-2xs text-ink-soft">{error}</p>}
      </Card>

      <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface/70 px-4 py-3">
        <Info size={15} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-2xs leading-relaxed text-ink-muted">
          <span className="font-semibold text-ink-soft">Interpretation.</span>{' '}
          {analytics?.limitations[2] ?? 'Graph metrics are computed from deterministic structural relationships; they are computed metrics, not business conclusions.'}
          {' '}Temporal analytics use GCS file metadata timestamps only.
        </p>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card index={1}>
          <CardHeader title="Relationship distribution" subtitle="Counts by relationship type" eyebrow="Distribution" />
          <ChartFrame
            state={distributionOption && !loading ? 'ready' : loading ? 'loading' : 'unavailable'}
            option={distributionOption}
            ariaLabel="Relationship type distribution"
            height="240px"
            pattern="bars"
            emptyMessage="No relationships available for analysis."
          />
        </Card>
        <Card index={2}>
          <CardHeader title="Entity activity" subtitle="New entities per file-metadata date" eyebrow="Temporal" />
          <ChartFrame
            state={activityOption && !loading ? 'ready' : loading ? 'loading' : 'unavailable'}
            option={activityOption}
            ariaLabel="Entity activity timeline"
            height="240px"
            pattern="bars"
            emptyMessage="No timestamped entity activity available."
          />
        </Card>
        <Card index={3}>
          <CardHeader title="Network growth" subtitle="Cumulative relationships over time" eyebrow="Temporal" action={<TrendingUp size={15} className="mt-1 text-brand" />} />
          <ChartFrame
            state={growthOption && !loading ? 'ready' : loading ? 'loading' : 'unavailable'}
            option={growthOption}
            ariaLabel="Network growth over time"
            height="240px"
            pattern="bars"
            emptyMessage="No timestamped relationship growth available."
          />
        </Card>
        <Card index={4}>
          <CardHeader title="Centrality (PageRank)" subtitle="Highest-ranked entities by computed PageRank" eyebrow="Centrality" />
          <ChartFrame
            state={centralityOption && !loading ? 'ready' : loading ? 'loading' : 'unavailable'}
            option={centralityOption}
            ariaLabel="PageRank centrality"
            height="240px"
            pattern="bars"
            emptyMessage="Centrality requires a connected graph with edges."
          />
          {centrality.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {centrality.slice(0, 5).map((item) => (
                <span key={item.id} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-2xs text-ink-muted">
                  {item.name} · {formatNumber(item.value, 4)}
                </span>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card index={5} className="mt-5">
        <CardHeader
          title="Community structure"
          subtitle={analytics?.community_reason ?? 'Greedy modularity communities over the undirected graph'}
          eyebrow="Communities"
          action={<Network size={15} className="mt-1 text-brand" />}
        />
        <div className="mt-4">
          {communities.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {communities.slice(0, 12).map((community) => (
                <div key={community.id} className="rounded-xl border border-line bg-canvas/60 px-3 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink">Community {community.id + 1}</span>
                    <StatusBadge tone="neutral">{community.dominant_type}</StatusBadge>
                  </div>
                  <p className="mt-1.5 text-2xs text-ink-muted">{community.size} entities</p>
                  <p className="mt-1.5 truncate text-2xs text-ink-faint" title={community.members.join(', ')}>
                    {community.members.slice(0, 4).join(', ')}{community.members.length > 4 ? '…' : ''}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center">
              <p className="text-xs font-semibold text-ink-soft">Communities not available</p>
              <p className="mt-1.5 text-2xs text-ink-faint">
                {analytics?.community_reason ?? 'Community detection requires a connected graph with at least 3 entities.'}
              </p>
            </div>
          )}
        </div>
      </Card>

      {(analytics?.limitations.length ?? 0) > 0 && (
        <Card index={6} className="mt-5">
          <CardHeader title="Data quality & limitations" subtitle="Honest constraints on the computed graph" eyebrow="Quality" />
          <ul className="mt-4 space-y-2">
            {(analytics?.limitations ?? []).slice(0, 6).map((line, index) => (
              <li key={index} className="flex items-start gap-2 text-2xs leading-relaxed text-ink-muted">
                <Info size={12} className="mt-0.5 shrink-0 text-brand" /> {line}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
