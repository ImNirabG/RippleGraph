import type { Pool } from 'pg';
import { ensureSchema, getPool } from './pool';
import { computePrRiskScore } from '@/lib/analyzer/graphMetrics';
import type {
  BlastRadiusEntry,
  GraphPayload,
  PrAnalysisRecord,
  RepoSnapshotRecord,
} from '@/lib/analyzer/types';

interface RepoSnapshotRow {
  id: string;
  owner: string;
  repo: string;
  commit_sha: string;
  default_branch: string;
  file_count: number;
  edge_count: number;
  cycle_count: number;
  graph_json: GraphPayload;
  created_at: Date | string;
}

interface PrAnalysisRow {
  id: string;
  owner: string;
  repo: string;
  pr_number: number;
  head_sha: string;
  changed_files: string[];
  blast_radius_files: BlastRadiusEntry[];
  risk_score: number;
  created_at: Date | string;
}

function mapSnapshotRow(row: RepoSnapshotRow): RepoSnapshotRecord {
  return {
    id: row.id,
    owner: row.owner,
    repo: row.repo,
    commitSha: row.commit_sha,
    defaultBranch: row.default_branch,
    fileCount: row.file_count,
    edgeCount: row.edge_count,
    cycleCount: row.cycle_count,
    graph: row.graph_json,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

function mapPrRow(
  row: PrAnalysisRow,
  graph?: GraphPayload,
  prTitle?: string
): PrAnalysisRecord {
  const changedFiles = Array.isArray(row.changed_files) ? row.changed_files : [];
  const blastRadiusFiles = Array.isArray(row.blast_radius_files)
    ? row.blast_radius_files
    : [];

  const computed = graph
    ? computePrRiskScore(graph, changedFiles, blastRadiusFiles)
    : {
        riskScore: row.risk_score,
        breakdown: {
          blastRadiusScore: 0,
          fanInScore: 0,
          cyclesScore: 0,
          changedFilesScore: 0,
          blastRadiusPct: 0,
          maxFanInTouched: 0,
          cyclesTouched: 0,
          changedFileCount: changedFiles.length,
        },
      };

  return {
    id: row.id,
    owner: row.owner,
    repo: row.repo,
    prNumber: row.pr_number,
    headSha: row.head_sha,
    changedFiles,
    blastRadiusFiles,
    riskScore: row.risk_score,
    riskBreakdown: computed.breakdown,
    prTitle,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

export async function findRepoSnapshot(
  owner: string,
  repo: string,
  commitSha: string,
  pool: Pool = getPool()
): Promise<RepoSnapshotRecord | null> {
  await ensureSchema(pool);
  const { rows } = await pool.query<RepoSnapshotRow>(
    `
    SELECT id, owner, repo, commit_sha, default_branch, file_count, edge_count, cycle_count, graph_json, created_at
    FROM repo_snapshots
    WHERE lower(owner) = lower($1)
      AND lower(repo) = lower($2)
      AND commit_sha = $3
    LIMIT 1
    `,
    [owner, repo, commitSha]
  );

  return rows[0] ? mapSnapshotRow(rows[0]) : null;
}

export async function findLatestRepoSnapshot(
  owner: string,
  repo: string,
  pool: Pool = getPool()
): Promise<RepoSnapshotRecord | null> {
  await ensureSchema(pool);
  const { rows } = await pool.query<RepoSnapshotRow>(
    `
    SELECT id, owner, repo, commit_sha, default_branch, file_count, edge_count, cycle_count, graph_json, created_at
    FROM repo_snapshots
    WHERE lower(owner) = lower($1)
      AND lower(repo) = lower($2)
    ORDER BY created_at DESC
    LIMIT 1
    `,
    [owner, repo]
  );

  return rows[0] ? mapSnapshotRow(rows[0]) : null;
}

export interface SaveRepoSnapshotInput {
  owner: string;
  repo: string;
  commitSha: string;
  defaultBranch: string;
  graph: GraphPayload;
}

export async function saveRepoSnapshot(
  input: SaveRepoSnapshotInput,
  pool: Pool = getPool()
): Promise<RepoSnapshotRecord> {
  await ensureSchema(pool);
  const { rows } = await pool.query<RepoSnapshotRow>(
    `
    INSERT INTO repo_snapshots (
      owner,
      repo,
      commit_sha,
      default_branch,
      file_count,
      edge_count,
      cycle_count,
      graph_json
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
    ON CONFLICT (owner, repo, commit_sha)
    DO UPDATE SET
      default_branch = EXCLUDED.default_branch,
      file_count = EXCLUDED.file_count,
      edge_count = EXCLUDED.edge_count,
      cycle_count = EXCLUDED.cycle_count,
      graph_json = EXCLUDED.graph_json
    RETURNING id, owner, repo, commit_sha, default_branch, file_count, edge_count, cycle_count, graph_json, created_at
    `,
    [
      input.owner,
      input.repo,
      input.commitSha,
      input.defaultBranch,
      input.graph.summary.fileCount,
      input.graph.summary.edgeCount,
      input.graph.summary.cycleCount,
      JSON.stringify(input.graph),
    ]
  );

  return mapSnapshotRow(rows[0]);
}

export async function findPrAnalysis(
  owner: string,
  repo: string,
  prNumber: number,
  headSha: string,
  graph?: GraphPayload,
  prTitle?: string,
  pool: Pool = getPool()
): Promise<PrAnalysisRecord | null> {
  await ensureSchema(pool);
  const { rows } = await pool.query<PrAnalysisRow>(
    `
    SELECT id, owner, repo, pr_number, head_sha, changed_files, blast_radius_files, risk_score, created_at
    FROM pr_analyses
    WHERE lower(owner) = lower($1)
      AND lower(repo) = lower($2)
      AND pr_number = $3
      AND head_sha = $4
    LIMIT 1
    `,
    [owner, repo, prNumber, headSha]
  );

  return rows[0] ? mapPrRow(rows[0], graph, prTitle) : null;
}

export interface SavePrAnalysisInput {
  owner: string;
  repo: string;
  prNumber: number;
  headSha: string;
  changedFiles: string[];
  blastRadiusFiles: BlastRadiusEntry[];
  riskScore: number;
  graph?: GraphPayload;
  prTitle?: string;
}

export async function savePrAnalysis(
  input: SavePrAnalysisInput,
  pool: Pool = getPool()
): Promise<PrAnalysisRecord> {
  await ensureSchema(pool);
  const { rows } = await pool.query<PrAnalysisRow>(
    `
    INSERT INTO pr_analyses (
      owner,
      repo,
      pr_number,
      head_sha,
      changed_files,
      blast_radius_files,
      risk_score
    )
    VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
    ON CONFLICT (owner, repo, pr_number, head_sha)
    DO UPDATE SET
      changed_files = EXCLUDED.changed_files,
      blast_radius_files = EXCLUDED.blast_radius_files,
      risk_score = EXCLUDED.risk_score
    RETURNING id, owner, repo, pr_number, head_sha, changed_files, blast_radius_files, risk_score, created_at
    `,
    [
      input.owner,
      input.repo,
      input.prNumber,
      input.headSha,
      JSON.stringify(input.changedFiles),
      JSON.stringify(input.blastRadiusFiles),
      input.riskScore,
    ]
  );

  return mapPrRow(rows[0], input.graph, input.prTitle);
}
