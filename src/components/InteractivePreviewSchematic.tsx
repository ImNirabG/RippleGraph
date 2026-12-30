'use client';

import React, { useEffect, useMemo, useState } from 'react';

interface SpecimenNode {
  id: string;
  dir: string;
  name: string;
  x: number;
  y: number;
}

interface SpecimenEdge {
  source: string;
  target: string;
}

const CANVAS_W = 680;
const CANVAS_H = 380;
const NODE_W = 166;
const NODE_H = 54;

const SPECIMEN_NODES: SpecimenNode[] = [
  { id: 'src/core/types.ts', dir: 'src/core', name: 'types.ts', x: 32, y: 42 },
  { id: 'src/core/store.ts', dir: 'src/core', name: 'store.ts', x: 32, y: 162 },
  { id: 'src/core/events.ts', dir: 'src/core', name: 'events.ts', x: 32, y: 282 },

  { id: 'src/mw/persist.ts', dir: 'src/mw', name: 'persist.ts', x: 256, y: 74 },
  { id: 'src/react/useStore.ts', dir: 'src/react', name: 'useStore.ts', x: 256, y: 174 },
  { id: 'src/api/sync.ts', dir: 'src/api', name: 'sync.ts', x: 256, y: 274 },

  { id: 'src/app/canvas.tsx', dir: 'src/app', name: 'canvas.tsx', x: 482, y: 112 },
  { id: 'src/app/billing.tsx', dir: 'src/app', name: 'billing.tsx', x: 482, y: 224 },
];

const SPECIMEN_EDGES: SpecimenEdge[] = [
  { source: 'src/core/store.ts', target: 'src/core/types.ts' },
  { source: 'src/core/store.ts', target: 'src/core/events.ts' },
  { source: 'src/mw/persist.ts', target: 'src/core/types.ts' },
  { source: 'src/mw/persist.ts', target: 'src/core/store.ts' },
  { source: 'src/react/useStore.ts', target: 'src/core/store.ts' },
  { source: 'src/react/useStore.ts', target: 'src/mw/persist.ts' },
  { source: 'src/api/sync.ts', target: 'src/core/store.ts' },
  { source: 'src/api/sync.ts', target: 'src/core/events.ts' },
  { source: 'src/app/canvas.tsx', target: 'src/react/useStore.ts' },
  { source: 'src/app/canvas.tsx', target: 'src/mw/persist.ts' },
  { source: 'src/app/billing.tsx', target: 'src/react/useStore.ts' },
  { source: 'src/app/billing.tsx', target: 'src/api/sync.ts' },
];

const AUTO_CYCLE_IDS = [
  'src/core/store.ts',
  'src/mw/persist.ts',
  'src/react/useStore.ts',
  'src/core/events.ts',
];

function computeSpecimenIgnition(originId: string) {
  const downstream = new Map<string, number>();
  const upstream = new Set<string>();

  const downQueue: Array<{ id: string; depth: number }> = [{ id: originId, depth: 0 }];
  const downVisited = new Set<string>([originId]);
  while (downQueue.length > 0) {
    const cur = downQueue.shift()!;
    for (const edge of SPECIMEN_EDGES) {
      if (edge.target === cur.id && !downVisited.has(edge.source)) {
        downVisited.add(edge.source);
        downstream.set(edge.source, cur.depth + 1);
        downQueue.push({ id: edge.source, depth: cur.depth + 1 });
      }
    }
  }

  const upQueue: string[] = [originId];
  const upVisited = new Set<string>([originId]);
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    for (const edge of SPECIMEN_EDGES) {
      if (edge.source === cur && !upVisited.has(edge.target)) {
        upVisited.add(edge.target);
        if (!downstream.has(edge.target)) {
          upstream.add(edge.target);
        }
        upQueue.push(edge.target);
      }
    }
  }

  let maxDepth = 0;
  for (const depth of downstream.values()) {
    if (depth > maxDepth) maxDepth = depth;
  }

  const fanIn = SPECIMEN_EDGES.filter((e) => e.target === originId).length;
  const fanOut = SPECIMEN_EDGES.filter((e) => e.source === originId).length;
  const blastPct = (downstream.size / SPECIMEN_NODES.length) * 100;

  const impactedList = Array.from(downstream.entries())
    .map(([file, depth]) => ({ file, depth }))
    .sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : a.file.localeCompare(b.file)));

  return { downstream, upstream, maxDepth, fanIn, fanOut, blastPct, impactedList };
}

function buildCurvedPath(source: SpecimenNode, target: SpecimenNode): string {
  if (Math.abs(source.x - target.x) < 10) {
    const x1 = source.x;
    const y1 = source.y + NODE_H / 2;
    const x2 = target.x;
    const y2 = target.y + NODE_H / 2;
    const railX = x1 - 18;
    return `M ${x1} ${y1} C ${railX} ${y1}, ${railX} ${y2}, ${x2} ${y2}`;
  }

  const x1 = target.x + NODE_W;
  const y1 = target.y + NODE_H / 2;
  const x2 = source.x;
  const y2 = source.y + NODE_H / 2;
  const dx = Math.max(42, (x2 - x1) * 0.5);

  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function InteractivePreviewSchematic() {
  const [activeId, setActiveId] = useState<string>('src/core/store.ts');
  const [userInteracted, setUserInteracted] = useState(false);

  useEffect(() => {
    if (userInteracted) return;
    const timer = setInterval(() => {
      setActiveId((prev) => {
        const idx = AUTO_CYCLE_IDS.indexOf(prev);
        return AUTO_CYCLE_IDS[(idx + 1) % AUTO_CYCLE_IDS.length];
      });
    }, 3600);
    return () => clearInterval(timer);
  }, [userInteracted]);

  const nodeMap = useMemo(
    () => new Map(SPECIMEN_NODES.map((n) => [n.id, n])),
    []
  );

  const ignition = useMemo(() => computeSpecimenIgnition(activeId), [activeId]);

  return (
    <div
      onMouseEnter={() => setUserInteracted(true)}
      className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#0F1014] shadow-[0_28px_90px_rgba(0,0,0,0.65)]"
    >
      {/* Clean App Window Chrome */}
      <div className="flex h-11 items-center justify-between border-b border-white/[0.06] bg-[#121318] px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
          </div>
          <span className="h-3.5 w-[1px] bg-white/[0.08]" />
          <span className="font-mono-tabular text-[12px] text-[#FAFAFA]">
            acme/state-core
          </span>
          <span className="font-mono-tabular text-[11px] text-[#606570]">
            6fd8b39
          </span>
        </div>

        <span className="hidden text-[12px] text-[#606570] md:inline">
          Click any file to trace its blast radius
        </span>

        <div className="flex items-center gap-3 font-mono-tabular text-[11px] text-[#606570]">
          <span>8 files</span>
          <span>12 edges</span>
          <span className="text-[#2BD496]">0 cycles</span>
        </div>
      </div>

      {/* 2-Pane Interactive Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Interactive Canvas */}
        <div className="studio-dot-canvas relative flex min-h-[380px] items-center justify-center overflow-hidden p-4 sm:p-6 lg:col-span-8">
          <div className="relative h-[380px] w-full max-w-[680px]">
            <svg
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              className="pointer-events-none absolute inset-0 h-full w-full"
              preserveAspectRatio="xMidYMid meet"
            >
              {SPECIMEN_EDGES.map((edge) => {
                const src = nodeMap.get(edge.source)!;
                const tgt = nodeMap.get(edge.target)!;
                const pathD = buildCurvedPath(src, tgt);

                const isDownstreamEdge =
                  ignition.downstream.has(edge.source) &&
                  (edge.target === activeId || ignition.downstream.has(edge.target));
                const isUpstreamEdge =
                  (edge.source === activeId || ignition.upstream.has(edge.source)) &&
                  ignition.upstream.has(edge.target);

                let stroke = 'rgba(255,255,255,0.12)';
                let strokeWidth = 1.25;
                let opacity = 0.28;
                let dash: string | undefined;

                if (isDownstreamEdge) {
                  stroke = '#F2555A';
                  strokeWidth = 1.6;
                  opacity = 0.92;
                  dash = '4 4';
                } else if (isUpstreamEdge) {
                  stroke = '#2BD496';
                  strokeWidth = 1.4;
                  opacity = 0.85;
                }

                return (
                  <path
                    key={`${edge.source}->${edge.target}`}
                    d={pathD}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeDasharray={dash}
                    strokeLinecap="round"
                    opacity={opacity}
                  />
                );
              })}
            </svg>

            {SPECIMEN_NODES.map((node) => {
              const isOrigin = node.id === activeId;
              const depth = ignition.downstream.get(node.id) ?? null;
              const isUpstream = ignition.upstream.has(node.id);
              const isDimmed = !isOrigin && depth === null && !isUpstream;

              let borderColor = 'rgba(255,255,255,0.08)';
              let bgColor = '#14151A';
              let dotColor = 'rgba(255,255,255,0.18)';
              let tagText: string | null = null;
              let tagColor = '#9A9FA9';

              if (isOrigin) {
                borderColor = 'rgba(245, 166, 35, 0.7)';
                bgColor = 'rgba(245, 166, 35, 0.08)';
                dotColor = '#F5A623';
                tagText = 'origin';
                tagColor = '#F5A623';
              } else if (depth !== null) {
                borderColor = 'rgba(242, 85, 90, 0.6)';
                bgColor = 'rgba(242, 85, 90, 0.07)';
                dotColor = '#F2555A';
                tagText = `D+${depth}`;
                tagColor = '#F2555A';
              } else if (isUpstream) {
                borderColor = 'rgba(43, 212, 150, 0.5)';
                bgColor = 'rgba(43, 212, 150, 0.06)';
                dotColor = '#2BD496';
                tagText = 'upstream';
                tagColor = '#2BD496';
              }

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    setUserInteracted(true);
                    setActiveId(node.id);
                  }}
                  style={{
                    left: `${(node.x / CANVAS_W) * 100}%`,
                    top: `${(node.y / CANVAS_H) * 100}%`,
                    width: `${(NODE_W / CANVAS_W) * 100}%`,
                    height: `${(NODE_H / CANVAS_H) * 100}%`,
                    borderColor,
                    backgroundColor: bgColor,
                    opacity: isDimmed ? 0.2 : 1,
                  }}
                  className="absolute flex cursor-pointer flex-col justify-between rounded-[8px] border px-3 py-2 text-left backdrop-blur-sm transition-all duration-150 hover:border-white/30"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate font-mono-tabular text-[10px] text-[#606570]">
                      {node.dir}
                    </span>
                    {tagText && (
                      <span
                        style={{ color: tagColor }}
                        className="shrink-0 font-mono-tabular text-[10px] font-medium"
                      >
                        {tagText}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      style={{ backgroundColor: dotColor }}
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                    />
                    <span className="truncate font-mono-tabular text-[12px] font-medium text-[#FAFAFA]">
                      {node.name}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Live Mini Inspector */}
        <div className="flex flex-col justify-between border-t border-white/[0.06] bg-[#0F1014] p-5 lg:col-span-4 lg:border-l lg:border-t-0">
          <div className="space-y-5">
            <div>
              <div className="section-label">Selected module</div>
              <div className="mt-1.5 font-mono-tabular text-[13px] font-medium text-[#FAFAFA]">
                {activeId}
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between">
                <span className="section-label">Blast radius</span>
                <span className="font-mono-tabular text-[18px] font-semibold text-[#F2555A]">
                  {ignition.blastPct.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  style={{ width: `${ignition.blastPct}%` }}
                  className="h-full rounded-full bg-[#F2555A] transition-all duration-200"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 border-y border-white/[0.06] py-3.5">
              <div>
                <div className="section-label">Fan-in</div>
                <div className="mt-1 font-mono-tabular text-[14px] font-medium text-[#FAFAFA]">
                  {ignition.fanIn}
                </div>
              </div>
              <div>
                <div className="section-label">Fan-out</div>
                <div className="mt-1 font-mono-tabular text-[14px] font-medium text-[#FAFAFA]">
                  {ignition.fanOut}
                </div>
              </div>
              <div>
                <div className="section-label">Max hop</div>
                <div className="mt-1 font-mono-tabular text-[14px] font-medium text-[#FAFAFA]">
                  {ignition.maxDepth > 0 ? `D+${ignition.maxDepth}` : 'Leaf'}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="section-label">Downstream impact</span>
                <span className="font-mono-tabular text-[11px] text-[#606570]">
                  {ignition.impactedList.length}
                </span>
              </div>
              {ignition.impactedList.length === 0 ? (
                <p className="text-[12px] text-[#606570]">
                  Leaf file with no downstream dependents.
                </p>
              ) : (
                <div className="space-y-1">
                  {ignition.impactedList.map((item) => (
                    <button
                      key={item.file}
                      type="button"
                      onClick={() => {
                        setUserInteracted(true);
                        setActiveId(item.file);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2 py-1.5 text-left font-mono-tabular text-[11.5px] text-[#9A9FA9] transition-colors hover:bg-white/[0.04] hover:text-[#FAFAFA]"
                    >
                      <span className="truncate">{item.file}</span>
                      <span className="shrink-0 text-[10.5px] text-[#F2555A]">
                        D+{item.depth}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 flex items-center gap-4 border-t border-white/[0.06] pt-3.5 text-[11px] text-[#606570]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623]" />
              Origin
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F2555A]" />
              Blast
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#2BD496]" />
              Upstream
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
