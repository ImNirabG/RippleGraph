import { getSourceLanguage, parseTsConfigPaths, type TsConfigPathMapping } from './importParser.ts';

export const MAX_SOURCE_FILES = 250;
export const RAW_FETCH_CONCURRENCY = 12;

export class GitHubApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

export class GitHubRateLimitError extends GitHubApiError {
  resetAt: string | null;

  constructor(resetAt: string | null) {
    const resetMsg = resetAt ? ` Resets at ${resetAt}.` : '';
    super(
      `GitHub API rate limit exceeded (60 req/hr unauthenticated).${resetMsg} Set GITHUB_TOKEN in your environment for 5,000 req/hr, or wait for cached snapshots.`,
      429
    );
    this.name = 'GitHubRateLimitError';
    this.resetAt = resetAt;
  }
}

export class GitHubNotFoundError extends GitHubApiError {
  constructor(message: string) {
    super(message, 404);
    this.name = 'GitHubNotFoundError';
  }
}

export interface RepoHeadInfo {
  owner: string;
  repo: string;
  defaultBranch: string;
  commitSha: string;
}

export interface PrHeadInfo {
  owner: string;
  repo: string;
  headRepoOwner: string;
  headRepoName: string;
  prNumber: number;
  headSha: string;
  defaultBranch: string;
  prTitle: string;
  changedFiles: string[];
}

export interface FetchedRepoFiles {
  files: Array<{ path: string; content: string }>;
  tsConfig?: TsConfigPathMapping;
  truncated: boolean;
  totalSourceFilesDiscovered: number;
}

export interface FetcherOptions {
  githubToken?: string;
  fetchImpl?: typeof fetch;
}

const IGNORED_SEGMENTS = new Set([
  'node_modules',
  'dist',
  'build',
  '.next',
  'out',
  'vendor',
  'venv',
  '.venv',
  '__pycache__',
  'coverage',
  '.git',
  '.turbo',
  '.cache',
  '.output',
  'storybook-static',
  'docs',
  'examples',
  'benchmarks',
  'fixtures',
]);

const TEST_DIR_SEGMENTS = new Set([
  'tests',
  '__tests__',
  'test',
  'spec',
  'specs',
  'e2e',
  '__mocks__',
  '__fixtures__',
]);

export function isTestFile(filePath: string): boolean {
  const parts = filePath.toLowerCase().split('/');
  for (let i = 0; i < parts.length - 1; i++) {
    if (TEST_DIR_SEGMENTS.has(parts[i])) return true;
  }
  const base = parts[parts.length - 1];
  return (
    /\.(test|spec)\.[cm]?[jt]sx?$/i.test(base) ||
    /^test_.*\.py$/i.test(base) ||
    /_test\.py$/i.test(base) ||
    base === 'conftest.py'
  );
}

export function isIgnoredPath(filePath: string, includeTests: boolean): boolean {
  const segments = filePath.split('/');
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i].toLowerCase();
    if (IGNORED_SEGMENTS.has(seg)) return true;
  }

  const base = segments[segments.length - 1].toLowerCase();
  if (base.endsWith('.min.js') || base.endsWith('.bundle.js') || base.endsWith('.d.ts')) {
    return true;
  }

  if (!includeTests && isTestFile(filePath)) {
    return true;
  }

  return false;
}

/**
 * Assigns priority score so top-250 selection favors core source directories
 * (`src/`, `app/`, `lib/`, `packages/`) and shallower architectural modules.
 */
export function scoreSourcePath(filePath: string): number {
  const lower = filePath.toLowerCase();
  let score = 0;

  if (lower.startsWith('src/') || lower.includes('/src/')) score += 100;
  else if (lower.startsWith('app/') || lower.includes('/app/')) score += 90;
  else if (lower.startsWith('lib/') || lower.includes('/lib/')) score += 85;
  else if (lower.startsWith('packages/')) score += 80;
  else score += 40;

  const depth = filePath.split('/').length;
  score -= depth * 3;

  if (isTestFile(filePath)) score -= 50;

  return score;
}

function buildGitHubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RippleGraph-Analyzer/1.0 (https://ripplegraph.ca)',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const resolvedToken = token ?? Deno.env.get('GITHUB_TOKEN')?.trim();
  if (resolvedToken) {
    headers.Authorization = `Bearer ${resolvedToken}`;
  }

  return headers;
}

async function githubJsonFetch<T>(
  url: string,
  options: FetcherOptions = {}
): Promise<T> {
  const fetchFn = options.fetchImpl ?? fetch;
  const response = await fetchFn(url, {
    headers: buildGitHubHeaders(options.githubToken),
    cache: 'no-store',
  });

  if (response.status === 403 || response.status === 429) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    const resetEpoch = response.headers.get('x-ratelimit-reset');
    if (response.status === 429 || remaining === '0') {
      const resetAt = resetEpoch
        ? new Date(Number(resetEpoch) * 1000).toISOString()
        : null;
      throw new GitHubRateLimitError(resetAt);
    }
  }

  if (response.status === 404) {
    throw new GitHubNotFoundError(
      'Repository or Pull Request not found. Make sure it exists and is public.'
    );
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new GitHubApiError(
      `GitHub API error (${response.status}): ${detail.slice(0, 200)}`,
      response.status
    );
  }

  return (await response.json()) as T;
}

export async function resolveRepoHead(
  owner: string,
  repo: string,
  options: FetcherOptions = {}
): Promise<RepoHeadInfo> {
  const repoMeta = await githubJsonFetch<{
    default_branch: string;
    owner?: { login?: string };
    name?: string;
  }>(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, options);

  const canonicalOwner = repoMeta.owner?.login ?? owner;
  const canonicalRepo = repoMeta.name ?? repo;
  const defaultBranch = repoMeta.default_branch || 'main';

  const commitMeta = await githubJsonFetch<{ sha: string }>(
    `https://api.github.com/repos/${encodeURIComponent(canonicalOwner)}/${encodeURIComponent(canonicalRepo)}/commits/${encodeURIComponent(defaultBranch)}`,
    options
  );

  return {
    owner: canonicalOwner,
    repo: canonicalRepo,
    defaultBranch,
    commitSha: commitMeta.sha,
  };
}

export async function resolvePrHead(
  owner: string,
  repo: string,
  prNumber: number,
  options: FetcherOptions = {}
): Promise<PrHeadInfo> {
  const prMeta = await githubJsonFetch<{
    title: string;
    head: {
      sha: string;
      repo?: { owner?: { login?: string }; name?: string } | null;
    };
    base: { ref: string; repo?: { owner?: { login?: string }; name?: string; default_branch?: string } };
  }>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}`,
    options
  );

  const canonicalOwner = prMeta.base?.repo?.owner?.login ?? owner;
  const canonicalRepo = prMeta.base?.repo?.name ?? repo;
  const headRepoOwner = prMeta.head?.repo?.owner?.login ?? canonicalOwner;
  const headRepoName = prMeta.head?.repo?.name ?? canonicalRepo;
  const defaultBranch = prMeta.base?.repo?.default_branch ?? prMeta.base?.ref ?? 'main';

  const changedFiles: string[] = [];
  // Fetch up to 3 pages (300 files) of PR diffs
  for (let page = 1; page <= 3; page++) {
    const pageFiles = await githubJsonFetch<Array<{ filename: string; status: string }>>(
      `https://api.github.com/repos/${encodeURIComponent(canonicalOwner)}/${encodeURIComponent(canonicalRepo)}/pulls/${prNumber}/files?per_page=100&page=${page}`,
      options
    );
    for (const entry of pageFiles) {
      if (entry.status !== 'removed') {
        changedFiles.push(entry.filename);
      }
    }
    if (pageFiles.length < 100) break;
  }

  return {
    owner: canonicalOwner,
    repo: canonicalRepo,
    headRepoOwner,
    headRepoName,
    prNumber,
    headSha: prMeta.head.sha,
    defaultBranch,
    prTitle: prMeta.title,
    changedFiles: Array.from(new Set(changedFiles)).sort(),
  };
}

async function fetchRawFile(
  owner: string,
  repo: string,
  sha: string,
  filePath: string,
  options: FetcherOptions = {}
): Promise<string | null> {
  const fetchFn = options.fetchImpl ?? fetch;
  const encodedPath = filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(sha)}/${encodedPath}`;

  try {
    const res = await fetchFn(rawUrl, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current]);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

export async function fetchRepoSourceFiles(
  owner: string,
  repo: string,
  commitSha: string,
  includeTests: boolean,
  priorityFiles: string[] = [],
  options: FetcherOptions = {}
): Promise<FetchedRepoFiles> {
  const treeResponse = await githubJsonFetch<{
    tree: Array<{ path: string; type: string; size?: number }>;
    truncated?: boolean;
  }>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(commitSha)}?recursive=1`,
    options
  );

  const blobs = treeResponse.tree.filter((entry) => entry.type === 'blob');

  const tsConfigEntry = blobs.find(
    (entry) => entry.path === 'tsconfig.json' || entry.path === 'jsconfig.json'
  );

  const eligiblePaths = blobs
    .filter((entry) => {
      if (!getSourceLanguage(entry.path)) return false;
      if (isIgnoredPath(entry.path, includeTests)) return false;
      if (typeof entry.size === 'number' && entry.size > 512_000) return false;
      return true;
    })
    .map((entry) => entry.path);

  const totalSourceFilesDiscovered = eligiblePaths.length;
  const prioritySet = new Set(priorityFiles);

  eligiblePaths.sort((a, b) => {
    const aPriority = prioritySet.has(a) ? 1 : 0;
    const bPriority = prioritySet.has(b) ? 1 : 0;
    if (bPriority !== aPriority) return bPriority - aPriority;

    const scoreDiff = scoreSourcePath(b) - scoreSourcePath(a);
    if (scoreDiff !== 0) return scoreDiff;
    return a.localeCompare(b);
  });

  const selectedPaths = eligiblePaths.slice(0, MAX_SOURCE_FILES);
  const truncated = totalSourceFilesDiscovered > MAX_SOURCE_FILES;

  const tsConfigPromise = tsConfigEntry
    ? fetchRawFile(owner, repo, commitSha, tsConfigEntry.path, options).then((raw) =>
        raw ? parseTsConfigPaths(raw) : undefined
      )
    : Promise.resolve(undefined);

  const [tsConfig, fetchedContents] = await Promise.all([
    tsConfigPromise,
    mapWithConcurrency(selectedPaths, RAW_FETCH_CONCURRENCY, async (filePath) => {
      const content = await fetchRawFile(owner, repo, commitSha, filePath, options);
      return content !== null ? { path: filePath, content } : null;
    }),
  ]);

  const files = fetchedContents.filter(
    (item): item is { path: string; content: string } => item !== null
  );

  return {
    files,
    tsConfig,
    truncated,
    totalSourceFilesDiscovered,
  };
}
