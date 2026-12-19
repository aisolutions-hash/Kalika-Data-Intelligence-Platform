import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import type { DataState, GcsDashboard } from '@/types';

interface GcsContextValue {
  state: DataState;
  dashboard: GcsDashboard | null;
  error: string | null;
  errorCode: string | null;
  refresh: () => void;
}

const GcsContext = createContext<GcsContextValue | null>(null);

/**
 * Single shared source of real GCS inventory data for the header, nav drawer and
 * dashboard widgets. One cached backend payload — no duplicate requests.
 */
export function GcsProvider({ children }: { children: ReactNode }) {
  const { loading: authLoading, authEnabled, authenticated } = useAuth();
  const [state, setState] = useState<DataState>('loading');
  const [dashboard, setDashboard] = useState<GcsDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    if (authLoading) return;
    if (authEnabled && !authenticated) {
      setDashboard(null);
      setState('unavailable');
      return;
    }
    let active = true;
    setState('loading');
    setError(null);
    setErrorCode(null);

    api
      .getGcsDashboard(refreshKey > 0)
      .then((result) => {
        if (!active) return;
        setDashboard(result);
        if (result.status.connected) {
          setState('ready');
        } else {
          setState('error');
          setErrorCode(result.status.error_code ?? null);
          setError(
            result.status.error_message ??
              'The GCS data source is not connected. Check Application Default Credentials and bucket permissions.',
          );
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setErrorCode(cause instanceof ApiError ? cause.code ?? null : null);
        setError(
          cause instanceof Error
            ? cause.message
            : 'Unable to reach the GCS inventory API. Check that the backend is running.',
        );
      });

    return () => {
      active = false;
    };
  }, [authLoading, authEnabled, authenticated, refreshKey]);

  const value = useMemo(
    () => ({ state, dashboard, error, errorCode, refresh }),
    [state, dashboard, error, errorCode, refresh],
  );

  return <GcsContext.Provider value={value}>{children}</GcsContext.Provider>;
}

export function useGcs(): GcsContextValue {
  const value = useContext(GcsContext);
  if (!value) throw new Error('useGcs must be used inside GcsProvider');
  return value;
}
