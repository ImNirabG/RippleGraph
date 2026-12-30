'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AnalyzeResponse, FileMetrics } from '@/lib/analyzer/types';

interface InspectorDrawerProps {
  data: AnalyzeResponse;
  selectedFile: string | null;
  onSelectFile: (filePath: string) => void;
  onClearSelection: () => void;
}

export function InspectorDrawer({
  data,
  selectedFile,
  onSelectFile,
  onClearSelection,
}: InspectorDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { snapshot, prAnalysis, aiClusterSummary } = data;
  const { graph } = snapshot;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isInput) return;

      if (e.key === '/' && searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const nodeMap = useMemo(
    () => new Map(graph.nodes.map((node) => [node.path, node])),
    [graph.nodes]
  );

  const selectedNode: FileMetrics | null = selectedFile
    ? nodeMap.get(selectedFile) ?? null
    : null;

  const filteredSearchFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return graph.nodes
      .filter((n) => n.path.toLowerCase().includes(q))
      .slice(0, 30);
  }, [graph.nodes, searchQuery]);

  const cycleMembersForSelected = useMemo(() => {
    if (!selectedNode || !selectedNode.inCycle) return [];
    const members = new Set<string>();
    for (const cid of selectedNode.cycleIds) {
      const cycle = graph.cycles.find((c) => c.id === cid);
      if (cycle) {
        for (const f of cycle.files) {
          if (f !== selectedNode.path) members.add(f);
        }
      }
    }
    return Array.from(members).sort();
  }, [graph.cycles, selectedNode]);

  const transitiveOnly = useMemo(() => {
    if (!selectedNode) return [];
    return selectedNode.transitiveDependents.filter((entry) => entry.depth > 1);
  }, [selectedNode]);

  const hopDistribution = useMemo(() => {
    if (!selectedNode || selectedNode.transitiveDependents.length === 0) return [];
    const counts = new Map<number, number>();
    for (const entry of selectedNode.transitiveDependents) {
      counts.set(entry.depth, (counts.get(entry.depth) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0] - b[0]);
  }, [selectedNode]);

  const topImpactNodes = useMemo(() => {
    return [...graph.nodes]
      .filter((n) => n.blastRadiusCount > 0)
      .sort((a, b) => {
        if (b.blastRadiusPct !== a.blastRadiusPct) {
          return b.blastRadiusPct - a.blastRadiusPct;
        }
        return b.fanIn - a.fanIn;
      })
      .slice(0, 8);
  }, [graph.nodes]);

  return (
    <aside className="flex h-full w-[332px] shrink-0 flex-col border-l border-white/[0.07] bg-[#0F1014]">
      {/* Drawer Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] px-5">
        <span className="text-[12.5px] font-medium text-[#FAFAFA]">
          {selectedNode
            ? 'File inspector'
            : prAnalysis
              ? `PR #${prAnalysis.prNumber} blast radius`
              : 'Repository overview'}
        </span>
        {selectedNode && (
          <button
            type="button"
            onClick={onClearSelection}
            className="cursor-pointer text-[11.5px] text-[#9A9FA9] transition-colors hover:text-[#FAFAFA]"
          >
            {prAnalysis ? 'Back to PR' : 'Overview'}
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5">
        {selectedNode ? (
          <div className="space-y-6">
            {/* Selected File Path */}
            <div>
              <div className="section-label mb-1.5">Source file</div>
              <a
                href={`https://github.com/${snapshot.owner}/${snapshot.repo}/blob/${snapshot.commitSha}/${selectedNode.path}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start justify-between gap-2 rounded-[8px] border border-white/[0.08] bg-[#14151A] p-3 transition-colors hover:border-white/[0.2]"
              >
                <span className="break-all font-mono-tabular text-[12px] leading-[1.45] text-[#FAFAFA]">
                  {selectedNode.path}
                </span>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  className="mt-0.5 shrink-0 text-[#606570] transition-colors group-hover:text-[#FAFAFA]"
                  aria-hidden="true"
                >
                  <path
                    d="M3.5 8.5L8.5 3.5M8.5 3.5H4.5M8.5 3.5V7.5"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                </svg>
              </a>

              {(selectedNode.isGodFile ||
                selectedNode.inCycle ||
                selectedNode.isOrphan ||
                prAnalysis?.changedFiles.includes(selectedNode.path)) && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {selectedNode.isGodFile && (
                    <span className="rounded-full border border-[#F5A623]/35 bg-[#F5A623]/10 px-2 py-0.5 text-[10.5px] font-medium text-[#F5A623]">
                      Hotspot
                    </span>
                  )}
                  {selectedNode.inCycle && (
                    <span className="rounded-full border border-[#D96BFF]/35 bg-[#D96BFF]/10 px-2 py-0.5 text-[10.5px] font-medium text-[#D96BFF]">
                      Cycle {selectedNode.cycleIds.map((id) => `#${id}`).join(', ')}
                    </span>
                  )}
                  {selectedNode.isOrphan && (
                    <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-medium text-[#9A9FA9]">
                      Orphan
                    </span>
                  )}
                  {prAnalysis?.changedFiles.includes(selectedNode.path) && (
                    <span className="rounded-full border border-[#F5A623]/40 bg-[#F5A623]/10 px-2 py-0.5 text-[10.5px] font-medium text-[#F5A623]">
                      Changed in PR
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Blast Radius Meter */}
            <div>
              <div className="flex items-baseline justify-between">
                <span className="section-label">Blast radius</span>
                <span
                  className="font-mono-tabular text-[19px] font-semibold"
                  style={{
                    color:
                      selectedNode.blastRadiusPct >= 30
                        ? '#F2555A'
                        : selectedNode.blastRadiusPct > 0
                          ? '#F5A623'
                          : '#2BD496',
                  }}
                >
                  {selectedNode.blastRadiusPct.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  style={{
                    width: `${Math.min(100, selectedNode.blastRadiusPct)}%`,
                    backgroundColor:
                      selectedNode.blastRadiusPct >= 30
                        ? '#F2555A'
                        : selectedNode.blastRadiusPct > 0
                          ? '#F5A623'
                          : '#2BD496',
                  }}
                  className="h-full rounded-full"
                />
              </div>
              {hopDistribution.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2 font-mono-tabular text-[11px] text-[#9A9FA9]">
                  {hopDistribution.map(([depth, count]) => (
                    <span key={depth}>
                      <span className="text-[#F2555A]">D+{depth}</span> {count}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Clean 2x2 Metrics */}
            <div className="grid grid-cols-2 gap-4 border-y border-white/[0.06] py-4">
              <MetricStat
                label="Impacted"
                value={String(selectedNode.blastRadiusCount)}
                sub={`of ${graph.summary.fileCount} files`}
                accent={selectedNode.blastRadiusCount > 0 ? '#F2555A' : '#FAFAFA'}
              />
              <MetricStat
                label="Cycle status"
                value={selectedNode.inCycle ? 'Circular' : 'Clean'}
                sub={
                  selectedNode.inCycle
                    ? `${cycleMembersForSelected.length + 1} files`
                    : 'Acyclic'
                }
                accent={selectedNode.inCycle ? '#D96BFF' : '#2BD496'}
              />
              <MetricStat
                label="Fan-in"
                value={String(selectedNode.fanIn)}
                sub="direct callers"
              />
              <MetricStat
                label="Fan-out"
                value={String(selectedNode.fanOut)}
                sub="local imports"
              />
            </div>

            {cycleMembersForSelected.length > 0 && (
              <FileListSection
                title="Circular peers"
                count={cycleMembersForSelected.length}
                tagColor="#D96BFF"
                emptyText="None"
                items={cycleMembersForSelected.map((f) => ({
                  file: f,
                  tag: 'cycle',
                }))}
                onSelectFile={onSelectFile}
              />
            )}

            <FileListSection
              title="Direct dependents"
              count={selectedNode.directDependents.length}
              tagColor="#F2555A"
              emptyText="No files directly import this module."
              items={selectedNode.directDependents.map((f) => ({
                file: f,
                tag: 'D+1',
              }))}
              onSelectFile={onSelectFile}
            />

            <FileListSection
              title="Transitive impact"
              count={transitiveOnly.length}
              tagColor="#F2555A"
              emptyText="No multi-hop downstream dependents."
              items={transitiveOnly.map((entry) => ({
                file: entry.file,
                tag: `D+${entry.depth}`,
              }))}
              onSelectFile={onSelectFile}
            />

            <FileListSection
              title="Imports"
              count={selectedNode.imports.length}
              tagColor="#2BD496"
              emptyText="No internal repository imports."
              items={selectedNode.imports.map((f) => ({
                file: f,
                tag: 'up',
              }))}
              onSelectFile={onSelectFile}
            />
          </div>
        ) : prAnalysis ? (
          <div className="space-y-6">
            <div>
              {prAnalysis.prTitle && (
                <div className="mb-3 text-[14px] font-medium leading-[1.45] text-[#FAFAFA]">
                  {prAnalysis.prTitle}
                </div>
              )}

              <div className="rounded-[8px] border border-white/[0.08] bg-[#14151A] p-3.5">
                <div className="flex items-baseline justify-between">
                  <span className="section-label">PR risk score</span>
                  <span
                    className="font-mono-tabular text-[22px] font-semibold"
                    style={{
                      color:
                        prAnalysis.riskScore >= 65
                          ? '#F2555A'
                          : prAnalysis.riskScore >= 35
                            ? '#F5A623'
                            : '#2BD496',
                    }}
                  >
                    {prAnalysis.riskScore}
                    <span className="text-[12px] font-normal text-[#606570]">
                      /100
                    </span>
                  </span>
                </div>

                <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    style={{
                      width: `${prAnalysis.riskScore}%`,
                      backgroundColor:
                        prAnalysis.riskScore >= 65
                          ? '#F2555A'
                          : prAnalysis.riskScore >= 35
                            ? '#F5A623'
                            : '#2BD496',
                    }}
                    className="h-full rounded-full"
                  />
                </div>

                <div className="mt-3.5 space-y-1.5 border-t border-white/[0.06] pt-3 font-mono-tabular text-[11px]">
                  <BreakdownRow
                    label="Blast radius"
                    detail={`${prAnalysis.riskBreakdown.blastRadiusPct.toFixed(1)}%`}
                    pts={`${prAnalysis.riskBreakdown.blastRadiusScore}/45`}
                  />
                  <BreakdownRow
                    label="Max fan-in"
                    detail={`${prAnalysis.riskBreakdown.maxFanInTouched}`}
                    pts={`${prAnalysis.riskBreakdown.fanInScore}/25`}
                  />
                  <BreakdownRow
                    label="Cycles hit"
                    detail={`${prAnalysis.riskBreakdown.cyclesTouched}`}
                    pts={`${prAnalysis.riskBreakdown.cyclesScore}/15`}
                  />
                  <BreakdownRow
                    label="Files changed"
                    detail={`${prAnalysis.riskBreakdown.changedFileCount}`}
                    pts={`${prAnalysis.riskBreakdown.changedFilesScore}/15`}
                  />
                </div>
              </div>
            </div>

            <FileListSection
              title="Changed files"
              count={prAnalysis.changedFiles.length}
              tagColor="#F5A623"
              emptyText="No analyzed source files were modified in this PR."
              items={prAnalysis.changedFiles.map((f) => ({
                file: f,
                tag: 'PR',
              }))}
              onSelectFile={onSelectFile}
            />

            <FileListSection
              title="Downstream blast radius"
              count={prAnalysis.blastRadiusFiles.length}
              tagColor="#F2555A"
              emptyText="No downstream files impacted by this PR."
              items={prAnalysis.blastRadiusFiles.map((entry) => ({
                file: entry.file,
                tag: `D+${entry.depth}`,
              }))}
              onSelectFile={onSelectFile}
            />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Quick File Search */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="inspector-file-search" className="section-label">
                  Find file
                </label>
                <span className="font-mono-tabular text-[10px] text-[#606570]">
                  /
                </span>
              </div>
              <input
                ref={searchInputRef}
                id="inspector-file-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter path..."
                className="h-9 w-full rounded-[7px] border border-white/[0.08] bg-[#14151A] px-3 font-mono-tabular text-[12px] text-[#FAFAFA] placeholder:text-[#606570] focus:border-white/[0.22] focus:outline-none"
              />
              {searchQuery.trim() && (
                <div className="mt-2 max-h-52 overflow-y-auto rounded-[8px] border border-white/[0.08] bg-[#14151A]">
                  {filteredSearchFiles.length === 0 ? (
                    <div className="px-3 py-2 text-[12px] text-[#606570]">
                      No matching files.
                    </div>
                  ) : (
                    filteredSearchFiles.map((node) => (
                      <button
                        key={node.path}
                        type="button"
                        onClick={() => {
                          onSelectFile(node.path);
                          setSearchQuery('');
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-white/[0.05] px-3 py-2 text-left font-mono-tabular text-[11.5px] text-[#FAFAFA] last:border-b-0 hover:bg-white/[0.04]"
                      >
                        <span className="truncate">{node.path}</span>
                        <span className="shrink-0 text-[10px] text-[#606570]">
                          {node.blastRadiusPct.toFixed(0)}%
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Clean Summary Row */}
            <div className="grid grid-cols-3 gap-3 border-y border-white/[0.06] py-3.5">
              <div>
                <div className="section-label">Graph</div>
                <div
                  className="mt-1 font-mono-tabular text-[12.5px] font-medium"
                  style={{
                    color:
                      graph.summary.cycleCount === 0 ? '#2BD496' : '#D96BFF',
                  }}
                >
                  {graph.summary.cycleCount === 0
                    ? 'Acyclic'
                    : `${graph.summary.cycleCount} cycles`}
                </div>
              </div>
              <div>
                <div className="section-label">Hotspots</div>
                <div className="mt-1 font-mono-tabular text-[12.5px] font-medium text-[#F5A623]">
                  {graph.summary.godFileCount}
                </div>
              </div>
              <div>
                <div className="section-label">Orphans</div>
                <div className="mt-1 font-mono-tabular text-[12.5px] font-medium text-[#9A9FA9]">
                  {graph.summary.orphanCount}
                </div>
              </div>
            </div>

            {graph.summary.truncated && (
              <div className="rounded-[7px] border border-white/[0.08] bg-[#14151A] px-3 py-2.5 text-[11.5px] leading-[1.45] text-[#9A9FA9]">
                Analyzed top{' '}
                <span className="font-mono-tabular text-[#FAFAFA]">
                  {graph.summary.fileCount}
                </span>{' '}
                of {graph.summary.totalSourceFilesDiscovered} source files
                (prioritizing src/, app/, lib/, packages/).
              </div>
            )}

            {/* Top Impact Files */}
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="section-label">
                  {graph.hotspots.length > 0
                    ? 'Highest impact files'
                    : 'Most connected files'}
                </span>
                <span className="font-mono-tabular text-[11px] text-[#606570]">
                  {topImpactNodes.length}
                </span>
              </div>

              {topImpactNodes.length === 0 ? (
                <p className="text-[12px] text-[#606570]">
                  No internal import edges detected.
                </p>
              ) : (
                <div className="space-y-1">
                  {topImpactNodes.map((node) => (
                    <button
                      key={node.path}
                      type="button"
                      onClick={() => onSelectFile(node.path)}
                      className="group flex w-full cursor-pointer flex-col gap-1.5 rounded-[7px] px-2.5 py-2 text-left transition-colors hover:bg-white/[0.04]"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate font-mono-tabular text-[11.5px] text-[#FAFAFA]">
                          {node.path}
                        </span>
                        <span
                          className="shrink-0 font-mono-tabular text-[10.5px]"
                          style={{
                            color: node.isGodFile ? '#F5A623' : '#F2555A',
                          }}
                        >
                          {node.blastRadiusPct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="flex w-full items-center justify-between gap-2">
                        <div className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            style={{
                              width: `${Math.min(100, node.blastRadiusPct)}%`,
                              backgroundColor: node.isGodFile
                                ? '#F5A623'
                                : '#F2555A',
                            }}
                            className="h-full rounded-full"
                          />
                        </div>
                        <span className="shrink-0 font-mono-tabular text-[10px] text-[#606570]">
                          {node.fanIn} in · {node.blastRadiusCount} hit
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Tarjan SCC Circular Dependencies */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="section-label">Circular dependencies</span>
                <span
                  className="font-mono-tabular text-[11px]"
                  style={{
                    color: graph.cycles.length > 0 ? '#D96BFF' : '#2BD496',
                  }}
                >
                  {graph.cycles.length}
                </span>
              </div>

              {graph.cycles.length === 0 ? (
                <p className="text-[12px] text-[#2BD496]">
                  No import cycles detected.
                </p>
              ) : (
                <div className="space-y-2">
                  {graph.cycles.map((cycle) => (
                    <div
                      key={cycle.id}
                      className="rounded-[8px] border border-[#D96BFF]/30 bg-[#D96BFF]/[0.05] p-3"
                    >
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#D96BFF]">
                        <span>Cycle #{cycle.id}</span>
                        <span className="font-mono-tabular">
                          {cycle.files.length} files
                        </span>
                      </div>
                      <div className="space-y-1">
                        {cycle.files.map((file) => (
                          <button
                            key={file}
                            type="button"
                            onClick={() => onSelectFile(file)}
                            className="block w-full cursor-pointer truncate text-left font-mono-tabular text-[11px] text-[#9A9FA9] hover:text-[#FAFAFA]"
                          >
                            {file}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Optional AI Cluster Summary */}
            {aiClusterSummary && aiClusterSummary.length > 0 && (
              <div>
                <div className="section-label mb-2">Cluster summary</div>
                <div className="space-y-2">
                  {aiClusterSummary.map((cluster) => (
                    <div
                      key={cluster.clusterName}
                      className="rounded-[8px] border border-white/[0.07] bg-[#14151A] p-3"
                    >
                      <div className="text-[12px] font-medium text-[#FAFAFA]">
                        {cluster.clusterName}
                      </div>
                      <p className="mt-1 text-[11.5px] leading-[1.45] text-[#9A9FA9]">
                        {cluster.description}
                      </p>
                      {cluster.keyFiles.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {cluster.keyFiles.map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => onSelectFile(f)}
                              className="cursor-pointer rounded-[5px] border border-white/[0.08] px-2 py-0.5 font-mono-tabular text-[10px] text-[#9A9FA9] hover:border-white/[0.2] hover:text-[#FAFAFA]"
                            >
                              {f.split('/').pop()}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

function MetricStat({
  label,
  value,
  sub,
  accent = '#FAFAFA',
}: {
  label: string;
  value: string;
  sub: string;
  accent?: string;
}) {
  return (
    <div>
      <div className="section-label">{label}</div>
      <div
        style={{ color: accent }}
        className="mt-1 font-mono-tabular text-[16px] font-semibold"
      >
        {value}
      </div>
      <div className="mt-0.5 text-[10.5px] text-[#606570]">{sub}</div>
    </div>
  );
}

function BreakdownRow({
  label,
  detail,
  pts,
}: {
  label: string;
  detail: string;
  pts: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[#606570]">{label}</span>
      <span className="text-[#9A9FA9]">{detail}</span>
      <span className="text-[#FAFAFA]">{pts}</span>
    </div>
  );
}

function splitPathParts(fullPath: string): { name: string; dir: string } {
  const idx = fullPath.lastIndexOf('/');
  if (idx === -1) return { name: fullPath, dir: '' };
  return {
    name: fullPath.slice(idx + 1),
    dir: fullPath.slice(0, idx),
  };
}

function FileListSection({
  title,
  count,
  tagColor,
  emptyText,
  items,
  onSelectFile,
}: {
  title: string;
  count: number;
  tagColor: string;
  emptyText: string;
  items: Array<{ file: string; tag: string }>;
  onSelectFile: (filePath: string) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="section-label">{title}</span>
        <span className="font-mono-tabular text-[11px] text-[#606570]">
          {count}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-[11.5px] text-[#606570]">{emptyText}</p>
      ) : (
        <div className="max-h-52 space-y-0.5 overflow-y-auto">
          {items.map((item) => {
            const { name, dir } = splitPathParts(item.file);
            return (
              <button
                key={`${item.tag}-${item.file}`}
                type="button"
                onClick={() => onSelectFile(item.file)}
                title={item.file}
                className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-[6px] px-2 py-1.5 text-left font-mono-tabular transition-colors hover:bg-white/[0.04]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] text-[#FAFAFA]">
                    {name}
                  </div>
                  {dir && (
                    <div className="truncate text-[9.5px] text-[#606570]">
                      {dir}
                    </div>
                  )}
                </div>
                <span
                  style={{ color: tagColor }}
                  className="shrink-0 text-[10.5px] font-medium"
                >
                  {item.tag}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
