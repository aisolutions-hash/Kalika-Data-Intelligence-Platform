import { CalendarRange, Info } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { formatNumber } from '@/lib/utils';
import type { GraphTimelinePoint } from '@/types';

interface Props {
  points: GraphTimelinePoint[];
  index: number;
  onIndexChange: (index: number) => void;
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (value: string) => void;
  onDateToChange?: (value: string) => void;
}

/** Timeline slider using only real file-metadata-based temporal points. */
export function GraphTimeline({ points, index, onIndexChange, dateFrom, dateTo, onDateFromChange, onDateToChange }: Props) {
  const safeIndex = points.length ? Math.min(Math.max(index, 0), points.length - 1) : 0;
  const current = points[safeIndex];
  const previous = safeIndex > 0 ? points[safeIndex - 1] : null;

  return (
    <Card>
      <CardHeader
        title="Graph timeline"
        subtitle="Entities and relationships active during the selected period"
        eyebrow="Temporal"
        action={<StatusBadge tone="neutral">{points.length} periods</StatusBadge>}
      />
      <div className="mt-5">
        {points.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-line-soft/40 px-4 py-6 text-center">
            <Info size={16} className="mx-auto mb-2 text-ink-faint" />
            <p className="text-xs font-semibold text-ink-soft">No temporal analytics available</p>
            <p className="mt-1.5 text-2xs leading-relaxed text-ink-faint">
              No timestamped relationships exist. Only GCS file metadata timestamps are used; business event dates are not inferred.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5 text-2xs text-ink-muted"><CalendarRange size={13} /> Date range</span>
              <input
                type="date"
                value={dateFrom ?? ''}
                onChange={(event) => onDateFromChange?.(event.target.value)}
                aria-label="Timeline start date"
                className="rounded-control border border-line bg-surface px-2.5 py-1.5 text-2xs text-ink-soft"
              />
              <span className="text-2xs text-ink-faint">to</span>
              <input
                type="date"
                value={dateTo ?? ''}
                onChange={(event) => onDateToChange?.(event.target.value)}
                aria-label="Timeline end date"
                className="rounded-control border border-line bg-surface px-2.5 py-1.5 text-2xs text-ink-soft"
              />
              <span className="text-2xs text-ink-faint">File metadata timestamps only</span>
            </div>

            <input
              type="range"
              min={0}
              max={points.length - 1}
              value={safeIndex}
              onChange={(event) => onIndexChange(Number(event.target.value))}
              aria-label="Timeline position"
              className="mt-5 w-full accent-brand"
            />
            <div className="mt-1 flex justify-between text-2xs text-ink-faint">
              <span>{points[0].date}</span>
              <span className="font-semibold text-brand">{current.date}</span>
              <span>{points[points.length - 1].date}</span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {[
                { label: 'Event count', value: current.relationships_created },
                { label: 'Entity count', value: current.entity_count },
                { label: 'Relationship count', value: current.relationship_count },
                { label: 'New entities', value: current.new_entities },
                { label: 'Relationship changes', value: previous ? current.relationships_created - previous.relationships_created : current.relationships_created },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-line bg-canvas/60 px-3 py-2.5">
                  <p className="caps-label">{item.label}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight text-ink">{formatNumber(item.value)}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3 text-2xs text-ink-faint">
              <span>Active entities on {current.date}: {formatNumber(current.active_entities)}</span>
              <span>Timestamp kind: {current.timestamp_kind}</span>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
