import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { computePrRiskScore } from './graphMetrics.ts';
import type {
  BlastRadiusEntry,
  GraphPayload,
  PrAnalysisRecord,
  RepoSnapshotRecord,
} from './types.ts';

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
  created_at: string;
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
  created_at: string;
}

let cachedClient: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (!cachedClient) {
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function runtime.');
    }
    cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedClient;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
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
    createdAt: row.created_at,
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
    createdAt: row.created_at,
  };
}

export async function findRepoSnapshot(
  owner: string,
  repo: string,
  commitSha: string
): Promise<RepoSnapshotRecord | null> {
  const { data, error } = await getClient()
    .from('repo_snapshots')
    .select(
      'id, owner, repo, commit_sha, default_branch, file_count, edge_count, cycle_count, graph_json, created_at'
    )
    .ilike('owner', escapeLike(owner))
    .ilike('repo', escapeLike(repo))
    .eq('commit_sha', commitSha)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Database lookup failed: ${error.message}`);
  }

  return data ? mapSnapshotRow(data as RepoSnapshotRow) : null;
}

export async function findLatestRepoSnapshot(
  owner: string,
  repo: string
): Promise<RepoSnapshotRecord | null> {
  const { data, error } = await getClient()
    .from('repo_snapshots')
    .select(
      'id, owner, repo, commit_sha, default_branch, file_count, edge_count, cycle_count, graph_json, created_at'
    )
    .ilike('owner', escapeLike(owner))
    .ilike('repo', escapeLike(repo))
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Database fallback lookup failed: ${error.message}`);
  }

  return data ? mapSnapshotRow(data as RepoSnapshotRow) : null;
}

export async function saveRepoSnapshot(input: {
  owner: string;
  repo: string;
  commitSha: string;
  defaultBranch: string;
  graph: GraphPayload;
}): Promise<RepoSnapshotRecord> {
  const { data, error } = await getClient()
    .from('repo_snapshots')
    .upsert(
      {
        owner: input.owner,
        repo: input.repo,
        commit_sha: input.commitSha,
        default_branch: input.defaultBranch,
        file_count: input.graph.summary.fileCount,
        edge_count: input.graph.summary.edgeCount,
        cycle_count: input.graph.summary.cycleCount,
        graph_json: input.graph,
      },
      { onConflict: 'owner,repo,commit_sha' }
    )
    .select(
      'id, owner, repo, commit_sha, default_branch, file_count, edge_count, cycle_count, graph_json, created_at'
    )
    .single();

  if (error || !data) {
    throw new Error(`Failed to persist repo snapshot: ${error?.message ?? 'unknown error'}`);
  }

  return mapSnapshotRow(data as RepoSnapshotRow);
}

export async function findPrAnalysis(
  owner: string,
  repo: string,
  prNumber: number,
  headSha: string,
  graph?: GraphPayload,
  prTitle?: string
): Promise<PrAnalysisRecord | null> {
  const { data, error } = await getClient()
    .from('pr_analyses')
    .select(
      'id, owner, repo, pr_number, head_sha, changed_files, blast_radius_files, risk_score, created_at'
    )
    .ilike('owner', escapeLike(owner))
    .ilike('repo', escapeLike(repo))
    .eq('pr_number', prNumber)
    .eq('head_sha', headSha)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`PR analysis lookup failed: ${error.message}`);
  }

  return data ? mapPrRow(data as PrAnalysisRow, graph, prTitle) : null;
}

export async function savePrAnalysis(input: {
  owner: string;
  repo: string;
  prNumber: number;
  headSha: string;
  changedFiles: string[];
  blastRadiusFiles: BlastRadiusEntry[];
  riskScore: number;
  graph?: GraphPayload;
  prTitle?: string;
}): Promise<PrAnalysisRecord> {
  const { data, error } = await getClient()
    .from('pr_analyses')
    .upsert(
      {
        owner: input.owner,
        repo: input.repo,
        pr_number: input.prNumber,
        head_sha: input.headSha,
        changed_files: input.changedFiles,
        blast_radius_files: input.blastRadiusFiles,
        risk_score: input.riskScore,
      },
      { onConflict: 'owner,repo,pr_number,head_sha' }
    )
    .select(
      'id, owner, repo, pr_number, head_sha, changed_files, blast_radius_files, risk_score, created_at'
    )
    .single();

  if (error || !data) {
    throw new Error(`Failed to persist PR analysis: ${error?.message ?? 'unknown error'}`);
  }

  return mapPrRow(data as PrAnalysisRow, input.graph, input.prTitle);
}
