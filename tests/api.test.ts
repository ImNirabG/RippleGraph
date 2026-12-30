import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getExamples } from '@/app/api/examples/route';
import { POST as postAnalyze } from '@/app/api/analyze/route';
import { analyzeGitHubTarget } from '@/lib/analyzer';
import { closePool, ensureSchema, getPool } from '@/lib/db/pool';
import { findPrAnalysis, findRepoSnapshot } from '@/lib/db/repository';

let pgliteInstance: PGlite | null = null;
let socketServer: PGLiteSocketServer | null = null;

async function canConnectToPostgres(connectionString: string): Promise<boolean> {
  const probe = new Pool({
    connectionString,
    connectionTimeoutMillis: 1500,
  });
  try {
    await probe.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => {});
  }
}

/**
 * Deterministic mock fetch for GitHub REST + raw.githubusercontent.com
 * so integration tests validate real SQL persistence and caching without external flakiness.
 */
function createMockGitHubFetch() {
  const calls: string[] = [];
  const commitSha = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
  const prHeadSha = 'f9e8d7c6b5a43210fedcba9876543210abcdef12';

  const fileFixtures: Record<string, string> = {
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: { '@/*': ['./src/*'] },
      },
    }),
    'src/core/config.ts': `export const CONFIG = { version: 1 };`,
    'src/core/store.ts': `import { CONFIG } from './config';\nexport const store = { CONFIG };`,
    'src/features/a.ts': `import { store } from '@/core/store';\nimport { b } from './b';\nexport const a = () => [store, b];`,
    'src/features/b.ts': `import { a } from './a';\nexport const b = () => a;`,
    'src/app/index.ts': `import { a } from '../features/a';\nexport const main = () => a();`,
  };

  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    calls.push(url);

    // Repo metadata
    if (url === 'https://api.github.com/repos/acme/demo-repo') {
      return new Response(
        JSON.stringify({
          owner: { login: 'acme' },
          name: 'demo-repo',
          default_branch: 'main',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Branch head commit
    if (url === 'https://api.github.com/repos/acme/demo-repo/commits/main') {
      return new Response(JSON.stringify({ sha: commitSha }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // PR metadata
    if (url === 'https://api.github.com/repos/acme/demo-repo/pulls/42') {
      return new Response(
        JSON.stringify({
          title: 'Refactor core store initialization',
          head: { sha: prHeadSha },
          base: {
            ref: 'main',
            repo: {
              owner: { login: 'acme' },
              name: 'demo-repo',
              default_branch: 'main',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // PR changed files
    if (url.startsWith('https://api.github.com/repos/acme/demo-repo/pulls/42/files')) {
      return new Response(
        JSON.stringify([{ filename: 'src/core/config.ts', status: 'modified' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Recursive Git tree
    if (url.includes('/git/trees/')) {
      return new Response(
        JSON.stringify({
          tree: Object.keys(fileFixtures).map((p) => ({
            path: p,
            type: 'blob',
            size: fileFixtures[p].length,
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Raw file contents
    if (url.startsWith('https://raw.githubusercontent.com/acme/demo-repo/')) {
      const parts = url.split('/');
      const filePath = parts.slice(6).map(decodeURIComponent).join('/');
      if (filePath in fileFixtures) {
        return new Response(fileFixtures[filePath], { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    }

    return new Response('Not Found', { status: 404 });
  };

  return { mockFetch, calls, commitSha, prHeadSha };
}

beforeAll(async () => {
  const configuredUrl =
    process.env.DATABASE_URL ||
    'postgresql://ripplegraph:ripplegraph@localhost:5432/ripplegraph';

  const hasExternalPostgres = await canConnectToPostgres(configuredUrl);

  if (hasExternalPostgres) {
    process.env.DATABASE_URL = configuredUrl;
  } else {
    // Boot an in-process PostgreSQL engine over TCP so raw pg.Pool runs real Postgres wire protocol
    pgliteInstance = new PGlite();
    await pgliteInstance.waitReady;
    socketServer = new PGLiteSocketServer({
      db: pgliteInstance,
      host: '127.0.0.1',
      port: 0,
    });
    await socketServer.start();
    const conn = socketServer.getServerConn();
    process.env.DATABASE_URL = `postgresql://postgres:postgres@${conn}/postgres?sslmode=disable`;
  }

  const pool = getPool();
  await ensureSchema(pool);
  await pool.query("DELETE FROM pr_analyses WHERE owner = 'acme'");
  await pool.query("DELETE FROM repo_snapshots WHERE owner = 'acme'");
});

afterAll(async () => {
  try {
    const pool = getPool();
    await pool.query("DELETE FROM pr_analyses WHERE owner = 'acme'");
    await pool.query("DELETE FROM repo_snapshots WHERE owner = 'acme'");
  } catch {
    // Ignore cleanup errors if pool already closed
  }
  await closePool();
  if (socketServer) {
    await socketServer.stop();
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
  }
});

describe('API Routes & PostgreSQL Persistence Integration', () => {
  it('GET /api/examples returns the 3 featured public repositories', async () => {
    const response = await getExamples();
    expect(response.status).toBe(200);
    const body = (await response.json()) as { examples: Array<{ slug: string }> };
    expect(body.examples.map((e) => e.slug)).toEqual([
      'colinhacks/zod',
      'pmndrs/zustand',
      'honojs/hono',
    ]);
  });

  it('POST /api/analyze rejects empty, malformed, and non-GitHub URLs with HTTP 400', async () => {
    const emptyReq = new Request('http://localhost/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: '' }),
    });
    const emptyRes = await postAnalyze(emptyReq);
    expect(emptyRes.status).toBe(400);

    const invalidHostReq = new Request('http://localhost/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://bitbucket.org/team/repo' }),
    });
    const invalidHostRes = await postAnalyze(invalidHostReq);
    expect(invalidHostRes.status).toBe(400);
  });

  it('caches repo snapshots in PostgreSQL keyed by (owner, repo, commit_sha) and returns cached hit with 0 tree/file calls', async () => {
    const { mockFetch, calls, commitSha } = createMockGitHubFetch();

    // First run: cache miss -> fetches tree & raw files and persists to Postgres
    const first = await analyzeGitHubTarget('https://github.com/acme/demo-repo', {
      fetcherOptions: { fetchImpl: mockFetch },
    });

    expect(first.mode).toBe('repo');
    expect(first.cached).toBe(false);
    expect(first.snapshot.commitSha).toBe(commitSha);
    expect(first.snapshot.fileCount).toBe(5);
    expect(first.snapshot.edgeCount).toBe(5);
    expect(first.snapshot.cycleCount).toBe(1);

    // Verify stored row in repo_snapshots
    const dbRow = await findRepoSnapshot('acme', 'demo-repo', commitSha);
    expect(dbRow).not.toBeNull();
    expect(dbRow?.fileCount).toBe(5);
    expect(dbRow?.cycleCount).toBe(1);

    // Second run with same SHA via fast-path: 0 GitHub API calls at all!
    calls.length = 0;
    const secondDirect = await analyzeGitHubTarget('acme/demo-repo', {
      commitSha,
      fetcherOptions: { fetchImpl: mockFetch },
    });
    expect(secondDirect.cached).toBe(true);
    expect(calls.length).toBe(0);

    // Third run resolving head SHA: hits Postgres before fetching tree or raw files
    calls.length = 0;
    const third = await analyzeGitHubTarget('acme/demo-repo', {
      fetcherOptions: { fetchImpl: mockFetch },
    });
    expect(third.cached).toBe(true);
    expect(calls.some((u) => u.includes('/git/trees/'))).toBe(false);
    expect(calls.some((u) => u.includes('raw.githubusercontent.com'))).toBe(false);

    // Verify POST /api/analyze route serves the cached snapshot with HTTP 200 and X-RippleGraph-Cache: HIT
    const apiReq = new Request('http://localhost/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'acme/demo-repo', sha: commitSha }),
    });
    const apiRes = await postAnalyze(apiReq);
    expect(apiRes.status).toBe(200);
    expect(apiRes.headers.get('X-RippleGraph-Cache')).toBe('HIT');
  });

  it('persists PR blast-radius analyses in pr_analyses keyed by (owner, repo, pr_number, head_sha)', async () => {
    const { mockFetch, calls, prHeadSha } = createMockGitHubFetch();

    const prResult = await analyzeGitHubTarget(
      'https://github.com/acme/demo-repo/pull/42',
      { fetcherOptions: { fetchImpl: mockFetch } }
    );

    expect(prResult.mode).toBe('pr');
    expect(prResult.cached).toBe(false);
    expect(prResult.prAnalysis).not.toBeNull();
    expect(prResult.prAnalysis?.prNumber).toBe(42);
    expect(prResult.prAnalysis?.headSha).toBe(prHeadSha);
    expect(prResult.prAnalysis?.changedFiles).toEqual(['src/core/config.ts']);
    // config.ts -> store.ts (D+1) -> a.ts (D+2) -> b.ts, app/index.ts (D+3)
    expect(prResult.prAnalysis?.blastRadiusFiles).toEqual([
      { file: 'src/core/store.ts', depth: 1 },
      { file: 'src/features/a.ts', depth: 2 },
      { file: 'src/app/index.ts', depth: 3 },
      { file: 'src/features/b.ts', depth: 3 },
    ]);
    expect(prResult.prAnalysis?.riskScore).toBeGreaterThan(0);

    // Verify stored row in pr_analyses
    const persistedPr = await findPrAnalysis('acme', 'demo-repo', 42, prHeadSha);
    expect(persistedPr).not.toBeNull();
    expect(persistedPr?.riskScore).toBe(prResult.prAnalysis?.riskScore);

    // Re-running the same PR returns cached snapshot & cached PR analysis with zero tree/file fetches
    calls.length = 0;
    const prCached = await analyzeGitHubTarget(
      'https://github.com/acme/demo-repo/pull/42',
      { fetcherOptions: { fetchImpl: mockFetch } }
    );
    expect(prCached.cached).toBe(true);
    expect(prCached.prAnalysis?.id).toBe(prResult.prAnalysis?.id);
    expect(calls.some((u) => u.includes('/git/trees/'))).toBe(false);
  });
});
