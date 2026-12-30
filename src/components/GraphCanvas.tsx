'use client';

import React, { useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type NodeMouseHandler,
} from '@xyflow/react';
import { computeGraphBlastRadius } from '@/lib/analyzer/graphMetrics';
import type { AnalyzeResponse } from '@/lib/analyzer/types';
import {
  computeDeterministicLayout,
  NODE_HEIGHT,
  NODE_WIDTH,
} from '@/lib/graph/layoutGraph';
import {
  FileNode,
  type FileFlowNode,
  type FileNodeData,
  type NodeVisualRole,
} from './FileNode';
import type { GraphFilterMode } from './WorkspaceTopBar';

interface GraphCanvasProps {
  data: AnalyzeResponse;
  filterMode: GraphFilterMode;
  selectedFile: string | null;
  panTrigger: number;
  onSelectFile: (filePath: string) => void;
  onClearSelection: () => void;
}

const NODE_TYPES = {
  fileNode: FileNode,
};

function GraphCanvasInner({
  data,
  filterMode,
  selectedFile,
  panTrigger,
  onSelectFile,
  onClearSelection,
}: GraphCanvasProps) {
  const { setCenter, fitView, zoomIn, zoomOut } = useReactFlow();
  const { snapshot, prAnalysis } = data;
  const { graph } = snapshot;

  const positions = useMemo(
    () => computeDeterministicLayout(graph.nodes, graph.edges),
    [graph.nodes, graph.edges]
  );

  const ignition = useMemo(() => {
    const origins = selectedFile
      ? [selectedFile]
      : prAnalysis && prAnalysis.changedFiles.length > 0
        ? prAnalysis.changedFiles
        : [];

    if (origins.length === 0) {
      return {
        active: false,
        originSet: new Set<string>(),
        downstreamMap: new Map<string, number>(),
        upstreamSet: new Set<string>(),
        maxDepth: 0,
      };
    }

    const blast = computeGraphBlastRadius(graph, origins);
    const originSet = new Set(origins);
    const downstreamMap = new Map<string, number>();
    let maxDepth = 0;
    for (const entry of blast.transitiveDependents) {
      downstreamMap.set(entry.file, entry.depth);
      if (entry.depth > maxDepth) maxDepth = entry.depth;
    }

    const upstreamSet = new Set<string>();
    for (const entry of blast.upstreamDependencies) {
      if (!downstreamMap.has(entry.file)) {
        upstreamSet.add(entry.file);
      }
    }

    return {
      active: true,
      originSet,
      downstreamMap,
      upstreamSet,
      maxDepth,
    };
  }, [graph, prAnalysis, selectedFile]);

  const prOriginSet = useMemo(
    () => new Set(prAnalysis?.changedFiles ?? []),
    [prAnalysis]
  );

  const selectedMetrics = useMemo(
    () =>
      selectedFile
        ? graph.nodes.find((n) => n.path === selectedFile) ?? null
        : null,
    [graph.nodes, selectedFile]
  );

  const flowNodes: FileFlowNode[] = useMemo(() => {
    return graph.nodes.map((file) => {
      const pos = positions.get(file.path) ?? { x: 0, y: 0 };

      let role: NodeVisualRole = 'default';
      let hopDepth: number | null = null;

      if (ignition.active) {
        if (ignition.originSet.has(file.path)) {
          role = 'origin';
        } else if (ignition.downstreamMap.has(file.path)) {
          role = 'downstream';
          hopDepth = ignition.downstreamMap.get(file.path) ?? 1;
        } else if (ignition.upstreamSet.has(file.path)) {
          role = 'upstream';
        } else {
          role = 'dimmed';
        }
      }

      let filterDimmed = false;
      if (filterMode === 'HOTSPOTS') {
        filterDimmed = !file.isGodFile;
      } else if (filterMode === 'CYCLES') {
        filterDimmed = !file.inCycle;
      } else if (filterMode === 'ORPHANS') {
        filterDimmed = !file.isOrphan;
      }

      return {
        id: file.path,
        type: 'fileNode',
        position: pos,
        draggable: false,
        selectable: true,
        data: {
          file,
          role,
          hopDepth,
          isPrOrigin: prOriginSet.has(file.path),
          filterDimmed,
        },
      };
    });
  }, [filterMode, graph.nodes, ignition, positions, prOriginSet]);

  const flowEdges: Edge[] = useMemo(() => {
    return graph.edges.map((edge) => {
      let stroke = 'rgba(255, 255, 255, 0.13)';
      let strokeWidth = 1.2;
      let opacity = 1;
      let zIndex = 0;
      let animated = false;
      let strokeDasharray: string | undefined;

      if (ignition.active) {
        const srcInDown = ignition.downstreamMap.has(edge.source);
        const tgtIsOriginOrDown =
          ignition.originSet.has(edge.target) ||
          ignition.downstreamMap.has(edge.target);

        const srcIsOriginOrUp =
          ignition.originSet.has(edge.source) ||
          ignition.upstreamSet.has(edge.source);
        const tgtInUp = ignition.upstreamSet.has(edge.target);

        if (srcInDown && tgtIsOriginOrDown) {
          stroke = '#F2555A';
          strokeWidth = 1.6;
          opacity = 0.95;
          zIndex = 20;
          animated = true;
          strokeDasharray = '5 4';
        } else if (srcIsOriginOrUp && tgtInUp) {
          stroke = '#2BD496';
          strokeWidth = 1.4;
          opacity = 0.85;
          zIndex = 15;
        } else if (
          ignition.originSet.has(edge.source) &&
          ignition.originSet.has(edge.target)
        ) {
          stroke = '#F5A623';
          strokeWidth = 1.6;
          opacity = 0.95;
          zIndex = 25;
        } else {
          stroke = 'rgba(255, 255, 255, 0.12)';
          opacity = 0.12;
        }
      } else if (filterMode === 'CYCLES') {
        if (edge.isCycleEdge) {
          stroke = '#D96BFF';
          strokeWidth = 1.6;
          zIndex = 15;
          animated = true;
          strokeDasharray = '5 4';
        } else {
          opacity = 0.08;
        }
      } else if (edge.isCycleEdge) {
        stroke = 'rgba(217, 107, 255, 0.65)';
        strokeWidth = 1.35;
        zIndex = 10;
      }

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: 'default',
        animated,
        zIndex,
        style: {
          stroke,
          strokeWidth,
          opacity,
          strokeDasharray,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 11,
          height: 11,
          color: stroke,
        },
      };
    });
  }, [filterMode, graph.edges, ignition]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (selectedFile && positions.has(selectedFile)) {
        const pos = positions.get(selectedFile)!;
        void setCenter(pos.x + NODE_WIDTH / 2, pos.y + NODE_HEIGHT / 2, {
          zoom: 1.0,
          duration: 300,
        });
      } else {
        void fitView({ padding: 0.16, duration: 280, maxZoom: 1.05 });
      }
    }, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.id]);

  useEffect(() => {
    if (!selectedFile || panTrigger === 0) return;
    const pos = positions.get(selectedFile);
    if (!pos) return;
    void setCenter(pos.x + NODE_WIDTH / 2, pos.y + NODE_HEIGHT / 2, {
      zoom: 1.05,
      duration: 320,
    });
  }, [panTrigger, positions, selectedFile, setCenter]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isInput) return;

      if (e.key === 'Escape' && selectedFile) {
        onClearSelection();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void fitView({ padding: 0.16, duration: 240, maxZoom: 1.05 });
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fitView, onClearSelection, selectedFile]);

  const handleNodeClick: NodeMouseHandler = (_event, node) => {
    onSelectFile(node.id);
  };

  return (
    <div className="relative h-full flex-1 bg-[#09090B]">
      {graph.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
          <div className="max-w-[360px] rounded-[10px] border border-white/[0.08] bg-[#0F1014] p-6 text-center shadow-[0_16px_48px_rgba(0,0,0,0.5)]">
            <div className="text-[13px] font-medium text-[#FAFAFA]">
              No supported files found
            </div>
            <p className="mt-1.5 text-[13px] leading-[1.55] text-[#9A9FA9]">
              No JS, TypeScript, or Python source files were found in this repository.
            </p>
          </div>
        </div>
      )}

      {/* Top-Left Contextual Floating Pill */}
      <div className="pointer-events-none absolute left-5 top-5 z-10 flex flex-col gap-2">
        {prAnalysis && (
          <div className="pointer-events-auto flex items-center gap-3.5 rounded-[9px] border border-white/[0.1] bg-[#0F1014]/95 px-3.5 py-2 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-[#606570]">
                PR #{prAnalysis.prNumber} risk
              </span>
              <span
                className="font-mono-tabular text-[15px] font-semibold"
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
                <span className="text-[11px] font-normal text-[#606570]">
                  /100
                </span>
              </span>
            </div>
            <span className="h-4 w-[1px] bg-white/[0.08]" />
            <span className="font-mono-tabular text-[11.5px] text-[#9A9FA9]">
              <span className="text-[#F5A623]">{prAnalysis.changedFiles.length}</span>{' '}
              changed ·{' '}
              <span className="text-[#F2555A]">
                {prAnalysis.blastRadiusFiles.length}
              </span>{' '}
              impacted
            </span>
            {selectedFile && (
              <button
                type="button"
                onClick={onClearSelection}
                className="ml-1 cursor-pointer rounded-[6px] bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-[#FAFAFA] hover:bg-white/[0.14]"
              >
                Full PR
              </button>
            )}
          </div>
        )}

        {selectedMetrics && (
          <div className="pointer-events-auto flex items-center gap-3 rounded-[9px] border border-white/[0.1] bg-[#0F1014]/95 px-3.5 py-2 backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#F5A623]" />
            <span className="max-w-[240px] truncate font-mono-tabular text-[12px] font-medium text-[#FAFAFA]">
              {selectedMetrics.path}
            </span>
            <span className="h-4 w-[1px] bg-white/[0.08]" />
            <span className="font-mono-tabular text-[11.5px] text-[#F2555A]">
              {selectedMetrics.blastRadiusCount} hit (
              {selectedMetrics.blastRadiusPct.toFixed(1)}%)
            </span>
            {ignition.maxDepth > 0 && (
              <span className="font-mono-tabular text-[11px] text-[#606570]">
                max D+{ignition.maxDepth}
              </span>
            )}
            <button
              type="button"
              onClick={onClearSelection}
              className="ml-1 cursor-pointer rounded-[5px] bg-white/[0.06] px-2 py-0.5 text-[11px] text-[#9A9FA9] hover:bg-white/[0.12] hover:text-[#FAFAFA]"
            >
              Esc
            </button>
          </div>
        )}
      </div>

      {/* Bottom-Left Subtle Legend */}
      <div className="pointer-events-none absolute bottom-5 left-5 z-10 flex flex-wrap items-center gap-3.5 rounded-[8px] border border-white/[0.08] bg-[#0F1014]/95 px-3.5 py-2 text-[11px] text-[#9A9FA9] backdrop-blur-md">
        <LegendItem color="#F5A623" label="Origin" />
        <LegendItem color="#F2555A" label="Blast D+N" />
        <LegendItem color="#D96BFF" label="Cycle" />
        <LegendItem color="#2BD496" label="Upstream" />
        <span className="hidden h-3 w-[1px] bg-white/[0.08] sm:inline-block" />
        <span className="hidden font-mono-tabular text-[10.5px] text-[#606570] sm:inline">
          F fit · Esc clear
        </span>
      </div>

      {/* Bottom-Right Zoom Controls */}
      <div className="absolute bottom-5 right-5 z-10 flex items-center overflow-hidden rounded-[8px] border border-white/[0.08] bg-[#0F1014]/95 backdrop-blur-md">
        <button
          type="button"
          onClick={() => void zoomOut({ duration: 180 })}
          aria-label="Zoom out"
          className="h-8 w-8 cursor-pointer border-r border-white/[0.08] font-mono-tabular text-[14px] text-[#9A9FA9] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
        >
          -
        </button>
        <button
          type="button"
          onClick={() =>
            void fitView({ padding: 0.16, duration: 240, maxZoom: 1.05 })
          }
          className="h-8 cursor-pointer border-r border-white/[0.08] px-3 text-[11px] font-medium text-[#9A9FA9] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
        >
          Fit
        </button>
        <button
          type="button"
          onClick={() => void zoomIn({ duration: 180 })}
          aria-label="Zoom in"
          className="h-8 w-8 cursor-pointer font-mono-tabular text-[14px] text-[#9A9FA9] hover:bg-white/[0.06] hover:text-[#FAFAFA]"
        >
          +
        </button>
      </div>

      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        onNodeClick={handleNodeClick}
        onPaneClick={onClearSelection}
        minZoom={0.1}
        maxZoom={2.0}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        attributionPosition="top-right"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1}
          color="rgba(255, 255, 255, 0.08)"
        />
        <MiniMap
          pannable
          zoomable
          maskColor="rgba(9, 9, 11, 0.8)"
          nodeStrokeWidth={0}
          style={{
            width: 168,
            height: 108,
            bottom: 48,
            right: 20,
            margin: 0,
          }}
          nodeColor={(node) => {
            const d = node.data as FileNodeData | undefined;
            if (!d) return '#3E424D';
            if (d.role === 'origin') return '#F5A623';
            if (d.role === 'downstream') return '#F2555A';
            if (d.role === 'upstream') return '#2BD496';
            if (d.role === 'dimmed' || d.filterDimmed) return '#181A20';
            if (d.file.inCycle) return '#D96BFF';
            if (d.file.isGodFile) return '#F5A623';
            return '#3E424D';
          }}
        />
      </ReactFlow>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        style={{ backgroundColor: color }}
        className="inline-block h-2 w-2 rounded-full"
      />
      <span>{label}</span>
    </span>
  );
}

export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
