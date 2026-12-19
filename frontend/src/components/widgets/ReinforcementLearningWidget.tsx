import { ChartFrame } from '@/components/charts/ChartFrame';
import { Card } from '@/components/ui/Card';
import { DataBoundary } from '@/components/ui/DataBoundary';
import { StatusBadge } from '@/components/ui/Badge';
import { Stat } from '@/components/ui/Stat';
import { lineOption } from '@/lib/chart-options';
import { formatNumber } from '@/lib/utils';
import type { TimePoint } from '@/types';
import { WidgetHeader } from './WidgetMenu';
import type { WidgetProps } from './types';

const EMPTY_MESSAGE =
  'Complete a seeded training run to see real episode rewards. No simulated values are shown.';

export function ReinforcementLearningWidget({
  rlStatus,
  rlEvaluation,
  rlHistory,
  rlState = 'unavailable',
  rlError,
  onRLRetry,
  index,
}: WidgetProps) {
  const history = rlHistory?.items ?? [];
  const latest = history.find((run) => run.status === 'completed') ?? null;
  const rewards: TimePoint[] = (latest?.episode_rewards ?? []).map((value, runIndex) => ({
    date: `E${runIndex + 1}`,
    value,
  }));
  const option = rewards.length > 0 ? lineOption([{ name: 'Episode reward', points: rewards }]) : null;
  const algorithms = rlStatus?.action_space ?? [];

  return (
    <Card index={index} className="md:col-span-1 lg:col-span-2 xl:col-span-4">
      <WidgetHeader
        widgetName="Reinforcement Learning"
        description="Advisory PPO engine trained on real graph and processing metrics."
        eyebrow="Model training"
        subtitle="Training status and model performance"
        action={
          <StatusBadge tone={rlStatus?.training_status === 'training' ? 'brand' : rlStatus?.available ? 'positive' : 'neutral'} pulse={rlStatus?.training_status === 'training'}>
            {rlStatus?.training_status ?? 'Not configured'}
          </StatusBadge>
        }
        onRefresh={onRLRetry}
      />

      <div className="mt-6 flex flex-1 flex-col">
        <DataBoundary
          state={rlState}
          variant="stat"
          pattern="lines"
          caption="RL · awaiting training"
          message={EMPTY_MESSAGE}
          error={rlError}
          onRetry={onRLRetry}
        >
          {rlStatus && rlEvaluation && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Training runs" value={rlStatus.training_runs} />
                <Stat label="Evaluated episodes" value={rlStatus.episodes_completed} />
                <Stat label="Mean reward" value={rlEvaluation.average_reward} decimals={3} />
              </div>

              <div className="mt-5 flex items-center justify-between">
                <p className="caps-label">Episode rewards</p>
                <span className="text-2xs text-ink-faint">Latest model</span>
              </div>
              <ChartFrame
                state={option ? 'ready' : 'unavailable'}
                option={option}
                ariaLabel="Episode rewards by evaluation episode"
                height="150px"
                pattern="lines"
                emptyMessage={EMPTY_MESSAGE}
              />

              <div className="mt-4 flex flex-wrap gap-1.5">
                <span className="rounded-full border border-line bg-canvas px-2.5 py-1 text-2xs font-medium text-ink-muted">
                  {rlStatus.algorithm}
                </span>
                <span className="rounded-full border border-line bg-canvas px-2.5 py-1 text-2xs font-medium text-ink-muted">
                  {formatNumber(algorithms.length)} actions
                </span>
                <span className="rounded-full border border-line bg-canvas px-2.5 py-1 text-2xs font-medium text-ink-muted">
                  {rlStatus.persistence}
                </span>
              </div>
              {rlEvaluation.model_version && (
                <p className="mt-3 text-2xs text-ink-faint">Model version: {rlEvaluation.model_version}</p>
              )}
            </>
          )}
        </DataBoundary>
      </div>
    </Card>
  );
}
