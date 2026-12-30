'use client';

import React, { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { FileMetrics } from '@/lib/analyzer/types';

export type NodeVisualRole =
  | 'default'
  | 'origin'
  | 'downstream'
  | 'upstream'
  | 'dimmed';

export interface FileNodeData extends Record<string, unknown> {
  file: FileMetrics;
  role: NodeVisualRole;
  hopDepth: number | null;
  isPrOrigin: boolean;
  filterDimmed: boolean;
}

export type FileFlowNode = Node<FileNodeData, 'fileNode'>;

function truncateDirectory(dir: string): string {
  if (dir === '/') return 'root';
  if (dir.length <= 24) return dir;
  return `.../${dir.split('/').slice(-2).join('/')}`;
}

function FileNodeComponent({ data }: NodeProps<FileFlowNode>) {
  const { file, role, hopDepth, isPrOrigin, filterDimmed } = data;
  const isDimmed = role === 'dimmed' || filterDimmed;

  let borderColor = 'rgba(255, 255, 255, 0.08)';
  let bgColor = '#14151A';
  let dotColor = 'rgba(255, 255, 255, 0.2)';
  let tagText: string | null = null;
  let tagColor = '#606570';
  let barColor = 'rgba(255, 255, 255, 0.3)';

  if (role === 'origin') {
    borderColor = 'rgba(245, 166, 35, 0.72)';
    bgColor = 'rgba(245, 166, 35, 0.09)';
    dotColor = '#F5A623';
    tagText = isPrOrigin ? 'PR origin' : 'origin';
    tagColor = '#F5A623';
    barColor = '#F5A623';
  } else if (role === 'downstream') {
    borderColor = 'rgba(242, 85, 90, 0.62)';
    bgColor = 'rgba(242, 85, 90, 0.08)';
    dotColor = '#F2555A';
    tagText = hopDepth !== null ? `D+${hopDepth}` : 'impact';
    tagColor = '#F2555A';
    barColor = '#F2555A';
  } else if (role === 'upstream') {
    borderColor = 'rgba(43, 212, 150, 0.5)';
    bgColor = 'rgba(43, 212, 150, 0.06)';
    dotColor = '#2BD496';
    tagText = 'upstream';
    tagColor = '#2BD496';
    barColor = '#2BD496';
  } else if (file.inCycle) {
    borderColor = 'rgba(217, 107, 255, 0.52)';
    bgColor = 'rgba(217, 107, 255, 0.06)';
    dotColor = '#D96BFF';
    tagText = 'cycle';
    tagColor = '#D96BFF';
    barColor = '#D96BFF';
  } else if (file.isGodFile) {
    borderColor = 'rgba(245, 166, 35, 0.42)';
    bgColor = '#16161C';
    dotColor = '#F5A623';
    tagText = 'hotspot';
    tagColor = '#F5A623';
    barColor = '#F5A623';
  } else if (file.blastRadiusPct >= 25) {
    barColor = 'rgba(242, 85, 90, 0.75)';
  }

  const clampedBlast = Math.min(100, Math.max(0, file.blastRadiusPct));

  return (
    <div
      style={{
        width: 236,
        height: 74,
        backgroundColor: bgColor,
        borderColor,
        opacity: isDimmed ? 0.15 : 1,
      }}
      className="relative flex flex-col justify-between rounded-[8px] border px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-150 hover:border-white/[0.24]"
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!-left-[3px]"
      />

      {/* Row 1: Directory + Quiet Signal Label */}
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono-tabular text-[9.5px] text-[#606570]">
          {truncateDirectory(file.directory)}
        </span>

        {tagText ? (
          <span
            style={{ color: tagColor }}
            className="shrink-0 font-mono-tabular text-[9.5px] font-medium"
          >
            {tagText}
          </span>
        ) : (
          <span className="shrink-0 font-mono-tabular text-[9.5px] text-[#606570]">
            {file.language}
          </span>
        )}
      </div>

      {/* Row 2: Status Dot + Filename */}
      <div className="flex items-center gap-2">
        <span
          style={{ backgroundColor: dotColor }}
          className="h-1.5 w-1.5 shrink-0 rounded-full"
        />
        <span
          title={file.path}
          className="truncate font-mono-tabular text-[12px] font-medium leading-tight text-[#FAFAFA]"
        >
          {file.name}
        </span>
      </div>

      {/* Row 3: Minimal Telemetry */}
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.05] pt-1.5">
        <span className="shrink-0 font-mono-tabular text-[10px] text-[#606570]">
          {file.fanIn} in · {file.fanOut} out
        </span>

        <div className="flex items-center gap-1.5">
          <div className="h-[2px] w-10 overflow-hidden rounded-full bg-white/[0.07]">
            <div
              style={{
                width: `${clampedBlast}%`,
                backgroundColor: barColor,
              }}
              className="h-full rounded-full"
            />
          </div>
          <span className="w-[30px] text-right font-mono-tabular text-[10px] text-[#9A9FA9]">
            {file.blastRadiusPct.toFixed(0)}%
          </span>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!-right-[3px]"
      />
    </div>
  );
}

export const FileNode = memo(FileNodeComponent);
