'use client';

import React, { useState } from 'react';
import type { AnalyzeResponse } from '@/lib/analyzer/types';

export type GraphFilterMode = 'ALL' | 'HOTSPOTS' | 'CYCLES' | 'ORPHANS';

interface WorkspaceTopBarProps {
  data: AnalyzeResponse;
  filterMode: GraphFilterMode;
  selectedFile: string | null;
  switching: boolean;
  onChangeFilter: (mode: GraphFilterMode) => void;
  onResetToLanding: () => void;
  onQuickSwitchUrl: (url: string) => void;
}

export function WorkspaceTopBar({
  data,
  filterMode,
  selectedFile,
  switching,
  onChangeFilter,
  onResetToLanding,
  onQuickSwitchUrl,
}: WorkspaceTopBarProps) {
  const [copied, setCopied] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switchInput, setSwitchInput] = useState('');

  const { snapshot, cached, prAnalysis, rateLimitFallback } = data;
  const shortSha = snapshot.commitSha.slice(0, 7);
  const summary = snapshot.graph.summary;

  const filterItems: Array<{
    mode: GraphFilterMode;
    label: string;
    count: number;
  }> = [
    { mode: 'ALL', label: 'All', count: summary.fileCount },
    { mode: 'HOTSPOTS', label: 'Hotspots', count: summary.godFileCount },
    {
      mode: 'CYCLES',
      label: 'Cycles',
      count: snapshot.graph.nodes.filter((n) => n.inCycle).length,
    },
    { mode: 'ORPHANS', label: 'Orphans', count: summary.orphanCount },
  ];

  async function handleCopyShareLink() {
    if (typeof window === 'undefined') return;
    const shareUrl = new URL(window.location.origin + window.location.pathname);
    const targetParam = prAnalysis
      ? `https://github.com/${snapshot.owner}/${snapshot.repo}/pull/${prAnalysis.prNumber}`
      : `${snapshot.owner}/${snapshot.repo}`;
    shareUrl.searchParams.set('url', targetParam);
    if (selectedFile) {
      shareUrl.searchParams.set('focus', selectedFile);
    }

    try {
      await navigator.clipboard.writeText(shareUrl.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const input = document.createElement('input');
      input.value = shareUrl.toString();
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  function handleQuickSwitchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!switchInput.trim() || switching) return;
    onQuickSwitchUrl(switchInput.trim());
    setSwitcherOpen(false);
    setSwitchInput('');
  }

  return (
    <header className="relative flex h-13 shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0F1014] px-4">
      {/* Left: Brand + Repo Breadcrumb + Status + Switch */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onResetToLanding}
          title="Return to home"
          className="inline-flex cursor-pointer items-center gap-2 font-display text-[14px] font-semibold tracking-[-0.02em] text-[#FAFAFA] transition-opacity hover:opacity-80"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M5 12H11.5M11.5 12L17.5 6.5M11.5 12L17.5 17.5"
              stroke="#FAFAFA"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <circle cx="4.5" cy="12" r="2" fill="#2BD496" />
            <circle cx="11.5" cy="12" r="2.4" fill="#F5A623" />
            <circle cx="18" cy="6.2" r="2" fill="#F2555A" />
            <circle cx="18" cy="17.8" r="2" fill="#F2555A" />
          </svg>
          <span className="hidden sm:inline">RippleGraph</span>
        </button>

        <span className="text-[13px] text-white/[0.16]">/</span>

        {switcherOpen ? (
          <form
            onSubmit={handleQuickSwitchSubmit}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={switchInput}
              onChange={(e) => setSwitchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSwitcherOpen(false);
                  setSwitchInput('');
                }
              }}
              placeholder="owner/repo or PR URL..."
              autoFocus
              className="h-8 w-56 rounded-[6px] border border-white/[0.2] bg-[#09090B] px-2.5 font-mono-tabular text-[11.5px] text-[#FAFAFA] placeholder:text-[#606570] focus:border-white/[0.35] focus:outline-none"
            />
            <button
              type="submit"
              disabled={switching || !switchInput.trim()}
              className="h-8 cursor-pointer rounded-[6px] bg-[#FAFAFA] px-3 text-[11.5px] font-medium text-[#09090B] hover:bg-white/90 disabled:opacity-35"
            >
              {switching ? '...' : 'Open'}
            </button>
            <button
              type="button"
              onClick={() => setSwitcherOpen(false)}
              className="h-8 cursor-pointer rounded-[6px] px-2 text-[11px] text-[#606570] hover:text-[#FAFAFA]"
            >
              Cancel
            </button>
          </form>
        ) : (
          <div className="flex min-w-0 items-center gap-2 font-mono-tabular text-[12px]">
            <a
              href={
                prAnalysis
                  ? `https://github.com/${snapshot.owner}/${snapshot.repo}/pull/${prAnalysis.prNumber}`
                  : `https://github.com/${snapshot.owner}/${snapshot.repo}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="truncate font-medium text-[#FAFAFA] hover:underline"
            >
              {snapshot.owner}/{snapshot.repo}
              {prAnalysis ? `#${prAnalysis.prNumber}` : ''}
            </a>
            <span className="shrink-0 text-[11px] text-[#606570]">
              {shortSha}
            </span>

            <span
              title={
                rateLimitFallback
                  ? 'Served latest cached snapshot due to GitHub rate limit'
                  : cached
                    ? 'Served from PostgreSQL commit-SHA cache'
                    : 'Freshly analyzed from GitHub'
              }
              className="hidden shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#09090B] px-2 py-0.5 font-sans text-[10.5px] text-[#9A9FA9] sm:inline-flex"
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: cached ? '#2BD496' : '#F5A623' }}
              />
              {switching ? 'Scanning' : cached ? 'Cached' : 'Live'}
            </span>

            <button
              type="button"
              onClick={() => setSwitcherOpen(true)}
              className="hidden shrink-0 cursor-pointer rounded-[6px] border border-white/[0.08] px-2 py-0.5 font-sans text-[11px] text-[#9A9FA9] transition-colors hover:border-white/[0.2] hover:text-[#FAFAFA] md:inline-block"
            >
              Switch
            </button>
          </div>
        )}
      </div>

      {/* Center: Quiet Telemetry */}
      <div className="hidden items-center gap-5 xl:flex">
        <TelemetryItem label="Files" value={String(summary.fileCount)} />
        <TelemetryItem label="Edges" value={String(summary.edgeCount)} />
        <TelemetryItem
          label="Cycles"
          value={String(summary.cycleCount)}
          accent={summary.cycleCount > 0 ? '#D96BFF' : '#2BD496'}
        />
        <TelemetryItem
          label="Max blast"
          value={`${summary.maxBlastRadiusPct.toFixed(1)}%`}
          accent={summary.maxBlastRadiusPct >= 30 ? '#F2555A' : undefined}
        />
      </div>

      {/* Right: Filter Tabs + Share Button */}
      <div className="flex shrink-0 items-center gap-2.5">
        <div
          role="group"
          aria-label="Graph filter"
          className="flex items-center rounded-[7px] border border-white/[0.08] bg-[#09090B] p-0.5"
        >
          {filterItems.map(({ mode, label, count }) => {
            const active = filterMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeFilter(mode)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                  active
                    ? 'bg-white/[0.09] text-[#FAFAFA]'
                    : 'text-[#606570] hover:text-[#9A9FA9]'
                }`}
              >
                <span>{label}</span>
                <span className="font-mono-tabular text-[10px] text-[#606570]">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleCopyShareLink}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[11.5px] font-medium transition-colors ${
            copied
              ? 'bg-[#2BD496] text-[#09090B]'
              : 'bg-[#FAFAFA] text-[#09090B] hover:bg-white/90'
          }`}
        >
          <span>{copied ? 'Copied' : 'Share'}</span>
        </button>
      </div>
    </header>
  );
}

function TelemetryItem({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-[11.5px] text-[#606570]">{label}</span>
      <span
        style={accent ? { color: accent } : undefined}
        className="font-mono-tabular text-[12px] font-medium text-[#FAFAFA]"
      >
        {value}
      </span>
    </div>
  );
}
