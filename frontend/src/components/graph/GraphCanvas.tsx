import type { Core, NodeSingular, EdgeSingular } from 'cytoscape';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import type { GraphNetwork } from '@/types';

const TYPE_COLORS: Record<string, string> = {
  File: '#4F5BD5',
  Folder: '#F59E0B',
  Format: '#8B5CF6',
  Field: '#14B8A6',
  Table: '#3B82F6',
  ArchiveMember: '#EC4899',
};

const EDGE_COLORS: Record<string, string> = {
  contained_in: '#A9B6D6',
  child_of: '#C8B48A',
  of_format: '#BCA9EA',
  has_field: '#8FD3CA',
  has_table: '#A9C6F5',
  contains_member: '#EFAACB',
};

interface GraphCanvasProps {
  network: GraphNetwork | null;
  loading?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  height?: string;
}

/** Interactive Cytoscape canvas — real nodes/edges only, bounded by API limits. */
export function GraphCanvas({ network, loading, selectedId, onSelect, height = '460px' }: GraphCanvasProps) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<Core | null>(null);

  useEffect(() => {
    if (!container.current || !network || network.nodes.length === 0) return;
    let cancelled = false;
    import('cytoscape').then(({ default: cytoscape }) => {
      if (cancelled || !container.current) return;
      const cy = cytoscape({
        container: container.current,
        elements: [
          ...network.nodes.map((node) => ({
            data: {
              id: node.id,
              label: node.name.length > 22 ? `${node.name.slice(0, 21)}…` : node.name,
              fullLabel: node.name,
              entity_type: node.entity_type,
              degree: node.degree,
            },
          })),
          ...network.edges.map((edge) => ({
            data: {
              id: edge.id,
              source: edge.source,
              target: edge.target,
              rel_type: edge.relationship_type,
              static: edge.event_timestamp ? 'no' : 'yes',
              confidence: edge.confidence,
            },
          })),
        ],
        style: [
          {
            selector: 'node',
            style: {
              'background-color': (ele: NodeSingular) => TYPE_COLORS[ele.data('entity_type')] ?? '#94A3B8',
              width: (ele: NodeSingular) => Math.min(46, 14 + Number(ele.data('degree') || 0) * 0.4),
              height: (ele: NodeSingular) => Math.min(46, 14 + Number(ele.data('degree') || 0) * 0.4),
              'border-width': 2,
              'border-color': '#FFFFFF',
              label: 'data(label)',
              'font-size': 9,
              'font-family': 'Inter, sans-serif',
              color: '#6C7893',
              'text-valign': 'bottom',
              'text-margin-y': 5,
              'text-wrap': 'none',
            },
          },
          {
            selector: 'edge',
            style: {
              width: 1.3,
              'line-color': (ele: EdgeSingular) => EDGE_COLORS[ele.data('rel_type')] ?? '#C9D2E4',
              'target-arrow-color': (ele: EdgeSingular) => EDGE_COLORS[ele.data('rel_type')] ?? '#C9D2E4',
              'target-arrow-shape': 'triangle',
              'arrow-scale': 0.7,
              'curve-style': 'bezier',
              'line-style': (ele: EdgeSingular) => (ele.data('static') === 'yes' ? 'dashed' : 'solid'),
              opacity: 0.8,
            },
          },
          { selector: 'node.faded, edge.faded', style: { opacity: 0.12 } },
          { selector: 'node:selected', style: { 'border-width': 4, 'border-color': '#111A2E' } },
        ],
        layout: network.nodes.length > 120
          ? { name: 'grid', animate: false, padding: 20 }
          : { name: 'cose', animate: false, padding: 20, nodeRepulsion: () => 12000 },
        minZoom: 0.2,
        maxZoom: 3,
        wheelSensitivity: 0.25,
        userPanningEnabled: true,
        userZoomingEnabled: true,
        boxSelectionEnabled: false,
      });
      cy.on('tap', 'node', (event) => onSelect?.(event.target.id()));
      cy.on('tap', (event) => {
        if (event.target === cy) onSelect?.(null);
      });
      instance.current = cy;
    });
    return () => {
      cancelled = true;
      instance.current?.destroy();
      instance.current = null;
    };
  }, [network, onSelect]);

  // Selection highlighting without rebuilding the graph.
  useEffect(() => {
    const cy = instance.current;
    if (!cy) return;
    cy.elements().removeClass('faded');
    if (!selectedId) return;
    const node = cy.getElementById(selectedId);
    if (node.empty()) return;
    const neighbourhood = node.closedNeighborhood();
    cy.elements().difference(neighbourhood).addClass('faded');
  }, [selectedId, network]);

  const zoom = (delta: number) => {
    const cy = instance.current;
    if (cy) cy.zoom({ level: Math.max(0.2, Math.min(3, cy.zoom() + delta)), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  };

  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-canvas/50" style={{ height }}>
      {loading ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          <Skeleton className="h-24 w-24 rounded-full" />
          <Skeleton className="h-3 w-40" />
        </div>
      ) : !network || network.nodes.length === 0 ? (
        <EmptyState
          title="No graph elements"
          description="No entities match the current filters. Widen the date range or clear the search."
          pattern="nodes"
          caption="Graph · empty"
        />
      ) : (
        <>
          <div ref={container} className="h-full w-full" aria-label="Interactive temporal graph canvas" />
          <div className="absolute bottom-3 right-3 flex gap-1.5">
            <Button variant="icon" aria-label="Zoom in" onClick={() => zoom(0.3)} className="h-8 w-8 border border-line bg-surface"><Plus size={13} /></Button>
            <Button variant="icon" aria-label="Zoom out" onClick={() => zoom(-0.3)} className="h-8 w-8 border border-line bg-surface"><Minus size={13} /></Button>
            <Button variant="icon" aria-label="Fit graph" onClick={() => instance.current?.fit(undefined, 24)} className="h-8 w-8 border border-line bg-surface"><Maximize2 size={13} /></Button>
          </div>
          <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
            <span className="pointer-events-none rounded-lg border border-line bg-surface/90 px-2.5 py-1.5 text-2xs text-ink-muted">
              {network.nodes.length} nodes · {network.edges.length} edges{network.truncated ? ' · limited' : ''}
            </span>
            <select
              value={selectedId ?? ''}
              onChange={(event) => onSelect?.(event.target.value || null)}
              aria-label="Select entity"
              className="max-w-[180px] rounded-control border border-line bg-surface/95 px-2 py-1.5 text-2xs text-ink-soft"
            >
              <option value="">Select entity…</option>
              {network.nodes.map((node) => (
                <option key={node.id} value={node.id}>{node.name.slice(0, 32)}</option>
              ))}
            </select>
          </div>
        </>
      )}
    </div>
  );
}

export const GRAPH_TYPE_COLORS = TYPE_COLORS;
