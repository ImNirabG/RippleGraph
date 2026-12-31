# RippleGraph

Interactive dependency graph and blast-radius analyzer for public GitHub repositories and Pull Requests. Zero login required, with static import parsing and zero guessed edges.

**Live demo:** https://imnirabg.github.io/RippleGraph/

[![RippleGraph Demo](docs/demo.gif)](https://imnirabg.github.io/RippleGraph/)

*[Watch full 1080p60 MP4](ripplegraph-demo.mp4)*

## What It Does

Paste any public GitHub repository (`owner/repo`) or Pull Request URL (`/pull/123`) to:

- **Trace blast radius:** Click any file to see every downstream file impacted (`D+1`, `D+2`, ...) via Reverse BFS, plus its upstream imports.
- **Analyze Pull Requests:** Automatically selects all changed files in a PR (including fork PRs), highlights their combined downstream blast radius, and computes a deterministic 0 to 100 risk score.
- **Detect circular dependencies:** Runs Tarjan's Strongly Connected Components (SCC) algorithm to isolate true import cycles and flag cycle edges.
- **Spot high-risk hotspots:** Identifies high fan-in files, orphans, and the largest blast-radius arteries across the codebase.

## Architecture

1. **GitHub Ingestion (`src/lib/analyzer/githubFetcher.ts`):** Resolves the repository commit SHA or PR head SHA, checks PostgreSQL first, and on a cache miss fetches the recursive Git tree. Filters to core source files (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.py`), prioritizes `src/`, `app/`, `lib/`, and `packages/` up to 250 files, and downloads raw file contents concurrently (`concurrency = 12`) from `raw.githubusercontent.com` without consuming GitHub REST API rate limits.
2. **Static Import Lexer (`src/lib/analyzer/importParser.ts`):** Pure TypeScript lexer that strips comments, strings, and docstrings before extracting static `import`, `export ... from`, CommonJS `require()`, dynamic `import()`, and Python relative/absolute imports. Resolves relative paths, index files, `.js` to `.ts` ESM imports, and `tsconfig.json` aliases (`@/`, `~/`), while dropping external npm/pip packages.
3. **Graph Engine (`src/lib/analyzer/graphMetrics.ts`):** Runs Reverse BFS for transitive blast radius and hop depth, Tarjan's SCC for circular dependencies, per-file fan-in/fan-out metrics, and deterministic PR risk scoring.
4. **PostgreSQL Caching (`sql/schema.sql`, `src/lib/db/`):** Uses raw `pg` (`Pool`) with explicit SQL DDL and no ORM. Caches repo graphs in `repo_snapshots` keyed by `(owner, repo, commit_sha)` and PR analyses in `pr_analyses` keyed by `(owner, repo, pr_number, head_sha)`.
5. **Interactive Graph UI (`@xyflow/react` + `@dagrejs/dagre`):** Deterministic hierarchical layout, click-to-ignite blast radius highlighting, filter tabs (`All`, `Hotspots`, `Cycles`, `Orphans`), deep-link sharing (`/?url=...&focus=...`), and an inspector drawer with pan-to-node navigation.

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, `@xyflow/react`, `@dagrejs/dagre`
- **Backend & Storage:** Next.js Route Handlers (local dev) / Supabase Edge Functions (`supabase/functions/`), PostgreSQL 16 (`pg` locally, Supabase Postgres in production), Zod validation
- **Hosting & CI:** GitHub Pages (static export via GitHub Actions), Vitest (unit + Postgres integration tests), Docker Compose

## Local Setup

```bash
cp .env.example .env
docker compose up -d
npm install
npm run dev
```

Open `http://localhost:3000`.

### Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Local / Node server | PostgreSQL 16 connection string (Docker Compose default in `.env.example`, or Supabase/Neon). |
| `NEXT_PUBLIC_API_BASE_URL` | Static export only | Supabase Edge Functions base URL when hosting the frontend statically on GitHub Pages. |
| `NEXT_PUBLIC_BASE_PATH` | Optional | Optional base path for subpath GitHub Pages deploys (set automatically by GitHub Actions). |
| `GITHUB_TOKEN` | No | Optional GitHub token to raise REST API limits from 60 to 5,000 req/hr. |
| `GEMINI_API_KEY` | No | Optional key for AI cluster summaries. The app runs 100% deterministically without it. |
| `NEXT_PUBLIC_SITE_URL` | No | Public site URL used for OpenGraph metadata. |

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run build:pages
```
