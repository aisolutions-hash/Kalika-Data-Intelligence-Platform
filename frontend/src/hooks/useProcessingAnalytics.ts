import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/services/api';
import type { DataState, ProcessingAnalytics } from '@/types';

/** Real processing analytics for the existing Overview widgets. */
export function useProcessingAnalytics() {
  const [state, setState] = useState<DataState>('loading');
  const [analytics, setAnalytics] = useState<ProcessingAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    let active = true;
    setState('loading');
    setError(null);
    api
      .getProcessingAnalytics()
      .then((result) => {
        if (!active) return;
        setAnalytics(result);
        setState('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'Processing analytics unavailable.');
      });
    return () => { active = false; };
  }, [refreshKey]);

  return { state, analytics, error, refresh };
}
