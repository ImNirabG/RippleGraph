'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { ExampleRepo } from '@/app/api/examples/route';
import { InteractivePreviewSchematic } from './InteractivePreviewSchematic';

interface LandingHeroProps {
  examples: ExampleRepo[];
  initialUrl: string;
  includeTests: boolean;
  loading: boolean;
  error: string | null;
  onToggleIncludeTests: (next: boolean) => void;
  onAnalyze: (url: string, includeTests: boolean) => void;
}

const SCAN_STAGES = [
  'Resolving commit SHA',
  'Checking Postgres cache',
  'Fetching raw source files',
  'Parsing imports and cycles',
];

export function LandingHero({
  examples,
  initialUrl,
  includeTests,
  loading,
  error,
  onToggleIncludeTests,
  onAnalyze,
}: LandingHeroProps) {
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [scanStageIdx, setScanStageIdx] = useState(0);

  const detectedMode = useMemo(() => {
    const trimmed = urlInput.trim();
    if (!trimmed) return null;
    if (/\/pull\/\d+/i.test(trimmed) || /^[^/\s#]+\/[^/\s#]+#\d+$/.test(trimmed)) {
      return 'Pull Request';
    }
    if (trimmed.includes('/')) {
      return 'Repository';
    }
    return null;
  }, [urlInput]);

  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => {
      setScanStageIdx((prev) => (prev < SCAN_STAGES.length - 1 ? prev + 1 : prev));
    }, 850);
    return () => clearInterval(timer);
  }, [loading]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim() || loading) return;
    setScanStageIdx(0);
    onAnalyze(urlInput.trim(), includeTests);
  }

  function handleExampleClick(slug: string) {
    if (loading) return;
    setUrlInput(slug);
    setScanStageIdx(0);
    onAnalyze(slug, includeTests);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#09090B] text-[#FAFAFA]">
      {/* Minimal Floating Header */}
      <header className="mx-auto flex h-16 w-full max-w-[1140px] items-center justify-between px-6">
        <div className="flex items-center gap-2.5">
          <svg
            width="18"
            height="18"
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
          <span className="font-display text-[15px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
            RippleGraph
          </span>
        </div>

        <div className="flex items-center gap-5 text-[13px] text-[#9A9FA9]">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleExampleClick('pmndrs/zustand')}
            className="cursor-pointer transition-colors hover:text-[#FAFAFA] disabled:opacity-40"
          >
            Live demo
          </button>
          <span className="text-[#606570]">No login required</span>
        </div>
      </header>

      {/* Editorial Centered Hero */}
      <main className="mx-auto flex w-full max-w-[1140px] flex-1 flex-col px-6 pb-16 pt-12 sm:pt-18">
        <div className="mx-auto flex max-w-[660px] flex-col items-center text-center">
          <h1 className="font-display text-[42px] font-semibold leading-[1.04] tracking-[-0.04em] text-[#FAFAFA] sm:text-[60px]">
            Know what breaks before you merge.
          </h1>

          <p className="mt-5 max-w-[520px] text-[16px] leading-[1.6] text-[#9A9FA9] sm:text-[17px]">
            Paste any public GitHub repo or Pull Request URL to map real static
            imports, transitive blast radius, and circular dependencies.
          </p>

          {/* Unified Flagship Command Bar */}
          <form onSubmit={handleSubmit} className="mt-9 w-full max-w-[600px]">
            <div className="flex items-center gap-2 rounded-[10px] border border-white/[0.11] bg-[#111216] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_14px_40px_rgba(0,0,0,0.45)] transition-colors focus-within:border-white/[0.26]">
              <input
                id="repo-url-input"
                type="text"
                aria-label="GitHub repository or Pull Request URL"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="github.com/owner/repo or /pull/123"
                disabled={loading}
                autoFocus
                className="h-10 min-w-0 flex-1 bg-transparent px-3 font-mono-tabular text-[13px] text-[#FAFAFA] placeholder:text-[#606570] focus:outline-none disabled:opacity-50"
              />

              {detectedMode && !loading && (
                <span className="hidden shrink-0 rounded-[5px] bg-white/[0.06] px-2 py-1 font-mono-tabular text-[10.5px] text-[#9A9FA9] sm:inline-block">
                  {detectedMode}
                </span>
              )}

              <button
                type="submit"
                disabled={loading || !urlInput.trim()}
                className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-[7px] bg-[#FAFAFA] px-5 text-[13px] font-medium text-[#09090B] transition-colors hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-35"
              >
                {loading ? 'Analyzing...' : 'Analyze'}
              </button>
            </div>

            {/* Quiet Quick-Try Row */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 px-1 text-[12.5px]">
              <div className="flex flex-wrap items-center gap-2 text-[#606570]">
                <span>Try</span>
                {examples.map((ex, idx) => (
                  <React.Fragment key={ex.slug}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleExampleClick(ex.slug)}
                      className="cursor-pointer font-mono-tabular text-[12px] text-[#9A9FA9] underline-offset-4 transition-colors hover:text-[#FAFAFA] hover:underline disabled:opacity-40"
                    >
                      {ex.label}
                    </button>
                    {idx < examples.length - 1 && (
                      <span className="text-white/[0.14]">·</span>
                    )}
                  </React.Fragment>
                ))}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 select-none text-[12px] text-[#606570] transition-colors hover:text-[#9A9FA9]">
                <input
                  type="checkbox"
                  checked={includeTests}
                  onChange={(e) => onToggleIncludeTests(e.target.checked)}
                  disabled={loading}
                  className="h-3.5 w-3.5 rounded-[3px] border border-white/20 bg-[#111216] accent-[#FAFAFA]"
                />
                <span>Include tests</span>
              </label>
            </div>
          </form>

          {/* Subtle Scan Progress */}
          {loading && (
            <div className="mt-5 w-full max-w-[600px] rounded-[8px] border border-white/[0.08] bg-[#0F1014] px-4 py-3 text-left">
              <div className="flex items-center justify-between text-[12px]">
                <span className="flex items-center gap-2 text-[#FAFAFA]">
                  <span className="animate-subtle-pulse h-1.5 w-1.5 rounded-full bg-[#F5A623]" />
                  {SCAN_STAGES[scanStageIdx]}
                </span>
                <span className="font-mono-tabular text-[11px] text-[#606570]">
                  {scanStageIdx + 1} / {SCAN_STAGES.length}
                </span>
              </div>
              <div className="mt-2.5 h-[2px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  style={{
                    width: `${((scanStageIdx + 1) / SCAN_STAGES.length) * 100}%`,
                  }}
                  className="h-full bg-[#FAFAFA] transition-all duration-300"
                />
              </div>
            </div>
          )}

          {/* Clean Error State */}
          {error && !loading && (
            <div
              role="alert"
              className="mt-5 w-full max-w-[600px] rounded-[8px] border border-[#F2555A]/40 bg-[#F2555A]/[0.07] px-4 py-3 text-left text-[13px] text-[#FAFAFA]"
            >
              <span className="mr-2 font-medium text-[#F2555A]">Error:</span>
              {error}
            </div>
          )}
        </div>

        {/* Wide Flagship Live Product Window */}
        <section aria-label="Interactive dependency graph preview" className="mt-14">
          <InteractivePreviewSchematic />
        </section>

        {/* Quiet Single-Line Spec Footer */}
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-6 text-[12px] text-[#606570]">
          <span>
            Static JS, TypeScript &amp; Python import resolution with zero guessed edges.
          </span>
          <span className="font-mono-tabular">
            Reverse BFS · Tarjan SCC · Commit-SHA Postgres cache
          </span>
        </footer>
      </main>
    </div>
  );
}
