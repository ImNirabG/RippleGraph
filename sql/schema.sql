-- RippleGraph PostgreSQL 16 Schema
-- Deterministic Codebase & PR Blast-Radius X-Ray
-- Note: gen_random_uuid() is built into PostgreSQL 13+ core (no extension required).

CREATE TABLE IF NOT EXISTS repo_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  default_branch TEXT NOT NULL,
  file_count INT NOT NULL,
  edge_count INT NOT NULL,
  cycle_count INT NOT NULL,
  graph_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner, repo, commit_sha)
);

CREATE INDEX IF NOT EXISTS idx_repo_snapshots_owner_repo_created
  ON repo_snapshots (owner, repo, created_at DESC);

CREATE TABLE IF NOT EXISTS pr_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  pr_number INT NOT NULL,
  head_sha TEXT NOT NULL,
  changed_files JSONB NOT NULL,
  blast_radius_files JSONB NOT NULL,
  risk_score INT NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner, repo, pr_number, head_sha)
);

CREATE INDEX IF NOT EXISTS idx_pr_analyses_owner_repo_pr
  ON pr_analyses (owner, repo, pr_number, created_at DESC);
