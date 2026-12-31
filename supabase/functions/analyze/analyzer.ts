import { generateOptionalClusterSummary } from './clusterSummary.ts';
import {
  fetchRepoSourceFiles,
  GitHubRateLimitError,
  resolvePrHead,
  resolveRepoHead,
  type FetcherOptions,
} from './githubFetcher.ts';
import {
  buildGraphPayload,
  computeGraphBlastRadius,
  computePrRiskScore,
  type RawEdge,
} from './graphMetrics.ts';
import { parseFileImports, type TsConfigPathMapping } from './importParser.ts';
import { parseGitHubUrl } from './parseGitHubUrl.ts';
import {
  findLatestRepoSnapshot,
  findPrAnalysis,
  findRepoSnapshot,
  savePrAnalysis,
  saveRepoSnapshot,
} from './repository.ts';
import type { AnalyzeResponse, GraphPayload, RepoSnapshotRecord } from './types.ts';

export interface AnalyzeOptions {
  includeTests?: boolean;
  commitSha?: string;
  fetcherOptions?: FetcherOptions;
}

export function analyzeSourceFiles(
  files: Array<{ path: string; content: string }>,
  tsConfig?: TsConfigPathMapping,
  meta?: {
    truncated?: boolean;
    totalSourceFilesDiscovered?: number;
    includedTests?: boolean;
  }
): GraphPayload {
  const filePaths = files.map((file) => file.path);
  const fileSet = new Set(filePaths);
  const rawEdges: RawEdge[] = [];

  for (const file of files) {
    const targets = parseFileImports(file.path, file.content, fileSet, tsConfig);
    for (const target of targets) {
      rawEdges.push({ source: file.path, target });
    }
  }

  return buildGraphPayload(filePaths, rawEdges, {
    truncated: meta?.truncated ?? false,
    totalSourceFilesDiscovered: meta?.totalSourceFilesDiscovered ?? filePaths.length,
    includedTests: meta?.includedTests ?? false,
  });
}

async function getOrBuildSnapshot(params: {
  owner: string;
  repo: string;
  fetchOwner?: string;
  fetchRepo?: string;
  commitSha: string;
  defaultBranch: string;
  includeTests: boolean;
  priorityFiles?: string[];
  fetcherOptions?: FetcherOptions;
}): Promise<{ snapshot: RepoSnapshotRecord; cached: boolean }> {
  const cachedSnapshot = await findRepoSnapshot(
    params.owner,
    params.repo,
    params.commitSha
  );

  if (
    cachedSnapshot &&
    cachedSnapshot.graph.summary.includedTests === params.includeTests
  ) {
    return { snapshot: cachedSnapshot, cached: true };
  }

  const fetched = await fetchRepoSourceFiles(
    params.fetchOwner ?? params.owner,
    params.fetchRepo ?? params.repo,
    params.commitSha,
    params.includeTests,
    params.priorityFiles ?? [],
    params.fetcherOptions
  );

  const graph = analyzeSourceFiles(fetched.files, fetched.tsConfig, {
    truncated: fetched.truncated,
    totalSourceFilesDiscovered: fetched.totalSourceFilesDiscovered,
    includedTests: params.includeTests,
  });

  const saved = await saveRepoSnapshot({
    owner: params.owner,
    repo: params.repo,
    commitSha: params.commitSha,
    defaultBranch: params.defaultBranch,
    graph,
  });

  return { snapshot: saved, cached: false };
}

export async function analyzeGitHubTarget(
  rawUrl: string,
  options: AnalyzeOptions = {}
): Promise<AnalyzeResponse> {
  const target = parseGitHubUrl(rawUrl);
  const includeTests = options.includeTests ?? false;

  if (target.kind === 'repo' && options.commitSha) {
    const cachedDirect = await findRepoSnapshot(
      target.owner,
      target.repo,
      options.commitSha
    );
    if (
      cachedDirect &&
      cachedDirect.graph.summary.includedTests === includeTests
    ) {
      const aiClusterSummary = await generateOptionalClusterSummary(
        cachedDirect.owner,
        cachedDirect.repo,
        cachedDirect.graph
      );
      return {
        mode: 'repo',
        cached: true,
        snapshot: cachedDirect,
        prAnalysis: null,
        aiClusterSummary,
      };
    }
  }

  if (target.kind === 'repo') {
    let head;
    try {
      head = await resolveRepoHead(target.owner, target.repo, options.fetcherOptions);
    } catch (error) {
      if (error instanceof GitHubRateLimitError) {
        const fallback = await findLatestRepoSnapshot(target.owner, target.repo);
        if (fallback) {
          return {
            mode: 'repo',
            cached: true,
            rateLimitFallback: true,
            snapshot: fallback,
            prAnalysis: null,
            aiClusterSummary: null,
          };
        }
      }
      throw error;
    }

    const { snapshot, cached } = await getOrBuildSnapshot({
      owner: head.owner,
      repo: head.repo,
      commitSha: head.commitSha,
      defaultBranch: head.defaultBranch,
      includeTests,
      fetcherOptions: options.fetcherOptions,
    });

    const aiClusterSummary = await generateOptionalClusterSummary(
      snapshot.owner,
      snapshot.repo,
      snapshot.graph
    );

    return {
      mode: 'repo',
      cached,
      snapshot,
      prAnalysis: null,
      aiClusterSummary,
    };
  }

  const prNumber = target.prNumber!;
  const prHead = await resolvePrHead(
    target.owner,
    target.repo,
    prNumber,
    options.fetcherOptions
  );

  const { snapshot, cached: snapshotCached } = await getOrBuildSnapshot({
    owner: prHead.owner,
    repo: prHead.repo,
    fetchOwner: prHead.headRepoOwner,
    fetchRepo: prHead.headRepoName,
    commitSha: prHead.headSha,
    defaultBranch: prHead.defaultBranch,
    includeTests,
    priorityFiles: prHead.changedFiles,
    fetcherOptions: options.fetcherOptions,
  });

  const cachedPr = await findPrAnalysis(
    prHead.owner,
    prHead.repo,
    prHead.prNumber,
    prHead.headSha,
    snapshot.graph,
    prHead.prTitle
  );

  if (cachedPr) {
    const aiClusterSummary = await generateOptionalClusterSummary(
      snapshot.owner,
      snapshot.repo,
      snapshot.graph
    );
    return {
      mode: 'pr',
      cached: snapshotCached,
      snapshot,
      prAnalysis: cachedPr,
      aiClusterSummary,
    };
  }

  const nodePathSet = new Set(snapshot.graph.nodes.map((n) => n.path));
  const changedInGraph = prHead.changedFiles.filter((file) => nodePathSet.has(file));
  const blast = computeGraphBlastRadius(snapshot.graph, changedInGraph);
  const { riskScore } = computePrRiskScore(
    snapshot.graph,
    changedInGraph,
    blast.transitiveDependents
  );

  const savedPr = await savePrAnalysis({
    owner: prHead.owner,
    repo: prHead.repo,
    prNumber: prHead.prNumber,
    headSha: prHead.headSha,
    changedFiles: changedInGraph,
    blastRadiusFiles: blast.transitiveDependents,
    riskScore,
    graph: snapshot.graph,
    prTitle: prHead.prTitle,
  });

  const aiClusterSummary = await generateOptionalClusterSummary(
    snapshot.owner,
    snapshot.repo,
    snapshot.graph
  );

  return {
    mode: 'pr',
    cached: false,
    snapshot,
    prAnalysis: savedPr,
    aiClusterSummary,
  };
}
