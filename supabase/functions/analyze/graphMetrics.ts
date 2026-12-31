import path from 'node:path';
import { getSourceLanguage } from './importParser.ts';
import type {
  BlastRadiusEntry,
  CycleCluster,
  FileMetrics,
  GraphEdge,
  GraphPayload,
  PrRiskBreakdown,
} from './types.ts';

export interface RawEdge {
  source: string;
  target: string;
}

export interface BlastRadiusResult {
  directDependents: string[];
  transitiveDependents: BlastRadiusEntry[];
  upstreamDependencies: BlastRadiusEntry[];
}

export interface BuildGraphOptions {
  truncated?: boolean;
  totalSourceFilesDiscovered?: number;
  includedTests?: boolean;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Tarjan's Strongly Connected Components (SCC) algorithm.
 * Returns all true circular dependencies (SCCs with 2+ files) in deterministic sorted order.
 */
export function detectCyclesTarjan(
  nodes: string[],
  adjacency: Map<string, string[]>
): CycleCluster[] {
  const sortedNodes = [...nodes].sort();
  let currentIndex = 0;
  const indexMap = new Map<string, number>();
  const lowLinkMap = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const rawCycles: string[][] = [];

  function strongConnect(node: string): void {
    indexMap.set(node, currentIndex);
    lowLinkMap.set(node, currentIndex);
    currentIndex++;
    stack.push(node);
    onStack.add(node);

    const neighbors = [...(adjacency.get(node) ?? [])].sort();
    for (const neighbor of neighbors) {
      if (!indexMap.has(neighbor)) {
        strongConnect(neighbor);
        lowLinkMap.set(
          node,
          Math.min(lowLinkMap.get(node)!, lowLinkMap.get(neighbor)!)
        );
      } else if (onStack.has(neighbor)) {
        lowLinkMap.set(
          node,
          Math.min(lowLinkMap.get(node)!, indexMap.get(neighbor)!)
        );
      }
    }

    if (lowLinkMap.get(node) === indexMap.get(node)) {
      const component: string[] = [];
      while (stack.length > 0) {
        const w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
        if (w === node) break;
      }

      if (component.length > 1) {
        component.sort();
        rawCycles.push(component);
      }
    }
  }

  for (const node of sortedNodes) {
    if (!indexMap.has(node)) {
      strongConnect(node);
    }
  }

  // Sort cycles deterministically by size descending, then lexicographically by first member
  rawCycles.sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    return a[0].localeCompare(b[0]);
  });

  return rawCycles.map((files, idx) => ({
    id: idx + 1,
    files,
  }));
}

/**
 * Reverse BFS for downstream blast radius & forward BFS for upstream dependencies.
 * Supports single-file click inspection or multi-file PR blast radius.
 */
export function computeBlastRadius(
  origins: string[],
  adjacency: Map<string, string[]>,
  reverseAdjacency: Map<string, string[]>
): BlastRadiusResult {
  const originSet = new Set(origins);

  // Downstream (Reverse BFS: who depends on origin, directly and transitively)
  const downstreamDepth = new Map<string, number>();
  const downQueue: Array<{ file: string; depth: number }> = [];

  for (const origin of [...originSet].sort()) {
    downstreamDepth.set(origin, 0);
    downQueue.push({ file: origin, depth: 0 });
  }

  let head = 0;
  while (head < downQueue.length) {
    const current = downQueue[head++];
    const dependents = [...(reverseAdjacency.get(current.file) ?? [])].sort();
    for (const dep of dependents) {
      if (!downstreamDepth.has(dep)) {
        const nextDepth = current.depth + 1;
        downstreamDepth.set(dep, nextDepth);
        downQueue.push({ file: dep, depth: nextDepth });
      }
    }
  }

  const transitiveDependents: BlastRadiusEntry[] = [];
  const directDependents: string[] = [];

  for (const [file, depth] of downstreamDepth.entries()) {
    if (depth === 0 || originSet.has(file)) continue;
    transitiveDependents.push({ file, depth });
    if (depth === 1) {
      directDependents.push(file);
    }
  }

  directDependents.sort();
  transitiveDependents.sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    return a.file.localeCompare(b.file);
  });

  // Upstream (Forward BFS: what origins import)
  const upstreamDepth = new Map<string, number>();
  const upQueue: Array<{ file: string; depth: number }> = [];

  for (const origin of [...originSet].sort()) {
    upstreamDepth.set(origin, 0);
    upQueue.push({ file: origin, depth: 0 });
  }

  let upHead = 0;
  while (upHead < upQueue.length) {
    const current = upQueue[upHead++];
    const imports = [...(adjacency.get(current.file) ?? [])].sort();
    for (const imp of imports) {
      if (!upstreamDepth.has(imp)) {
        const nextDepth = current.depth + 1;
        upstreamDepth.set(imp, nextDepth);
        upQueue.push({ file: imp, depth: nextDepth });
      }
    }
  }

  const upstreamDependencies: BlastRadiusEntry[] = [];
  for (const [file, depth] of upstreamDepth.entries()) {
    if (depth === 0 || originSet.has(file)) continue;
    upstreamDependencies.push({ file, depth });
  }

  upstreamDependencies.sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    return a.file.localeCompare(b.file);
  });

  return {
    directDependents,
    transitiveDependents,
    upstreamDependencies,
  };
}

/**
 * Builds the complete deterministic dependency graph and architectural metrics payload.
 */
export function buildGraphPayload(
  files: string[],
  rawEdges: RawEdge[],
  options: BuildGraphOptions = {}
): GraphPayload {
  const uniqueFiles = Array.from(new Set(files)).sort();
  const fileSet = new Set(uniqueFiles);

  const adjacency = new Map<string, string[]>();
  const reverseAdjacency = new Map<string, string[]>();

  for (const file of uniqueFiles) {
    adjacency.set(file, []);
    reverseAdjacency.set(file, []);
  }

  // Deduplicate and filter valid internal edges
  const edgeKeySet = new Set<string>();
  const cleanEdges: RawEdge[] = [];

  for (const edge of rawEdges) {
    if (
      edge.source === edge.target ||
      !fileSet.has(edge.source) ||
      !fileSet.has(edge.target)
    ) {
      continue;
    }
    const key = `${edge.source}->${edge.target}`;
    if (edgeKeySet.has(key)) continue;
    edgeKeySet.add(key);
    cleanEdges.push(edge);
  }

  cleanEdges.sort((a, b) => {
    const srcCmp = a.source.localeCompare(b.source);
    return srcCmp !== 0 ? srcCmp : a.target.localeCompare(b.target);
  });

  for (const edge of cleanEdges) {
    adjacency.get(edge.source)!.push(edge.target);
    reverseAdjacency.get(edge.target)!.push(edge.source);
  }

  // Run Tarjan's SCC cycle detection
  const cycles = detectCyclesTarjan(uniqueFiles, adjacency);
  const fileCycleMap = new Map<string, number[]>();
  const cycleMemberLookup = new Map<number, Set<string>>();

  for (const cycle of cycles) {
    cycleMemberLookup.set(cycle.id, new Set(cycle.files));
    for (const file of cycle.files) {
      const existing = fileCycleMap.get(file) ?? [];
      existing.push(cycle.id);
      fileCycleMap.set(file, existing);
    }
  }

  const edges: GraphEdge[] = cleanEdges.map((edge) => {
    const srcCycles = fileCycleMap.get(edge.source) ?? [];
    const isCycleEdge = srcCycles.some((cid) =>
      cycleMemberLookup.get(cid)?.has(edge.target)
    );
    return {
      id: `${edge.source}->${edge.target}`,
      source: edge.source,
      target: edge.target,
      isCycleEdge,
    };
  });

  const totalFiles = uniqueFiles.length;

  // Compute per-file metrics
  const nodeMetrics: FileMetrics[] = uniqueFiles.map((file) => {
    const imports = [...(adjacency.get(file) ?? [])].sort();
    const blast = computeBlastRadius([file], adjacency, reverseAdjacency);
    const fanIn = (reverseAdjacency.get(file) ?? []).length;
    const fanOut = imports.length;
    const blastRadiusCount = blast.transitiveDependents.length;
    const blastRadiusPct =
      totalFiles > 0 ? round1((blastRadiusCount / totalFiles) * 100) : 0;
    const cycleIds = fileCycleMap.get(file) ?? [];
    const dir = path.posix.dirname(file);

    return {
      path: file,
      name: path.posix.basename(file),
      directory: dir === '.' ? '/' : dir,
      language: getSourceLanguage(file) ?? 'ts',
      fanIn,
      fanOut,
      blastRadiusCount,
      blastRadiusPct,
      isOrphan: fanIn === 0 && fanOut === 0,
      isGodFile: false,
      inCycle: cycleIds.length > 0,
      cycleIds,
      directDependents: blast.directDependents,
      transitiveDependents: blast.transitiveDependents,
      imports,
    };
  });

  // Mark God Files: top 5% by (fanIn * blastRadiusPct), requiring meaningful fanIn >= 2
  const godCandidates = nodeMetrics
    .filter((n) => n.fanIn >= 2 && n.blastRadiusPct > 0)
    .sort((a, b) => {
      const scoreDiff = b.fanIn * b.blastRadiusPct - a.fanIn * a.blastRadiusPct;
      if (scoreDiff !== 0) return scoreDiff;
      if (b.blastRadiusCount !== a.blastRadiusCount) {
        return b.blastRadiusCount - a.blastRadiusCount;
      }
      if (b.fanIn !== a.fanIn) return b.fanIn - a.fanIn;
      return a.path.localeCompare(b.path);
    });

  const godCount =
    godCandidates.length > 0
      ? Math.max(1, Math.ceil(totalFiles * 0.05))
      : 0;
  const godFileSet = new Set(
    godCandidates.slice(0, godCount).map((node) => node.path)
  );

  let orphanCount = 0;
  let maxBlastRadiusPct = 0;
  let maxBlastRadiusFile: string | null = null;

  for (const node of nodeMetrics) {
    if (godFileSet.has(node.path)) {
      node.isGodFile = true;
    }
    if (node.isOrphan) orphanCount++;
    if (node.blastRadiusPct > maxBlastRadiusPct) {
      maxBlastRadiusPct = node.blastRadiusPct;
      maxBlastRadiusFile = node.path;
    }
  }

  const hotspots = godCandidates.slice(0, godCount).map((n) => n.path);

  return {
    nodes: nodeMetrics,
    edges,
    cycles,
    hotspots,
    summary: {
      fileCount: totalFiles,
      edgeCount: edges.length,
      cycleCount: cycles.length,
      orphanCount,
      godFileCount: hotspots.length,
      maxBlastRadiusPct,
      maxBlastRadiusFile,
      truncated: options.truncated ?? false,
      totalSourceFilesDiscovered: options.totalSourceFilesDiscovered ?? totalFiles,
      includedTests: options.includedTests ?? false,
    },
  };
}

/**
 * Reconstructs adjacency maps from a GraphPayload and computes multi-file blast radius.
 */
export function computeGraphBlastRadius(
  graph: GraphPayload,
  origins: string[]
): BlastRadiusResult {
  const adjacency = new Map<string, string[]>();
  const reverseAdjacency = new Map<string, string[]>();

  for (const node of graph.nodes) {
    adjacency.set(node.path, []);
    reverseAdjacency.set(node.path, []);
  }

  for (const edge of graph.edges) {
    adjacency.get(edge.source)?.push(edge.target);
    reverseAdjacency.get(edge.target)?.push(edge.source);
  }

  const validOrigins = origins.filter((file) => adjacency.has(file));
  return computeBlastRadius(validOrigins, adjacency, reverseAdjacency);
}

/**
 * Deterministic PR Risk Score (0 to 100):
 * Weighted formula combining:
 * - % of repo in blast radius (0 to 45 pts, saturates at 60% of repo)
 * - max fanIn touched (0 to 25 pts, saturates at fanIn = 15)
 * - number of cycles touched (0 to 15 pts, saturates at 3 cycles)
 * - changed file count (0 to 15 pts, saturates at 20 files)
 */
export function computePrRiskScore(
  graph: GraphPayload,
  changedFiles: string[],
  blastRadiusFiles: BlastRadiusEntry[]
): { riskScore: number; breakdown: PrRiskBreakdown } {
  const nodeMap = new Map(graph.nodes.map((node) => [node.path, node]));
  const totalFiles = Math.max(1, graph.summary.fileCount);

  const blastRadiusPct = round1((blastRadiusFiles.length / totalFiles) * 100);

  let maxFanInTouched = 0;
  const touchedCycleIds = new Set<number>();

  for (const file of changedFiles) {
    const node = nodeMap.get(file);
    if (!node) continue;
    if (node.fanIn > maxFanInTouched) {
      maxFanInTouched = node.fanIn;
    }
    for (const cid of node.cycleIds) {
      touchedCycleIds.add(cid);
    }
  }

  for (const entry of blastRadiusFiles) {
    const node = nodeMap.get(entry.file);
    if (!node) continue;
    for (const cid of node.cycleIds) {
      touchedCycleIds.add(cid);
    }
  }

  const cyclesTouched = touchedCycleIds.size;
  const changedFileCount = changedFiles.length;

  const blastRadiusScore = Math.round(Math.min(1, blastRadiusPct / 60) * 45);
  const fanInScore = Math.round(Math.min(1, maxFanInTouched / 15) * 25);
  const cyclesScore = Math.round(Math.min(1, cyclesTouched / 3) * 15);
  const changedFilesScore = Math.round(Math.min(1, changedFileCount / 20) * 15);

  const riskScore = Math.max(
    0,
    Math.min(100, blastRadiusScore + fanInScore + cyclesScore + changedFilesScore)
  );

  return {
    riskScore,
    breakdown: {
      blastRadiusScore,
      fanInScore,
      cyclesScore,
      changedFilesScore,
      blastRadiusPct,
      maxFanInTouched,
      cyclesTouched,
      changedFileCount,
    },
  };
}
