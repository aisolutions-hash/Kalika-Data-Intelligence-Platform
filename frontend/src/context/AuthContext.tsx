import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  api,
  ApiError,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  setAuthTokens,
  setSessionExpiredHandler,
} from '@/services/api';
import type { AuthStatus, UserRole } from '@/types';

const ROLE_ORDER: Record<UserRole, number> = { viewer: 0, analyst: 1, admin: 2 };

interface AuthState {
  loading: boolean;
  authEnabled: boolean;
  authenticated: boolean;
  role: UserRole;
  userId: string | null;
  email: string | null;
  permissions: string[];
  status: AuthStatus | null;
  sessionNotice: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasMinRole: (minRole: UserRole) => boolean;
  hasPermission: (permission: string) => boolean;
  refreshAuth: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [role, setRole] = useState<UserRole>('admin');
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const refreshAuth = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setAuthenticated(false);
      setUserId(null);
      setEmail(null);
      setPermissions([]);
      setRole('viewer');
      setSessionNotice('Your session expired. Please sign in again.');
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getAuthStatus()
      .then(async (authStatus) => {
        if (!active) return;
        setStatus(authStatus);
        setAuthEnabled(authStatus.auth_enabled);
        if (!authStatus.auth_enabled) {
          const me = await api.getMe();
          if (!active) return;
          setAuthenticated(false);
          setRole(me.role);
          setPermissions(me.permissions);
          setUserId(null);
          setEmail(null);
          return;
        }
        if (!getAccessToken()) {
          setAuthenticated(false);
          setRole('viewer');
          setPermissions([]);
          setUserId(null);
          setEmail(null);
          return;
        }
        try {
          const me = await api.getMe();
          if (!active) return;
          setAuthenticated(true);
          setRole(me.role);
          setUserId(me.user_id);
          setEmail(me.email);
          setPermissions(me.permissions);
          setSessionNotice(null);
        } catch (cause) {
          if (!active) return;
          clearAuthTokens();
          setAuthenticated(false);
          setRole('viewer');
          setPermissions([]);
          if (cause instanceof ApiError && cause.status === 401) {
            setSessionNotice('Your session expired. Please sign in again.');
          }
        }
      })
      .catch(() => {
        if (!active) return;
        // Backend offline: leave auth disabled until backend responds so error states render honestly.
        setAuthEnabled(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tick]);

  const login = useCallback(async (userEmail: string, password: string) => {
    const tokens = await api.login(userEmail, password);
    setAuthTokens(tokens.access_token, tokens.refresh_token);
    const me = await api.getMe();
    setAuthenticated(true);
    setRole(me.role);
    setUserId(me.user_id);
    setEmail(me.email ?? tokens.email);
    setPermissions(me.permissions);
    setSessionNotice(null);
  }, []);

  const logout = useCallback(async () => {
    const refresh = getRefreshToken();
    try {
      if (refresh) await api.logout(refresh);
    } catch {
      // Clear local session even if backend revoke fails.
    }
    clearAuthTokens();
    setAuthenticated(false);
    setRole('viewer');
    setUserId(null);
    setEmail(null);
    setPermissions([]);
    setSessionNotice(null);
  }, []);

  const hasMinRole = useCallback(
    (minRole: UserRole) => !authEnabled || ROLE_ORDER[role] >= ROLE_ORDER[minRole],
    [authEnabled, role],
  );

  const hasPermission = useCallback(
    (permission: string) => !authEnabled || permissions.includes(permission),
    [authEnabled, permissions],
  );

  const value = useMemo<AuthState>(
    () => ({
      loading,
      authEnabled,
      authenticated,
      role,
      userId,
      email,
      permissions,
      status,
      sessionNotice,
      login,
      logout,
      hasMinRole,
      hasPermission,
      refreshAuth,
    }),
    [
      loading,
      authEnabled,
      authenticated,
      role,
      userId,
      email,
      permissions,
      status,
      sessionNotice,
      login,
      logout,
      hasMinRole,
      hasPermission,
      refreshAuth,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
