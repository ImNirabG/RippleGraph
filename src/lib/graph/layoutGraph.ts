import dagre from '@dagrejs/dagre';
import type { FileMetrics, GraphEdge } from '@/lib/analyzer/types';

export const NODE_WIDTH = 236;
export const NODE_HEIGHT = 74;

export interface LayoutPosition {
  x: number;
  y: number;
}

/**
 * Computes a deterministic hierarchical left-to-right layout using @dagrejs/dagre.
 * Orphan files are arranged in a tidy bottom rail so they don't bloat the main DAG.
 */
export function computeDeterministicLayout(
  nodes: FileMetrics[],
  edges: GraphEdge[]
): Map<string, LayoutPosition> {
  const positions = new Map<string, LayoutPosition>();
  if (nodes.length === 0) return positions;

  const connectedNodes: FileMetrics[] = [];
  const orphanNodes: FileMetrics[] = [];

  for (const node of nodes) {
    if (node.isOrphan) {
      orphanNodes.push(node);
    } else {
      connectedNodes.push(node);
    }
  }

  let maxY = 0;

  if (connectedNodes.length > 0) {
    const dagreGraph = new dagre.graphlib.Graph();
    dagreGraph.setDefaultEdgeLabel(() => ({}));
    dagreGraph.setGraph({
      rankdir: 'LR',
      nodesep: 32,
      ranksep: 96,
      edgesep: 20,
      marginx: 48,
      marginy: 48,
      ranker: 'network-simplex',
    });

    const connectedSet = new Set(connectedNodes.map((n) => n.path));

    for (const node of connectedNodes) {
      dagreGraph.setNode(node.path, {
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      });
    }

    for (const edge of edges) {
      if (connectedSet.has(edge.source) && connectedSet.has(edge.target)) {
        dagreGraph.setEdge(edge.source, edge.target);
      }
    }

    dagre.layout(dagreGraph);

    for (const node of connectedNodes) {
      const pos = dagreGraph.node(node.path);
      const x = Math.round((pos?.x ?? 0) - NODE_WIDTH / 2);
      const y = Math.round((pos?.y ?? 0) - NODE_HEIGHT / 2);
      positions.set(node.path, { x, y });
      if (y + NODE_HEIGHT > maxY) {
        maxY = y + NODE_HEIGHT;
      }
    }
  }

  // Deterministic grid rail for orphan nodes beneath the main dependency graph
  if (orphanNodes.length > 0) {
    const cols = Math.max(4, Math.ceil(Math.sqrt(orphanNodes.length)));
    const startY = connectedNodes.length > 0 ? maxY + 112 : 48;
    const colGap = NODE_WIDTH + 24;
    const rowGap = NODE_HEIGHT + 20;

    orphanNodes.forEach((node, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      positions.set(node.path, {
        x: 48 + col * colGap,
        y: startY + row * rowGap,
      });
    });
  }

  return positions;
}
