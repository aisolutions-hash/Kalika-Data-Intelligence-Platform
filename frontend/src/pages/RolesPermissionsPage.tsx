import { Check, Shield, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { StatusBadge } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import type { UserRole } from '@/types';

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Full dashboard access, user management, uploads, folder creation, processing, graph, RL training & exports.',
  analyst: 'Explore data, view graph analytics and RL recommendations, submit feedback, and generate/export reports.',
  viewer: 'Read-only access to dashboard, analytics, graph exploration, and viewing reports. No modifications or exports.',
};

export function RolesPermissionsPage() {
  const { authEnabled, authenticated, role: activeRole, status } = useAuth();
  const [rolesMap, setRolesMap] = useState<Record<UserRole, string[]> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .getRoles()
      .then((res) => {
        if (active) setRolesMap(res.roles);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <DashboardHeader
        title="Roles & Permissions"
        subtitle="Role-based access control matrix and JWT authentication status."
        showControls={false}
      />

      <Card className="mb-5">
        <CardHeader
          title="Security & session configuration"
          subtitle="Secrets and credentials are never sent to the browser"
          eyebrow="Authentication"
          action={
            <StatusBadge tone={authEnabled ? 'positive' : 'caution'}>
              {authEnabled ? 'JWT Auth Enforced' : 'Local Dev Mode (Auth Disabled)'}
            </StatusBadge>
          }
        />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-line bg-canvas/70 p-3.5">
            <p className="caps-label">Current Role</p>
            <p className="mt-1.5 text-sm font-semibold capitalize text-ink">{activeRole}</p>
          </div>
          <div className="rounded-xl border border-line bg-canvas/70 p-3.5">
            <p className="caps-label">Session State</p>
            <p className="mt-1.5 text-sm font-semibold text-ink">
              {authEnabled ? (authenticated ? 'Authenticated (JWT)' : 'Signed out') : 'Bypassed in dev'}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-canvas/70 p-3.5">
            <p className="caps-label">Access / Refresh TTL</p>
            <p className="mt-1.5 text-sm font-semibold text-ink">
              {status ? `${status.access_token_minutes}m / ${status.refresh_token_days}d` : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-canvas/70 p-3.5">
            <p className="caps-label">User Store</p>
            <p className="mt-1.5 text-sm font-semibold capitalize text-ink">
              {status?.persistence ?? '—'}
            </p>
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Card key={i}>
              <Skeleton className="h-44 w-full" />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {(['admin', 'analyst', 'viewer'] as UserRole[]).map((r, index) => {
            const perms = rolesMap?.[r] ?? [];
            return (
              <Card key={r} index={index}>
                <CardHeader
                  title={r.charAt(0).toUpperCase() + r.slice(1)}
                  subtitle={ROLE_DESCRIPTIONS[r]}
                  eyebrow="Role"
                  action={
                    activeRole === r ? (
                      <StatusBadge tone="brand">Active</StatusBadge>
                    ) : (
                      <Shield size={16} className="text-ink-faint" />
                    )
                  }
                />
                <ul className="mt-4 space-y-2 border-t border-line-soft pt-4">
                  {perms.map((perm) => (
                    <li key={perm} className="flex items-center gap-2 text-xs text-ink-soft">
                      <Check size={13} className="shrink-0 text-positive" />
                      <span className="capitalize">{perm.replace(/_/g, ' ')}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      <div className="mt-5 flex items-start gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-2xs text-ink-faint">
        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand" />
        <span>
          All RL recommendations remain strictly advisory. No automatic business decisions, GCS object deletions, or entity merges are permitted under any role.
        </span>
      </div>
    </>
  );
}
