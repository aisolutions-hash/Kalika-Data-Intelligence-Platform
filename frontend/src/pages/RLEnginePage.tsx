import { AlertCircle, BrainCircuit, Play, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { Stat } from '@/components/ui/Stat';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useRL } from '@/context/RLContext';
import { api, ApiError } from '@/services/api';
import { areaOption, barOption } from '@/lib/chart-options';
import { formatNumber, formatTimestamp } from '@/lib/utils';
import type { TimePoint } from '@/types';

export function RLEnginePage() {
  const { hasMinRole } = useAuth();
  const isAdmin = hasMinRole('admin');
  const { state, status, config, evaluation, history, actions, error, refresh } = useRL();
  const [timesteps, setTimesteps] = useState(512);
  const [seed, setSeed] = useState(42);
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { if (config) setTimesteps(config.timesteps); }, [config]);

  // Poll while a background training thread is active; training never blocks requests.
  useEffect(() => {
    if (status?.training_status !== 'training') return;
    const timer = window.setInterval(refresh, 1800);
    return () => window.clearInterval(timer);
  }, [status?.training_status, refresh]);

  const start = async () => {
    setStarting(true);
    setActionError(null);
    setNotice(null);
    try {
      const run = await api.startRLTraining({ ...(config ?? { timesteps: 512, learning_rate: 0.0003, seed: 42, n_steps: 64, batch_size: 32 }), timesteps, seed });
      setNotice(`Training ${run.model_version} started in the background.`);
      refresh();
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : 'Could not start training.');
    } finally {
      setStarting(false);
    }
  };

  const latest = history?.items.find((run) => run.status === 'completed') ?? null;
  const rewards: TimePoint[] = (latest?.episode_rewards ?? []).map((value, index) => ({ date: `E${index + 1}`, value }));
  const rewardOption = rewards.length > 0 ? areaOption([{ name: 'Episode reward', points: rewards }]) : null;
  const distribution = evaluation?.action_distribution ?? {};
  const distributionOption = Object.keys(distribution).length > 0
    ? barOption(Object.keys(distribution).map((key) => key.replace(/_/g, ' ')), Object.values(distribution))
    : null;
  const actionCounts = (actions?.items ?? []).reduce<Record<string, number>>((acc, item) => {
    acc[item.action] = (acc[item.action] ?? 0) + 1;
    return acc;
  }, {});
  const actionOption = Object.keys(actionCounts).length > 0
    ? barOption(Object.keys(actionCounts).map((key) => key.replace(/_/g, ' ')), Object.values(actionCounts))
    : distributionOption;

  return (
    <>
      <DashboardHeader
        title="RL Engine"
        subtitle="Advisory reinforcement learning over real graph and processing metrics."
        showControls={false}
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Engine', value: status?.available ? 'Available' : 'Unavailable' },
          { label: 'Training status', value: status?.training_status ?? 'idle' },
          { label: 'Training runs', value: formatNumber(status?.training_runs ?? 0) },
          { label: 'Episodes evaluated', value: formatNumber(status?.episodes_completed ?? 0) },
        ].map((item, index) => (
          <Card key={item.label} index={index}>
            <p className="caps-label">{item.label}</p>
            <p className="mt-3 text-[1.5rem] font-semibold capitalize tracking-[-0.035em] text-ink">{item.value}</p>
            <p className="mt-1 text-2xs text-ink-faint">PPO · Gymnasium · Stable-Baselines3</p>
          </Card>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card index={4} className="xl:col-span-4">
          <CardHeader
            title="Training configuration"
            subtitle="Reproducible, bounded background training runs"
            eyebrow="Configuration"
            action={<StatusBadge tone={status?.advisory_only ? 'brand' : 'caution'}>Advisory only</StatusBadge>}
          />
          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="caps-label">Timesteps · max {config?.timesteps ?? 512} configured</span>
              <input type="number" min={64} max={4096} value={timesteps}
                onChange={(event) => setTimesteps(Number(event.target.value))}
                className="mt-2 w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink" />
            </label>
            <label className="block">
              <span className="caps-label">Random seed</span>
              <input type="number" min={0} max={100000} value={seed}
                onChange={(event) => setSeed(Number(event.target.value))}
                className="mt-2 w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink" />
            </label>
            <div className="rounded-xl border border-line bg-canvas/60 px-3.5 py-3 text-2xs leading-relaxed text-ink-muted">
              Observation dim: {status?.observation_dim ?? 0} · Actions: {status?.action_space.length ?? 0} ·
              algorithm: {status?.algorithm ?? 'PPO'} · persistence: {status?.persistence ?? 'ephemeral'}
            </div>
            <Button variant="primary" onClick={() => void start()} disabled={!isAdmin || starting || !status?.available || status.training_status === 'training'} title={isAdmin ? 'Start RL training' : 'Admin permission required'}>
              <Play size={13} /> {starting || status?.training_status === 'training' ? 'Training…' : 'Start training'}
            </Button>
            {notice && <p className="text-2xs text-positive">{notice}</p>}
            {actionError && (
              <p className="flex items-start gap-1.5 rounded-lg border border-negative/25 bg-negative-soft/60 px-3 py-2 text-2xs text-ink-soft">
                <AlertCircle size={12} className="mt-0.5 shrink-0 text-negative" /> {actionError}
              </p>
            )}
            {state === 'error' && <p className="text-2xs text-negative">{error}</p>}
          </div>
        </Card>

        <Card index={5} className="xl:col-span-8">
          <CardHeader
            title="Learning progress"
            subtitle="Episode rewards from deterministic evaluation of the latest model"
            eyebrow="Rewards"
            action={
              <Button variant="icon" aria-label="Refresh RL data" onClick={refresh}>
                <RefreshCw size={14} />
              </Button>
            }
          />
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Mean reward" value={evaluation?.average_reward ?? 0} decimals={3} />
            <Stat label="Best reward" value={evaluation?.best_reward ?? 0} decimals={3} />
            <Stat label="Episodes" value={evaluation?.episodes ?? 0} />
            <Stat label="Reward std" value={evaluation?.evaluation.reward_std ?? 0} decimals={3} />
          </div>
          <div className="mt-4">
            <div className="flex items-center justify-between text-2xs text-ink-muted">
              <span>Evaluation episodes completed</span>
              <span className="font-semibold text-ink">{evaluation?.episodes ?? 0} / 5</span>
            </div>
            <ProgressBar value={((evaluation?.episodes ?? 0) / 5) * 100} className="mt-2" />
          </div>
          <ChartFrame
            state={rewardOption ? 'ready' : 'unavailable'}
            option={rewardOption}
            ariaLabel="Episode rewards"
            height="210px"
            pattern="bars"
            emptyMessage="Complete a training run to see real episode rewards."
          />
          {evaluation?.model_version && (
            <p className="mt-3 text-2xs text-ink-faint">Model version: {evaluation.model_version}</p>
          )}
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card index={6}>
          <CardHeader title="Action distribution" subtitle="Recorded decisions from evaluation / training runs" eyebrow="Actions" action={<BrainCircuit size={15} className="mt-1 text-brand" />} />
          <ChartFrame
            state={actionOption ? 'ready' : 'unavailable'}
            option={actionOption}
            ariaLabel="RL action distribution"
            height="230px"
            pattern="bars"
            emptyMessage="No recorded actions yet."
          />
        </Card>
        <Card index={7}>
          <CardHeader title="Training history" subtitle={`${history?.total ?? 0} runs · seeded and bounded`} eyebrow="History" />
          <div className="mt-4">
            {history && history.items.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left">
                  <thead>
                    <tr className="border-b border-line-soft text-2xs uppercase tracking-[0.06em] text-ink-faint">
                      <th className="py-2 font-semibold">Version</th>
                      <th className="py-2 font-semibold">Status</th>
                      <th className="py-2 font-semibold">Timesteps</th>
                      <th className="py-2 font-semibold">Seed</th>
                      <th className="py-2 font-semibold">Mean reward</th>
                      <th className="py-2 font-semibold">Started</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.items.slice(0, 10).map((run) => (
                      <tr key={run.id} className="border-b border-line-soft last:border-0">
                        <td className="py-2.5 text-2xs font-medium text-ink">{run.model_version}</td>
                        <td className="py-2.5"><StatusBadge tone={run.status === 'completed' ? 'positive' : run.status === 'failed' ? 'negative' : 'neutral'}>{run.status}</StatusBadge></td>
                        <td className="py-2.5 text-2xs tabular-nums text-ink-muted">{run.timesteps}</td>
                        <td className="py-2.5 text-2xs text-ink-faint">{run.seed}</td>
                        <td className="py-2.5 text-2xs tabular-nums text-ink-soft">{formatNumber(run.average_reward, 3)}</td>
                        <td className="py-2.5 text-2xs text-ink-faint">{formatTimestamp(run.started_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No training runs" description="Start a seeded training run to record real episode rewards and model versions." compact pattern="lines" caption="RL · empty" />
            )}
          </div>
        </Card>
      </div>

      {(status?.limitations.length ?? 0) > 0 && (
        <Card index={8} className="mt-5">
          <CardHeader title="Engine limitations" subtitle="Honest constraints on training and persistence" eyebrow="Quality" />
          <ul className="mt-4 space-y-2">
            {status?.limitations.map((line, index) => (
              <li key={index} className="flex items-start gap-2 text-2xs leading-relaxed text-ink-muted">
                <AlertCircle size={12} className="mt-0.5 shrink-0 text-brand" /> {line}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
