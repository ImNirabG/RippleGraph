import { describe, expect, it } from 'vitest';
import {
  buildGraphPayload,
  computeBlastRadius,
  computeGraphBlastRadius,
  computePrRiskScore,
  detectCyclesTarjan,
} from '@/lib/analyzer/graphMetrics';
import { InvalidGitHubUrlError, parseGitHubUrl } from '@/lib/analyzer/parseGitHubUrl';

describe('parseGitHubUrl', () => {
  it('parses owner/repo, full repo URLs, and PR URLs deterministically', () => {
    expect(parseGitHubUrl('colinhacks/zod')).toMatchObject({
      kind: 'repo',
      owner: 'colinhacks',
      repo: 'zod',
    });

    expect(parseGitHubUrl('https://github.com/pmndrs/zustand.git/')).toMatchObject({
      kind: 'repo',
      owner: 'pmndrs',
      repo: 'zustand',
    });

    expect(parseGitHubUrl('https://github.com/honojs/hono/pull/1234/files')).toMatchObject({
      kind: 'pr',
      owner: 'honojs',
      repo: 'hono',
      prNumber: 1234,
    });

    expect(() => parseGitHubUrl('https://gitlab.com/foo/bar')).toThrow(
      InvalidGitHubUrlError
    );
    expect(() => parseGitHubUrl('not-a-valid-repo')).toThrow(InvalidGitHubUrlError);
  });
});

describe('graphMetrics: Reverse BFS blast radius & hop depths', () => {
  it('computes exact direct dependents, transitive blast radius with hop depths, and upstream imports', () => {
    // Chain: app.ts -> service.ts -> repo.ts -> db.ts
    // Plus branch: worker.ts -> repo.ts
    const files = [
      'src/app.ts',
      'src/service.ts',
      'src/repo.ts',
      'src/db.ts',
      'src/worker.ts',
      'src/orphan.ts',
    ];
    const edges = [
      { source: 'src/app.ts', target: 'src/service.ts' },
      { source: 'src/service.ts', target: 'src/repo.ts' },
      { source: 'src/repo.ts', target: 'src/db.ts' },
      { source: 'src/worker.ts', target: 'src/repo.ts' },
    ];

    const graph = buildGraphPayload(files, edges);
    const dbNode = graph.nodes.find((n) => n.path === 'src/db.ts')!;
    const orphanNode = graph.nodes.find((n) => n.path === 'src/orphan.ts')!;

    expect(dbNode.fanIn).toBe(1);
    expect(dbNode.fanOut).toBe(0);
    expect(dbNode.directDependents).toEqual(['src/repo.ts']);
    expect(dbNode.transitiveDependents).toEqual([
      { file: 'src/repo.ts', depth: 1 },
      { file: 'src/service.ts', depth: 2 },
      { file: 'src/worker.ts', depth: 2 },
      { file: 'src/app.ts', depth: 3 },
    ]);
    expect(dbNode.blastRadiusCount).toBe(4);
    expect(dbNode.blastRadiusPct).toBe(66.7);

    // Orphan check
    expect(orphanNode.isOrphan).toBe(true);
    expect(graph.summary.orphanCount).toBe(1);
    expect(graph.summary.cycleCount).toBe(0);

    // Upstream check from app.ts
    const blastFromApp = computeGraphBlastRadius(graph, ['src/app.ts']);
    expect(blastFromApp.upstreamDependencies).toEqual([
      { file: 'src/service.ts', depth: 1 },
      { file: 'src/repo.ts', depth: 2 },
      { file: 'src/db.ts', depth: 3 },
    ]);
  });
});

describe('graphMetrics: Tarjan SCC circular dependency detection', () => {
  it('detects 2-node and 3-node cycles accurately while excluding acyclic nodes', () => {
    const nodes = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'leaf.ts'];
    // 2-node cycle: a <-> b
    // 3-node cycle: c -> d -> e -> c
    // Acyclic edge: a -> leaf, leaf -> c (bridge between SCCs, not part of a single cycle)
    const adjacency = new Map<string, string[]>([
      ['a.ts', ['b.ts', 'leaf.ts']],
      ['b.ts', ['a.ts']],
      ['c.ts', ['d.ts']],
      ['d.ts', ['e.ts']],
      ['e.ts', ['c.ts']],
      ['leaf.ts', ['c.ts']],
    ]);

    const cycles = detectCyclesTarjan(nodes, adjacency);
    expect(cycles).toHaveLength(2);
    expect(cycles[0].files).toEqual(['c.ts', 'd.ts', 'e.ts']);
    expect(cycles[1].files).toEqual(['a.ts', 'b.ts']);

    const graph = buildGraphPayload(
      nodes,
      Array.from(adjacency.entries()).flatMap(([source, targets]) =>
        targets.map((target) => ({ source, target }))
      )
    );

    expect(graph.summary.cycleCount).toBe(2);
    expect(graph.nodes.find((n) => n.path === 'leaf.ts')?.inCycle).toBe(false);
    expect(graph.nodes.find((n) => n.path === 'a.ts')?.inCycle).toBe(true);
    expect(graph.nodes.find((n) => n.path === 'd.ts')?.inCycle).toBe(true);

    // Bridge edge leaf.ts -> c.ts should NOT be marked as a cycle edge
    const bridgeEdge = graph.edges.find(
      (e) => e.source === 'leaf.ts' && e.target === 'c.ts'
    );
    expect(bridgeEdge?.isCycleEdge).toBe(false);

    // Cycle edge a.ts -> b.ts MUST be marked as a cycle edge
    const cycleEdge = graph.edges.find(
      (e) => e.source === 'a.ts' && e.target === 'b.ts'
    );
    expect(cycleEdge?.isCycleEdge).toBe(true);
  });

  it('computes deterministic multi-origin PR blast radius and 0-100 risk score', () => {
    // High fan-in core module + cycle + leaf module
    const files = [
      'src/core.ts',
      'src/a.ts',
      'src/b.ts',
      'src/c.ts',
      'src/d.ts',
      'src/e.ts',
      'src/leaf.ts',
    ];
    const edges = [
      { source: 'src/a.ts', target: 'src/core.ts' },
      { source: 'src/b.ts', target: 'src/core.ts' },
      { source: 'src/c.ts', target: 'src/core.ts' },
      { source: 'src/d.ts', target: 'src/a.ts' },
      { source: 'src/e.ts', target: 'src/d.ts' },
      // Cycle between a and d
      { source: 'src/a.ts', target: 'src/d.ts' },
      // Leaf depends on core, nothing depends on leaf
      { source: 'src/leaf.ts', target: 'src/core.ts' },
    ];

    const graph = buildGraphPayload(files, edges);
    expect(graph.hotspots).toContain('src/core.ts');

    // Low-risk PR touching only leaf
    const lowBlast = computeGraphBlastRadius(graph, ['src/leaf.ts']);
    const lowRisk = computePrRiskScore(graph, ['src/leaf.ts'], lowBlast.transitiveDependents);

    // High-risk PR touching core (hits 6 downstream files, fanIn=4, touches cycle a<->d)
    const highBlast = computeGraphBlastRadius(graph, ['src/core.ts']);
    const highRisk = computePrRiskScore(
      graph,
      ['src/core.ts'],
      highBlast.transitiveDependents
    );

    expect(lowRisk.riskScore).toBeGreaterThanOrEqual(0);
    expect(lowRisk.riskScore).toBeLessThan(20);
    expect(highRisk.riskScore).toBeGreaterThan(lowRisk.riskScore);
    expect(highRisk.riskScore).toBeLessThanOrEqual(100);
    expect(highRisk.breakdown.cyclesTouched).toBe(1);
    expect(highRisk.breakdown.maxFanInTouched).toBe(4);
    expect(highBlast.transitiveDependents.length).toBe(6);

    // Direct Reverse BFS sanity check on empty adjacency
    const empty = computeBlastRadius([], new Map(), new Map());
    expect(empty.directDependents).toEqual([]);
    expect(empty.transitiveDependents).toEqual([]);
  });
});
