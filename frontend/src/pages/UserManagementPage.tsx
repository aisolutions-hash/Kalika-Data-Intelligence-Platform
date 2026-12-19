import { AlertCircle, RefreshCw, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { formatTimestamp } from '@/lib/utils';
import { api, ApiError } from '@/services/api';
import type { DataState, UserRole, UserView } from '@/types';

export function UserManagementPage() {
  const { status: authStatus } = useAuth();
  const [users, setUsers] = useState<UserView[]>([]);
  const [state, setState] = useState<DataState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('analyst');
  const [creating, setCreating] = useState(false);
  const [tick, setTick] = useState(0);

  const load = useCallback(() => {
    let active = true;
    setState('loading');
    setError(null);
    api
      .getUsers(100, 0)
      .then((list) => {
        if (!active) return;
        setUsers(list);
        setState('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'Unable to load users.');
      });
    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => load(), [load]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await api.createUser({
        email: email.trim(),
        full_name: fullName.trim() || undefined,
        password,
        role,
      });
      setNotice(`Created ${created.email} (${created.role}).`);
      setEmail('');
      setFullName('');
      setPassword('');
      setTick((t) => t + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not create user.');
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (user: UserView) => {
    setError(null);
    try {
      await api.updateUser(user.id, { is_active: !user.is_active });
      setTick((t) => t + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not update user.');
    }
  };

  const changeRole = async (user: UserView, newRole: UserRole) => {
    setError(null);
    try {
      await api.updateUser(user.id, { role: newRole });
      setTick((t) => t + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not update role.');
    }
  };

  return (
    <>
      <DashboardHeader
        title="User Management"
        subtitle="Manage platform accounts, roles (Admin, Analyst, Viewer) and active status."
        showControls={false}
      />

      {authStatus && (!authStatus.database_configured || !authStatus.auth_enabled) && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-xs text-ink-muted">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand" />
          <span>
            Persistence: <strong>{authStatus.persistence}</strong> · Auth enabled: <strong>{String(authStatus.auth_enabled)}</strong>.
            Configure <code>DATABASE_URL</code>, <code>AUTH_ENABLED=true</code>, <code>JWT_SECRET</code> and run{' '}
            <code>python -m app.db.bootstrap_admin</code> for production persistence.
          </span>
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-negative/25 bg-negative-soft/60 px-4 py-3 text-xs text-negative">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="mb-5 rounded-xl border border-positive/25 bg-positive-soft/60 px-4 py-3 text-xs text-ink-soft">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-4">
          <CardHeader
            title="Create user"
            subtitle="Passwords require at least 12 characters"
            eyebrow="Provisioning"
            action={<UserPlus size={15} className="text-brand" />}
          />
          <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
            <label className="block">
              <span className="caps-label">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="analyst@company.com"
                className="mt-1.5 w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink"
              />
            </label>
            <label className="block">
              <span className="caps-label">Full name</span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Optional display name"
                className="mt-1.5 w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink"
              />
            </label>
            <label className="block">
              <span className="caps-label">Password (min 12 chars)</span>
              <input
                type="password"
                required
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Strong passphrase"
                className="mt-1.5 w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink"
              />
            </label>
            <label className="block">
              <span className="caps-label">Role</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="mt-1.5 w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink"
              >
                <option value="viewer">Viewer (Read-only)</option>
                <option value="analyst">Analyst (Explore & Export)</option>
                <option value="admin">Admin (Full access)</option>
              </select>
            </label>
            <Button type="submit" variant="primary" disabled={creating} className="w-full justify-center">
              {creating ? 'Creating…' : 'Create user'}
            </Button>
          </form>
        </Card>

        <Card className="xl:col-span-8">
          <CardHeader
            title="Registered users"
            subtitle={`${users.length} account(s)`}
            eyebrow="Directory"
            action={
              <Button onClick={() => setTick((t) => t + 1)} disabled={state === 'loading'}>
                <RefreshCw size={12} className={state === 'loading' ? 'animate-spin' : ''} /> Refresh
              </Button>
            }
          />
          {state === 'loading' ? (
            <Skeleton className="mt-4 h-40 w-full" />
          ) : users.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No users found"
              description="Create a user on the left or run python -m app.db.bootstrap_admin to provision the initial admin."
            />
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead className="bg-canvas text-2xs uppercase tracking-wider text-ink-faint">
                  <tr>
                    <th className="border-b border-line px-3 py-2.5">User</th>
                    <th className="border-b border-line px-3 py-2.5">Role</th>
                    <th className="border-b border-line px-3 py-2.5">Status</th>
                    <th className="border-b border-line px-3 py-2.5">Last login</th>
                    <th className="border-b border-line px-3 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {users.map((user) => (
                    <tr key={user.id} className="hover:bg-canvas/60">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink">{user.email}</p>
                        {user.full_name && <p className="text-2xs text-ink-faint">{user.full_name}</p>}
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          aria-label={`Role for ${user.email}`}
                          value={user.role}
                          onChange={(e) => void changeRole(user, e.target.value as UserRole)}
                          className="rounded-control border border-line bg-surface px-2 py-1 text-xs capitalize text-ink"
                        >
                          <option value="viewer">viewer</option>
                          <option value="analyst">analyst</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge tone={user.is_active ? 'positive' : 'neutral'}>
                          {user.is_active ? 'Active' : 'Disabled'}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted">
                        {formatTimestamp(user.last_login_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Button onClick={() => void toggleActive(user)}>
                          {user.is_active ? 'Disable' : 'Enable'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
