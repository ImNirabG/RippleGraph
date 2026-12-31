'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ANALYZE_ENDPOINT, EXAMPLES_ENDPOINT } from '@/lib/apiConfig';
import type { ExampleRepo } from '@/lib/examples';
import type { AnalyzeResponse } from '@/lib/analyzer/types';
import { GraphCanvas } from './GraphCanvas';
import { InspectorDrawer } from './InspectorDrawer';
import { LandingHero } from './LandingHero';
import { type GraphFilterMode, WorkspaceTopBar } from './WorkspaceTopBar';

interface RippleGraphAppProps {
  initialExamples: ExampleRepo[];
  initialUrlParam?: string;
  initialFocusParam?: string | null;
}

function canonicalUrlFor(payload: AnalyzeResponse): string {
  return payload.prAnalysis
    ? `https://github.com/${payload.snapshot.owner}/${payload.snapshot.repo}/pull/${payload.prAnalysis.prNumber}`
    : `${payload.snapshot.owner}/${payload.snapshot.repo}`;
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function RippleGraphApp({
  initialExamples,
  initialUrlParam = '',
  initialFocusParam = null,
}: RippleGraphAppProps) {
  const [examples, setExamples] = useState<ExampleRepo[]>(initialExamples);
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(initialUrlParam));
  const [error, setError] = useState<string | null>(null);
  const [includeTests, setIncludeTests] = useState(false);
  const [filterMode, setFilterMode] = useState<GraphFilterMode>('ALL');
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [panTrigger, setPanTrigger] = useState(0);
  const [landingInitialUrl, setLandingInitialUrl] = useState(initialUrlParam);
  const didAutoRunRef = useRef(false);

  const syncBrowserUrl = useCallback(
    (targetUrl: string | null, focusFile: string | null) => {
      if (typeof window === 'undefined') return;
      const next = new URL(window.location.href);
      if (targetUrl) {
        next.searchParams.set('url', targetUrl);
      } else {
        next.searchParams.delete('url');
      }
      if (focusFile) {
        next.searchParams.set('focus', focusFile);
      } else {
        next.searchParams.delete('focus');
      }
      window.history.replaceState(null, '', next.toString());
    },
    []
  );

  const runAnalysis = useCallback(
    async (
      targetUrl: string,
      withTests: boolean,
      pendingFocus: string | null = null
    ) => {
      setLoading(true);
      setError(null);

      try {
        const res = await fetch(ANALYZE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: targetUrl, includeTests: withTests }),
        });

        const body = await parseJsonSafe<AnalyzeResponse & { error?: string }>(res);

        if (!res.ok || !body) {
          setError(body?.error ?? `Analysis failed with status ${res.status}.`);
          return;
        }

        setData(body);
        setFilterMode('ALL');

        const validFocus =
          pendingFocus &&
          body.snapshot.graph.nodes.some((n) => n.path === pendingFocus)
            ? pendingFocus
            : null;
        setSelectedFile(validFocus);
        if (validFocus) {
          setPanTrigger((v) => v + 1);
        }

        syncBrowserUrl(canonicalUrlFor(body), validFocus);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Network error while contacting /api/analyze.'
        );
      } finally {
        setLoading(false);
      }
    },
    [syncBrowserUrl]
  );

  useEffect(() => {
    let active = true;
    fetch(EXAMPLES_ENDPOINT)
      .then((res) => (res.ok ? parseJsonSafe<{ examples?: ExampleRepo[] }>(res) : null))
      .then((payload) => {
        if (active && payload?.examples && payload.examples.length > 0) {
          setExamples(payload.examples);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (didAutoRunRef.current) return;
    const search =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : null;
    const queryUrl = search?.get('url')?.trim() || initialUrlParam;
    const queryFocus = search?.get('focus')?.trim() || initialFocusParam;

    if (!queryUrl) return;
    didAutoRunRef.current = true;

    let cancelled = false;
    const loadingTimer = window.setTimeout(() => {
      if (cancelled) return;
      setLandingInitialUrl(queryUrl);
      setLoading(true);
    }, 0);

    fetch(ANALYZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: queryUrl, includeTests: false }),
    })
      .then(async (res) => {
        const body = await parseJsonSafe<AnalyzeResponse & { error?: string }>(res);
        if (cancelled) return;
        if (!res.ok || !body) {
          setError(body?.error ?? `Analysis failed with status ${res.status}.`);
          return;
        }
        setData(body);
        setFilterMode('ALL');
        const validFocus =
          queryFocus &&
          body.snapshot.graph.nodes.some((n) => n.path === queryFocus)
            ? queryFocus
            : null;
        setSelectedFile(validFocus);
        if (validFocus) {
          setPanTrigger((v) => v + 1);
        }
        syncBrowserUrl(canonicalUrlFor(body), validFocus);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Network error while contacting analyze service.'
        );
      })
      .finally(() => {
        window.clearTimeout(loadingTimer);
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(loadingTimer);
    };
  }, [initialFocusParam, initialUrlParam, syncBrowserUrl]);

  const handleSelectFileFromCanvas = useCallback(
    (filePath: string) => {
      setSelectedFile(filePath);
      if (data) {
        syncBrowserUrl(canonicalUrlFor(data), filePath);
      }
    },
    [data, syncBrowserUrl]
  );

  const handleSelectFileFromInspector = useCallback(
    (filePath: string) => {
      setSelectedFile(filePath);
      setPanTrigger((v) => v + 1);
      if (data) {
        syncBrowserUrl(canonicalUrlFor(data), filePath);
      }
    },
    [data, syncBrowserUrl]
  );

  const handleClearSelection = useCallback(() => {
    setSelectedFile(null);
    if (data) {
      syncBrowserUrl(canonicalUrlFor(data), null);
    }
  }, [data, syncBrowserUrl]);

  const handleChangeFilter = useCallback(
    (nextMode: GraphFilterMode) => {
      setFilterMode(nextMode);
      if (nextMode === 'ALL' || !selectedFile || !data) return;

      const node = data.snapshot.graph.nodes.find((n) => n.path === selectedFile);
      const stillMatches =
        node &&
        ((nextMode === 'HOTSPOTS' && node.isGodFile) ||
          (nextMode === 'CYCLES' && node.inCycle) ||
          (nextMode === 'ORPHANS' && node.isOrphan));

      if (!stillMatches) {
        setSelectedFile(null);
        syncBrowserUrl(canonicalUrlFor(data), null);
      }
    },
    [data, selectedFile, syncBrowserUrl]
  );

  const handleResetToLanding = useCallback(() => {
    setData(null);
    setSelectedFile(null);
    setFilterMode('ALL');
    setError(null);
    setLandingInitialUrl('');
    syncBrowserUrl(null, null);
  }, [syncBrowserUrl]);

  if (!data) {
    return (
      <LandingHero
        key={landingInitialUrl || 'landing'}
        examples={examples}
        initialUrl={landingInitialUrl}
        includeTests={includeTests}
        loading={loading}
        error={error}
        onToggleIncludeTests={setIncludeTests}
        onAnalyze={(url, withTests) => void runAnalysis(url, withTests, null)}
      />
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#09090B]">
      <WorkspaceTopBar
        data={data}
        filterMode={filterMode}
        selectedFile={selectedFile}
        switching={loading}
        onChangeFilter={handleChangeFilter}
        onResetToLanding={handleResetToLanding}
        onQuickSwitchUrl={(url) => void runAnalysis(url, includeTests, null)}
      />

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-[#F2555A]/35 bg-[#F2555A]/[0.07] px-4 py-2 text-[12px] text-[#FAFAFA]"
        >
          <span>
            <span className="mr-2 font-medium text-[#F2555A]">Error:</span>
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="cursor-pointer text-[11px] text-[#9A9FA9] hover:text-[#FAFAFA]"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <GraphCanvas
          data={data}
          filterMode={filterMode}
          selectedFile={selectedFile}
          panTrigger={panTrigger}
          onSelectFile={handleSelectFileFromCanvas}
          onClearSelection={handleClearSelection}
        />

        <InspectorDrawer
          data={data}
          selectedFile={selectedFile}
          onSelectFile={handleSelectFileFromInspector}
          onClearSelection={handleClearSelection}
        />
      </div>
    </div>
  );
}
