import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Database,
  FileSearch,
  Info,
  Lightbulb,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { barOption, CHART_COLORS } from '@/lib/chart-options';
import { formatNumber, formatTimestamp } from '@/lib/utils';
import { api, ApiError } from '@/services/api';
import type { BusinessKPIsResponse, DataState, XAIOverview } from '@/types';

export function ExplainabilityPage() {
  const [xai, setXai] = useState<XAIOverview | null>(null);
  const [kpis, setKpis] = useState<BusinessKPIsResponse | null>(null);
  const [state, setState] = useState<DataState>('loading');
  const [kpiLoading, setKpiLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedAction, setSelectedAction] = useState<string>('');
  const [selectedRecId, setSelectedRecId] = useState<string>('');
  const [tick, setTick] = useState(0);

  const load = useCallback((forceKpi = false) => {
    let active = true;
    setState('loading');
    setError(null);
    api
      .getXAIOverview()
      .then((res) => {
        if (!active) return;
        setXai(res);
        setSelectedAction((prev) => prev || res.action_explanations[0]?.action || '');
        setSelectedRecId((prev) => prev || res.recommendation_explanations[0]?.id || '');
        setState('ready');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(cause instanceof ApiError ? cause.message : 'Unable to load XAI explanations.');
      });

    setKpiLoading(true);
    api
      .getBusinessKPIs(forceKpi)
      .then((res) => {
        if (active) setKpis(res);
      })
      .catch(() => {
        if (active) setKpis(null);
      })
      .finally(() => {
        if (active) setKpiLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => load(tick > 0), [load, tick]);

  const featureChartOption = useMemo(() => {
    if (!xai || xai.features.length === 0) return null;
    const top = xai.features.slice(0, 10);
    return barOption(
      top.map((f) => f.label),
      top.map((f) => Number(f.importance.toFixed(4))),
    );
  }, [xai]);

  const activeAction = useMemo(
    () => xai?.action_explanations.find((a) => a.action === selectedAction) ?? xai?.action_explanations[0] ?? null,
    [xai, selectedAction],
  );

  const activeRec = useMemo(
    () =>
      xai?.recommendation_explanations.find((r) => r.id === selectedRecId) ??
      xai?.recommendation_explanations[0] ??
      null,
    [xai, selectedRecId],
  );

  const contributionOption = useMemo(() => {
    if (!activeAction) return null;
    const ppo = activeAction.ppo_factors;
    if (ppo.length > 0) {
      return {
        tooltip: { trigger: 'axis' as const },
        grid: { left: 10, right: 16, top: 14, bottom: 8, containLabel: true },
        xAxis: {
          type: 'category' as const,
          data: ppo.map((f) => f.label.slice(0, 18)),
          axisLabel: { color: '#64748B', fontSize: 10, rotate: 20 },
        },
        yAxis: {
          type: 'value' as const,
          axisLabel: { color: '#64748B', fontSize: 10 },
          splitLine: { lineStyle: { color: '#E9EDF4' } },
        },
        series: [
          {
            name: 'Signed contribution',
            type: 'bar' as const,
            data: ppo.map((f) => ({
              value: f.signed_contribution,
              itemStyle: {
                color: f.signed_contribution >= 0 ? CHART_COLORS[0] : '#E05252',
                borderRadius: [4, 4, 0, 0],
              },
            })),
          },
        ],
      };
    }
    const util = activeAction.utility_factors;
    if (util.length === 0) return null;
    return barOption(
      util.map((f) => f.label),
      util.map((f) => f.contribution),
    );
  }, [activeAction]);

  return (
    <>
      <DashboardHeader
        title="Explainability (XAI)"
        subtitle="Model-appropriate PPO policy sensitivity, exact utility math, recommendation traceability and audited business KPI formulas."
        showControls={false}
      />

      <Card className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-sky text-brand">
              <Lightbulb size={18} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-ink">
                  {xai?.model.algorithm ?? 'PPO (MlpPolicy)'}
                </p>
                <StatusBadge tone={xai?.model.ppo_available ? 'positive' : 'caution'}>
                  {xai?.model.ppo_available
                    ? `Checkpoint: ${xai.model.model_version ?? 'loaded'}`
                    : 'Utility Fallback (No PPO loaded)'}
                </StatusBadge>
                <StatusBadge tone="brand">Advisory Only</StatusBadge>
              </div>
              <p className="mt-1 text-2xs text-ink-muted">
                Active methods: {xai?.methods.active.join(', ') || '—'}
                {xai?.model.policy_entropy !== null && xai?.model.policy_entropy !== undefined && (
                  <> · Policy entropy H(P) = <strong>{xai.model.policy_entropy}</strong> · State value V(s) = <strong>{xai.model.state_value}</strong></>
                )}
              </p>
            </div>
          </div>
          <Button onClick={() => setTick((t) => t + 1)} disabled={state === 'loading'}>
            <RefreshCw size={13} className={state === 'loading' ? 'animate-spin' : ''} /> Refresh XAI
          </Button>
        </div>

        {xai && xai.methods.unavailable.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-line-soft pt-3">
            {xai.methods.unavailable.map((item) => (
              <div key={item.method} className="flex items-start gap-2 text-2xs text-ink-muted">
                <Info size={13} className="mt-0.5 shrink-0 text-caution" />
                <span>
                  <strong className="text-ink-soft">{item.method} (Unavailable):</strong> {item.reason}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-negative/25 bg-negative-soft/60 px-4 py-3 text-xs text-negative">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {state === 'loading' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card><Skeleton className="h-64 w-full" /></Card>
          <Card><Skeleton className="h-64 w-full" /></Card>
        </div>
      ) : xai && (
        <>
          {/* 1. Feature Importance */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Card className="xl:col-span-5">
              <CardHeader
                title="Global Feature Importance"
                subtitle={
                  xai.model.ppo_available
                    ? 'Max |ΔP(a|s)/Δf| across 5 actions via finite-difference perturbation'
                    : 'Derived from exact action_utility() feature weights'
                }
                eyebrow="RL Model Features"
                action={<StatusBadge tone="brand">{xai.features.length} features</StatusBadge>}
              />
              <div className="mt-4">
                <ChartFrame
                  state={featureChartOption ? 'ready' : 'unavailable'}
                  option={featureChartOption}
                  ariaLabel="Global RL feature importance"
                  height="280px"
                  pattern="bars"
                  emptyMessage="Feature importance unavailable."
                />
              </div>
            </Card>

            <Card className="xl:col-span-7">
              <CardHeader
                title="Ranked Observation Features & Actual Values"
                subtitle="12-dimensional normalized RLStateSummary fed to PPO / utility"
                eyebrow="Feature Audit"
              />
              <div className="mt-4 max-h-[300px] overflow-auto rounded-xl border border-line">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-canvas text-2xs uppercase tracking-wider text-ink-faint">
                    <tr>
                      <th className="border-b border-line px-3 py-2">Feature</th>
                      <th className="border-b border-line px-3 py-2">Raw</th>
                      <th className="border-b border-line px-3 py-2">Norm [0,1]</th>
                      <th className="border-b border-line px-3 py-2">Importance</th>
                      <th className="border-b border-line px-3 py-2">Formula / Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {xai.features.map((f) => (
                      <tr key={f.key} className="hover:bg-canvas/60">
                        <td className="px-3 py-2">
                          <p className="font-medium text-ink">{f.label}</p>
                          {f.env_note && <p className="text-2xs text-caution">{f.env_note}</p>}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-ink-soft">{formatNumber(f.raw_value, 4)}</td>
                        <td className="px-3 py-2 tabular-nums text-ink-soft">{formatNumber(f.normalized_value, 4)}</td>
                        <td className="px-3 py-2 font-semibold tabular-nums text-brand">{formatNumber(f.importance, 4)}</td>
                        <td className="px-3 py-2 text-2xs text-ink-muted">
                          <code>{f.formula}</code>
                          <span className="block text-ink-faint">{f.source}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* 2. Prediction / Action-Level Explanation */}
          <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Card className="xl:col-span-6">
              <CardHeader
                title="Action-Level Policy & Utility Explanation"
                subtitle="Select an advisory RL action to inspect positive and negative feature contributions"
                eyebrow="Prediction Explanation"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {xai.action_explanations.map((item) => (
                  <button
                    key={item.action}
                    type="button"
                    onClick={() => setSelectedAction(item.action)}
                    className={`rounded-full px-3 py-1.5 text-2xs font-medium transition-colors ${
                      activeAction?.action === item.action
                        ? 'bg-ink text-white'
                        : 'border border-line bg-surface text-ink-muted hover:bg-line-soft'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {activeAction && (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-line bg-canvas/70 p-3">
                      <p className="caps-label">PPO Probability</p>
                      <p className="mt-1 text-base font-semibold tabular-nums text-ink">
                        {activeAction.ppo_probability !== null
                          ? `${formatNumber(activeAction.ppo_probability * 100, 2)}%`
                          : 'Unavailable'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas/70 p-3">
                      <p className="caps-label">Utility Score</p>
                      <p className="mt-1 text-base font-semibold tabular-nums text-ink">
                        {formatNumber(activeAction.utility_score, 4)}
                      </p>
                    </div>
                    <div className="col-span-2 rounded-xl border border-line bg-canvas/70 p-3 sm:col-span-1">
                      <p className="caps-label">Utility Formula</p>
                      <p className="mt-1 truncate text-2xs text-ink-muted" title={activeAction.utility_formula}>
                        <code>{activeAction.utility_formula}</code>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <ChartFrame
                      state={contributionOption ? 'ready' : 'unavailable'}
                      option={contributionOption}
                      ariaLabel="Action feature contribution chart"
                      height="210px"
                      pattern="bars"
                      emptyMessage="No factor contributions available."
                    />
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {(activeAction.ppo_factors.length > 0 ? activeAction.ppo_factors.slice(0, 5) : activeAction.utility_factors).map((f, i) => {
                      const val = 'signed_contribution' in f ? f.signed_contribution : f.contribution;
                      return (
                        <div key={i} className="flex items-center justify-between rounded-lg border border-line-soft bg-canvas/50 px-3 py-1.5 text-2xs">
                          <span className="font-medium text-ink-soft">{f.label}</span>
                          <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${val >= 0 ? 'text-positive' : 'text-negative'}`}>
                            {val >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                            {val >= 0 ? `+${val}` : val}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </Card>

            {/* 3. Recommendation Traceability */}
            <Card className="xl:col-span-6">
              <CardHeader
                title="Recommendation Traceability & Evidence"
                subtitle="Audit why each recommendation was surfaced and which GCS objects back it"
                eyebrow="Data Traceability"
                action={<FileSearch size={15} className="text-brand" />}
              />
              {xai.recommendation_explanations.length === 0 ? (
                <EmptyState
                  title="No recommendations to trace"
                  description="Recommendations appear once GCS inventory and graph state are available."
                />
              ) : (
                <>
                  <select
                    aria-label="Select recommendation to explain"
                    value={activeRec?.id ?? ''}
                    onChange={(e) => setSelectedRecId(e.target.value)}
                    className="mt-3 w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink"
                  >
                    {xai.recommendation_explanations.map((r) => (
                      <option key={r.id} value={r.id}>
                        [{r.group}] {r.title} (score {r.score})
                      </option>
                    ))}
                  </select>

                  {activeRec && (
                    <div className="mt-4 space-y-3">
                      <div className="rounded-xl border border-line bg-canvas/60 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-ink">{activeRec.title}</p>
                          <StatusBadge tone={activeRec.source === 'rl_recommendation' ? 'brand' : 'neutral'}>
                            {activeRec.source.replace(/_/g, ' ')}
                          </StatusBadge>
                        </div>
                        <p className="mt-1.5 text-2xs leading-relaxed text-ink-muted">{activeRec.detail}</p>
                      </div>

                      <div className="rounded-xl border border-line bg-surface p-3.5 text-2xs">
                        <p className="caps-label mb-2">Audit Trail</p>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          <span>Bucket: <code>gs://{activeRec.traceability.bucket}</code></span>
                          <span>Graph signature: <code>{activeRec.traceability.graph_signature}</code></span>
                          <span>Timestamp kind: <code>{activeRec.traceability.timestamp_kind}</code></span>
                          <span>Action: <code>{activeRec.action}</code></span>
                        </div>
                        {activeRec.traceability.source_refs.length > 0 && (
                          <div className="mt-2 border-t border-line-soft pt-2">
                            <span className="text-ink-faint">Source GCS refs: </span>
                            <span className="text-ink-soft">{activeRec.traceability.source_refs.join(', ')}</span>
                          </div>
                        )}
                        {Object.keys(activeRec.evidence).length > 0 && (
                          <div className="mt-2 border-t border-line-soft pt-2 text-ink-faint">
                            Evidence: {Object.entries(activeRec.evidence).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </Card>
          </div>

          {/* 4. Business Data Explainability */}
          <Card className="mt-5">
            <CardHeader
              title="Business Data Explainability (Actual GCS Datasets)"
              subtitle="Verified Kalika KPIs with exact calculation formulas, GCS paths, worksheets, columns and record freshness — separate from RL policy"
              eyebrow="Business Audit"
              action={<Database size={15} className="text-brand" />}
            />

            {kpiLoading ? (
              <Skeleton className="mt-4 h-44 w-full" />
            ) : !kpis || kpis.status === 'unavailable' ? (
              <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-ink-muted">
                {kpis?.error ?? 'GCS business KPI audit is unavailable (check GCS connection).'}
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {kpis.kpis.map((kpi) => (
                  <div key={kpi.id} className="rounded-xl border border-line bg-canvas/50 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="caps-label">{kpi.category}</p>
                        <p className="mt-0.5 text-xs font-semibold text-ink">{kpi.name}</p>
                      </div>
                      <StatusBadge tone={kpi.status === 'available' ? 'positive' : 'caution'}>
                        {kpi.status === 'available' ? 'Actual Business Data' : 'Unavailable'}
                      </StatusBadge>
                    </div>
                    <p className="mt-2 text-base font-semibold text-ink">{kpi.formatted_value}</p>
                    <p className="mt-2 text-2xs text-ink-muted">
                      <strong>Formula:</strong> <code>{kpi.formula}</code>
                    </p>
                    <p className="mt-1 text-2xs text-ink-muted">
                      <strong>Source:</strong> <code>{kpi.source_file}</code> · {kpi.sheet_or_table}
                    </p>
                    {kpi.source_columns.length > 0 && (
                      <p className="mt-1 text-2xs text-ink-faint">
                        <strong>Columns:</strong> {kpi.source_columns.join(', ')} ({kpi.record_count} records)
                      </p>
                    )}
                    {kpi.sample_ids.length > 0 && (
                      <p className="mt-1 text-2xs text-ink-faint">
                        <strong>Sample IDs:</strong> {kpi.sample_ids.join(', ')}
                      </p>
                    )}
                    <p className="mt-1 text-2xs text-ink-faint">
                      <strong>Freshness:</strong> {formatTimestamp(kpi.freshness)} · {kpi.notes}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-2xs text-ink-muted">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand" />
            <ul className="list-disc space-y-1 pl-4">
              {xai.limitations.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}
