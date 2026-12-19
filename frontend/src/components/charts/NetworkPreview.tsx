import type { Core, NodeSingular } from 'cytoscape';
import { useEffect, useRef } from 'react';
import { DataBoundary } from '@/components/ui/DataBoundary';
import { CHART_COLORS } from '@/lib/chart-options';
import type { DataState, GraphEdge, GraphNode } from '@/types';

interface NetworkPreviewProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  state: DataState;
  height?: string;
}

/**
 * Cytoscape.js view for the temporal graph preview (loaded on demand).
 * Rendering only — graph algorithms and temporal analytics arrive in a later phase.
 */
export function NetworkPreview({ nodes, edges, state, height = '170px' }: NetworkPreviewProps) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<Core | null>(null);

  useEffect(() => {
    if (!container.current || nodes.length === 0) return;
    let cancelled = false;

    // Cytoscape is fetched only when real graph elements exist.
    import('cytoscape').then(({ default: cytoscape }) => {
      if (cancelled || !container.current) return;
      const groups = [...new Set(nodes.map((node) => node.group))];
      const chart = cytoscape({
        container: container.current,
        elements: [
          ...nodes.map((node) => ({ data: { id: node.id, label: node.label, group: node.group } })),
          ...edges.map((edge, index) => ({
            data: { id: `e${index}`, source: edge.source, target: edge.target, weight: edge.weight },
          })),
        ],
        style: [
          {
            selector: 'node',
            style: {
              'background-color': (ele: NodeSingular) =>
                CHART_COLORS[Math.max(0, groups.indexOf(ele.data('group'))) % CHART_COLORS.length],
              width: 14,
              height: 14,
              'border-width': 2,
              'border-color': '#FFFFFF',
              label: 'data(label)',
              'font-size': 8,
              'font-family': 'Inter, sans-serif',
              color: '#6C7893',
              'text-valign': 'bottom',
              'text-margin-y': 4,
            },
          },
          {
            selector: 'edge',
            style: {
              width: 1.2,
              'line-color': '#DCE3F0',
              'curve-style': 'bezier',
              opacity: 0.85,
            },
          },
        ],
        layout: { name: 'cose', animate: false, padding: 12, nodeRepulsion: () => 8000 },
        minZoom: 0.5,
        maxZoom: 2,
        userPanningEnabled: true,
        userZoomingEnabled: true,
      });
      instance.current = chart;
    });

    return () => {
      cancelled = true;
      instance.current?.destroy();
      instance.current = null;
    };
  }, [nodes, edges]);

  return (
    <div style={{ height }}>
      <DataBoundary
        state={nodes.length > 0 && state === 'ready' ? 'ready' : state === 'ready' ? 'unavailable' : state}
        variant="chart"
        compact
        pattern="nodes"
        className="h-full"
      >
        <div ref={container} className="h-full w-full" aria-label="Entity relationship preview" />
      </DataBoundary>
    </div>
  );
}
