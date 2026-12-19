import { Check, Compass, Info, Layers, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useRL } from '@/context/RLContext';
import { api } from '@/services/api';
import { formatNumber } from '@/lib/utils';
import type { RLRecommendation } from '@/types';

function SourceBadge({ source }: { source: string }) {
  return (
    <StatusBadge tone={source === 'rl_recommendation' ? 'brand' : source === 'actual_data' ? 'positive' : 'neutral'}>
      {source.replace(/_/g, ' ')}
    </StatusBadge>
  );
}

function RecommendationItem({
  item,
  feedback,
  canFeedback,
  onFeedback,
}: {
  item: RLRecommendation;
  feedback?: string;
  canFeedback: boolean;
  onFeedback: (id: string, rating: string) => void;
}) {
  return (
    <div className="rounded-xl border border-line bg-canvas/50 px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-xs font-semibold text-ink">{item.title}</p>
        <SourceBadge source={item.source} />
      </div>
      <p className="mt-1.5 text-2xs leading-relaxed text-ink-muted">{item.detail}</p>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="text-2xs text-ink-faint">Score</span>
        <ProgressBar value={Math.min(100, item.score * 100)} className="h-1 flex-1" />
        <span className="text-2xs font-semibold tabular-nums text-ink">{formatNumber(item.score, 3)}</span>
      </div>
      {Object.keys(item.evidence).length > 0 && (
        <p className="mt-2 truncate text-2xs text-ink-faint" title={JSON.stringify(item.evidence)}>
          Evidence: {Object.entries(item.evidence).slice(0, 4).map(([k, v]) => `${k}=${String(v)}`).join(' · ')}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <StatusBadge tone="neutral">Advisory · {item.action.replace(/_/g, ' ')}</StatusBadge>
        {canFeedback && (
          <>
            <button type="button" onClick={() => onFeedback(item.id, 'helpful')}
              className={feedback === 'helpful' ? 'inline-flex items-center gap-1 text-2xs font-medium text-positive' : 'inline-flex items-center gap-1 text-2xs text-ink-faint hover:text-positive'}>
              <ThumbsUp size={11} /> Helpful
            </button>
            <button type="button" onClick={() => onFeedback(item.id, 'not_helpful')}
              className={feedback === 'not_helpful' ? 'inline-flex items-center gap-1 text-2xs font-medium text-negative' : 'inline-flex items-center gap-1 text-2xs text-ink-faint hover:text-negative'}>
              <ThumbsDown size={11} /> Not helpful
            </button>
            <button type="button" onClick={() => onFeedback(item.id, 'applied')}
              className={feedback === 'applied' ? 'inline-flex items-center gap-1 text-2xs font-medium text-brand' : 'inline-flex items-center gap-1 text-2xs text-ink-faint hover:text-brand'}>
              <Check size={11} /> Applied
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function RecommendationCard({
  title,
  subtitle,
  eyebrow,
  items,
  icon,
  feedback,
  canFeedback,
  onFeedback,
  index,
}: {
  title: string;
  subtitle: string;
  eyebrow: string;
  items: RLRecommendation[];
  icon?: ReactNode;
  feedback: Record<string, string>;
  canFeedback: boolean;
  onFeedback: (id: string, rating: string) => void;
  index: number;
}) {
  return (
    <Card index={index}>
      <CardHeader title={title} subtitle={subtitle} eyebrow={eyebrow} action={<span className="text-brand">{icon}</span>} />
      <div className="mt-4 space-y-2">
        {items.length > 0 ? items.slice(0, 8).map((item) => (
          <RecommendationItem key={item.id} item={item} feedback={feedback[item.id]} canFeedback={canFeedback} onFeedback={onFeedback} />
        )) : (
          <EmptyState title="No recommendations" description="Nothing available yet for this category." compact pattern="lines" caption="RL · empty" />
        )}
      </div>
    </Card>
  );
}

export function RecommendationsPage() {
  const { hasMinRole } = useAuth();
  const canFeedback = hasMinRole('analyst');
  const { state, recommendations, status, error, refresh } = useRL();
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const onFeedback = async (id: string, rating: string) => {
    setFeedback((current) => ({ ...current, [id]: rating }));
    try {
      await api.submitRLFeedback(id, rating);
    } catch {
      setFeedbackError('Feedback could not be recorded.');
    }
  };

  const rec = recommendations;

  return (
    <>
      <DashboardHeader
        title="Recommendations"
        subtitle="Advisory next actions, graph exploration and processing priorities from real metrics."
        showControls={false}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-line bg-surface/70 px-4 py-3">
        <Info size={15} className="mt-0.5 shrink-0 text-brand" />
        <p className="text-2xs leading-relaxed text-ink-muted">
          <span className="font-semibold text-ink-soft">Advisory only.</span>{' '}
          Recommendations are computed metrics or RL policy preferences — never business conclusions.
          No automatic GCS modification, entity merge or processing run is triggered.
          {rec?.model_version ? ` Policy: ${rec.model_version}.` : ' No trained policy loaded; computed decision utilities are used.'}
        </p>
      </div>

      {state === 'error' && (
        <div className="mt-4 rounded-xl border border-negative/25 bg-negative-soft/60 px-4 py-3 text-2xs text-ink-soft">
          {error} <button type="button" onClick={refresh} className="ml-2 font-medium text-brand">Retry</button>
        </div>
      )}
      {feedbackError && <p className="mt-3 text-2xs text-negative">{feedbackError}</p>}

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <RecommendationCard
          title="Recommended next actions" subtitle={`${rec?.next_actions.length ?? 0} actions · ${status?.algorithm ?? 'PPO'}`}
          eyebrow="Decision intelligence" items={rec?.next_actions ?? []} icon={<Sparkles size={15} />}
          feedback={feedback} canFeedback={canFeedback} onFeedback={onFeedback} index={0}
        />
        <RecommendationCard
          title="Graph exploration" subtitle="Entities ranked by computed PageRank" eyebrow="Graph Intelligence"
          items={rec?.recommended_entities ?? []} icon={<Compass size={15} />}
          feedback={feedback} canFeedback={canFeedback} onFeedback={onFeedback} index={1}
        />
        <RecommendationCard
          title="Processing priorities" subtitle="Real GCS files without a successful processing record" eyebrow="Pipeline"
          items={rec?.processing_priorities ?? []} icon={<Layers size={15} />}
          feedback={feedback} canFeedback={canFeedback} onFeedback={onFeedback} index={2}
        />
        <RecommendationCard
          title="Data quality insights" subtitle="Derived from actual extraction runs" eyebrow="Quality"
          items={rec?.quality_insights ?? []} icon={<Check size={15} />}
          feedback={feedback} canFeedback={canFeedback} onFeedback={onFeedback} index={3}
        />
        <RecommendationCard
          title="Incomplete metadata" subtitle="Real metadata coverage gaps" eyebrow="Coverage"
          items={rec?.incomplete_metadata ?? []} feedback={feedback} canFeedback={canFeedback} onFeedback={onFeedback} index={4}
        />
        <RecommendationCard
          title="Potential structural observations" subtitle="Computed structural facts, not anomaly judgments" eyebrow="Graph structure"
          items={rec?.structural_anomalies ?? []} feedback={feedback} canFeedback={canFeedback} onFeedback={onFeedback} index={5}
        />
      </div>

      {(rec?.limitations.length ?? 0) > 0 && (
        <Card index={6} className="mt-5">
          <CardHeader title="Limitations" subtitle="Honest constraints on recommendations" eyebrow="Quality" />
          <ul className="mt-4 space-y-2">
            {rec?.limitations.map((line, index) => (
              <li key={index} className="flex items-start gap-2 text-2xs leading-relaxed text-ink-muted">
                <Info size={12} className="mt-0.5 shrink-0 text-brand" /> {line}
              </li>
            ))}
          </ul>
          <Button className="mt-4" onClick={refresh}><Sparkles size={12} /> Refresh recommendations</Button>
        </Card>
      )}
    </>
  );
}
