import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/services/api';
import type {
  DataState,
  RLActionsPage,
  RLEngineStatus,
  RLEvaluation,
  RLHistoryPage,
  RLRecommendations,
  RLStateSummary,
  RLTrainingConfig,
} from '@/types';

interface RLContextValue {
  state: DataState;
  status: RLEngineStatus | null;
  config: RLTrainingConfig | null;
  evaluation: RLEvaluation | null;
  recommendations: RLRecommendations | null;
  history: RLHistoryPage | null;
  actions: RLActionsPage | null;
  stateSummary: RLStateSummary | null;
  error: string | null;
  refresh: () => void;
}

const RLContext = createContext<RLContextValue | null>(null);

/** Single shared fetch for RL status, evaluation, recommendations and history. */
export function RLProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DataState>('loading');
  const [status, setStatus] = useState<RLEngineStatus | null>(null);
  const [config, setConfig] = useState<RLTrainingConfig | null>(null);
  const [evaluation, setEvaluation] = useState<RLEvaluation | null>(null);
  const [recommendations, setRecommendations] = useState<RLRecommendations | null>(null);
  const [history, setHistory] = useState<RLHistoryPage | null>(null);
  const [actions, setActions] = useState<RLActionsPage | null>(null);
  const [stateSummary, setStateSummary] = useState<RLStateSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    let active = true;
    setState('loading');
    setError(null);
    Promise.all([
      api.getRLStatus(),
      api.getRLConfig(),
      api.getRLEvaluation(),
      api.getRLRecommendations(),
      api.getRLHistory(),
      api.getRLActions(),
      api.getRLState(),
    ])
      .then(([s, c, e, r, h, a, summary]) => {
        if (!active) return;
        setStatus(s);
        setConfig(c);
        setEvaluation(e);
        setRecommendations(r);
        setHistory(h);
        setActions(a);
        setStateSummary(summary);
        setState('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'RL engine data unavailable.');
      });
    return () => { active = false; };
  }, [refreshKey]);

  return (
    <RLContext.Provider value={{
      state, status, config, evaluation, recommendations, history, actions, stateSummary, error, refresh,
    }}>
      {children}
    </RLContext.Provider>
  );
}

export function useRL(): RLContextValue {
  const value = useContext(RLContext);
  if (!value) throw new Error('useRL must be used inside RLProvider');
  return value;
}
