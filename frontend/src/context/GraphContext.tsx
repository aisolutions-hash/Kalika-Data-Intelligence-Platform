import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { DataState, GraphNetwork, GraphStatistics, GraphStatus, GraphTimelinePoint } from '@/types';

interface GraphContextValue {
  state: DataState;
  statistics: GraphStatistics | null;
  status: GraphStatus | null;
  preview: GraphNetwork | null;
  timeline: GraphTimelinePoint[];
  error: string | null;
  refresh: () => void;
}

const GraphContext = createContext<GraphContextValue | null>(null);

/** Shared, single-fetch graph overview data for widgets and graph pages. */
export function GraphProvider({ children }: { children: ReactNode }) {
  const { loading: authLoading, authEnabled, authenticated } = useAuth();
  const [state, setState] = useState<DataState>('loading');
  const [statistics, setStatistics] = useState<GraphStatistics | null>(null);
  const [status, setStatus] = useState<GraphStatus | null>(null);
  const [preview, setPreview] = useState<GraphNetwork | null>(null);
  const [timeline, setTimeline] = useState<GraphTimelinePoint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    if (authLoading) return;
    if (authEnabled && !authenticated) {
      setStatistics(null);
      setStatus(null);
      setPreview(null);
      setTimeline([]);
      setState('unavailable');
      return;
    }
    let active = true;
    setState('loading');
    setError(null);
    Promise.all([
      api.getGraphStatistics(refreshKey > 0),
      api.getGraphStatus(refreshKey > 0),
      api.getGraphNetwork({ limit_nodes: 24, limit_edges: 60 }),
      api.getGraphTimeline(),
    ])
      .then(([stats, graphStatus, network, points]) => {
        if (!active) return;
        setStatistics(stats);
        setStatus(graphStatus);
        setPreview(network);
        setTimeline(points);
        setState(graphStatus.built ? 'ready' : 'unavailable');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'Graph analytics are unavailable.');
      });
    return () => { active = false; };
  }, [authLoading, authEnabled, authenticated, refreshKey]);

  const value = useMemo(
    () => ({ state, statistics, status, preview, timeline, error, refresh }),
    [state, statistics, status, preview, timeline, error, refresh],
  );

  return <GraphContext.Provider value={value}>{children}</GraphContext.Provider>;
}

export function useGraph(): GraphContextValue {
  const value = useContext(GraphContext);
  if (!value) throw new Error('useGraph must be used inside GraphProvider');
  return value;
}
