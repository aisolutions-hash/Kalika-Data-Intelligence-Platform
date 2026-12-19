import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import type { ApiEnvelope, DataState, OverviewData } from '@/types';

interface OverviewState {
  state: DataState;
  payload: ApiEnvelope<OverviewData> | null;
  error: string | null;
  refresh: () => void;
}

/**
 * Loads the overview envelope once and on explicit refresh.
 * Never substitutes demo data: a failed or not-yet-connected backend yields
 * `unavailable` / `error` so the UI can render honest empty states.
 */
export function useOverviewData(): OverviewState {
  const [state, setState] = useState<DataState>('loading');
  const [payload, setPayload] = useState<ApiEnvelope<OverviewData> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    let active = true;
    setState((current) => (current === 'ready' ? current : 'loading'));
    setError(null);

    api
      .getOverview()
      .then((result) => {
        if (!active) return;
        setPayload(result);
        if (result.status === 'ready' && result.data) {
          setState('ready');
        } else if (result.status === 'error') {
          setState('error');
          setError(result.message ?? 'The data service reported an error.');
        } else {
          setState('unavailable');
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(
          cause instanceof Error
            ? cause.message
            : 'Unable to reach the data service. Check that the backend is running.',
        );
      });

    // Ignore stale responses; do not abort in-flight requests (React StrictMode
    // intentionally double-invokes effects in development).
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return { state, payload, error, refresh };
}
