import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool, type PoolConfig } from 'pg';

declare global {
  var __ripplegraphPgPool: Pool | undefined;
  var __ripplegraphSchemaPromise: Promise<void> | undefined;
  var __ripplegraphPoolUrl: string | undefined;
}

function buildPoolConfig(connectionString: string): PoolConfig {
  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');

  return {
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl:
      !isLocal && !connectionString.includes('sslmode=disable')
        ? { rejectUnauthorized: false }
        : undefined,
  };
}

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      'DATABASE_URL is not configured. Run `docker compose up -d` and set DATABASE_URL in .env.'
    );
  }
  return url;
}

export function getPool(): Pool {
  const connectionString = getDatabaseUrl();

  if (globalThis.__ripplegraphPgPool && globalThis.__ripplegraphPoolUrl === connectionString) {
    return globalThis.__ripplegraphPgPool;
  }

  if (globalThis.__ripplegraphPgPool) {
    void globalThis.__ripplegraphPgPool.end().catch(() => {});
    globalThis.__ripplegraphSchemaPromise = undefined;
  }

  const pool = new Pool(buildPoolConfig(connectionString));
  // Prevent unhandled errors when serverless Postgres (e.g. Neon) closes idle connections
  pool.on('error', () => {});
  globalThis.__ripplegraphPgPool = pool;
  globalThis.__ripplegraphPoolUrl = connectionString;
  return pool;
}

export async function closePool(): Promise<void> {
  if (globalThis.__ripplegraphPgPool) {
    const pool = globalThis.__ripplegraphPgPool;
    globalThis.__ripplegraphPgPool = undefined;
    globalThis.__ripplegraphPoolUrl = undefined;
    globalThis.__ripplegraphSchemaPromise = undefined;
    await pool.end();
  }
}

export async function ensureSchema(pool: Pool = getPool()): Promise<void> {
  if (!globalThis.__ripplegraphSchemaPromise) {
    globalThis.__ripplegraphSchemaPromise = (async () => {
      const check = await pool.query<{
        snapshots_tbl: string | null;
        pr_tbl: string | null;
      }>(
        `SELECT to_regclass('public.repo_snapshots') AS snapshots_tbl,
                to_regclass('public.pr_analyses') AS pr_tbl`
      );
      if (check.rows[0]?.snapshots_tbl && check.rows[0]?.pr_tbl) {
        return;
      }
      const schemaPath = path.join(process.cwd(), 'sql', 'schema.sql');
      const ddl = await readFile(schemaPath, 'utf8');
      await pool.query(ddl);
    })().catch((err) => {
      globalThis.__ripplegraphSchemaPromise = undefined;
      throw err;
    });
  }

  await globalThis.__ripplegraphSchemaPromise;
}
