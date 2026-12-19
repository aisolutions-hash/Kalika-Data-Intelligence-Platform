import { NetworkPreview } from '@/components/charts/NetworkPreview';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { Card } from '@/components/ui/Card';
import { DataBoundary } from '@/components/ui/DataBoundary';
import { StatusBadge } from '@/components/ui/Badge';
import { Stat } from '@/components/ui/Stat';
import { timelineOption } from '@/lib/chart-options';
import type { GraphEdge, GraphNode, TimePoint } from '@/types';
import { WidgetHeader } from './WidgetMenu';
import type { WidgetProps } from './types';

const EMPTY_MESSAGE = 'Graph metrics appear once the temporal graph is built from real extracted data.';

export function TemporalGraphWidget({
  graph,
  graphState = 'unavailable',
  graphError,
  onGraphRetry,
  graphPreview,
  graphTimeline,
  index,
}: WidgetProps) {
  const nodes: GraphNode[] = (graphPreview?.nodes ?? []).map((node) => ({
    id: node.id,
    label: node.name,
    group: node.entity_type,
  }));
  const edges: GraphEdge[] = (graphPreview?.edges ?? []).map((edge) => ({
    source: edge.source,
    target: edge.target,
    weight: edge.confidence,
  }));
  const points: TimePoint[] = (graphTimeline ?? []).map((point) => ({
    date: point.date,
    value: point.relationships_created,
  }));
  const option = points.length > 0 ? timelineOption(points) : null;
  const events = Number(graph?.temporal_coverage.timestamped_relationships ?? 0);

  return (
    <Card index={index} className="md:col-span-1 lg:col-span-2 xl:col-span-5">
      <WidgetHeader
        widgetName="Temporal Graph Insights"
        description="Entity network and file-timestamped relationship activity from real data."
        eyebrow="Graph analytics"
        subtitle="Entities, relationships and events over time"
        action={
          <StatusBadge tone={graphState === 'ready' ? 'positive' : 'neutral'}>
            {graphState === 'ready' ? 'Graph built' : graphState === 'error' ? 'Error' : 'Not started'}
          </StatusBadge>
        }
        onRefresh={onGraphRetry}
      />

      <div className="mt-5 flex flex-1 flex-col">
        <DataBoundary
          state={graphState}
          variant="stat"
          pattern="nodes"
          caption="Graph · awaiting build"
          message={EMPTY_MESSAGE}
          error={graphError}
          onRetry={onGraphRetry}
        >
          {graph && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Total entities" value={graph.entity_count} />
                <Stat label="Relationships" value={graph.relationship_count} />
                <Stat label="Timestamped rels" value={events} />
              </div>

              <div className="mt-5 flex items-center justify-between">
                <p className="caps-label">Entity network</p>
                <span className="text-2xs text-ink-faint">Bounded preview · drag to explore</span>
              </div>
              <div className="mt-2 rounded-xl border border-line bg-canvas/50">
                <NetworkPreview nodes={nodes} edges={edges} state={graphState} height="160px" />
              </div>

              <div className="mt-4 flex items-center justify-between">
                <p className="caps-label">Relationship creation</p>
                <span className="text-2xs text-ink-faint">File metadata dates</span>
              </div>
              <ChartFrame
                state={option ? 'ready' : 'unavailable'}
                option={option}
                ariaLabel="Relationship creation over file-metadata dates"
                height="110px"
                compact
                pattern="lines"
                emptyMessage="No timestamped relationships available."
              />
            </>
          )}
        </DataBoundary>
      </div>
    </Card>
  );
}
