import { AlertCircle, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Brand } from '@/components/layout/Brand';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/api';

export function LoginPage() {
  const { authEnabled, authenticated, loading, sessionNotice, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/';

  if (!loading && (!authEnabled || authenticated)) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center px-4 py-8">
      <Card className="w-full max-w-[420px]">
        <div className="flex items-center justify-between">
          <Brand />
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-sky text-brand">
            <Lock size={16} />
          </span>
        </div>

        <h1 className="mt-6 text-xl font-semibold tracking-[-0.03em] text-ink">
          Sign in to Kalika AI
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          Access the enterprise GCS data intelligence, graph analytics, RL engine, and reports workspace.
        </p>

        {sessionNotice && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-caution/30 bg-caution-soft/60 px-3 py-2.5 text-2xs text-ink-soft">
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-caution" />
            <span>{sessionNotice}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft/60 px-3 py-2.5 text-2xs text-negative">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block">
            <span className="caps-label">Email address</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
              className="mt-1.5 w-full rounded-control border border-line bg-surface px-3 py-2.5 text-xs text-ink outline-none focus:border-brand"
            />
          </label>
          <label className="block">
            <span className="caps-label">Password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              className="mt-1.5 w-full rounded-control border border-line bg-surface px-3 py-2.5 text-xs text-ink outline-none focus:border-brand"
            />
          </label>
          <Button type="submit" variant="primary" disabled={submitting} className="w-full justify-center py-2.5">
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <div className="mt-5 flex items-start gap-2 rounded-xl border border-line bg-canvas/70 px-3 py-2.5 text-2xs leading-relaxed text-ink-faint">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand" />
          <span>
            Role-based access (Admin, Analyst, Viewer) is enforced via JWT access & refresh tokens.
            Initial admin accounts are provisioned via environment bootstrap.
          </span>
        </div>
      </Card>
    </div>
  );
}
