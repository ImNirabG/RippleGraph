export type SourceLanguage = 'ts' | 'tsx' | 'js' | 'jsx' | 'mjs' | 'cjs' | 'py';

export type TargetKind = 'repo' | 'pr';

export interface ParsedGitHubTarget {
  kind: TargetKind;
  owner: string;
  repo: string;
  prNumber?: number;
  canonicalUrl: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  isCycleEdge: boolean;
}

export interface BlastRadiusEntry {
  file: string;
  depth: number;
}

export interface FileMetrics {
  path: string;
  name: string;
  directory: string;
  language: SourceLanguage;
  fanIn: number;
  fanOut: number;
  blastRadiusCount: number;
  blastRadiusPct: number;
  isOrphan: boolean;
  isGodFile: boolean;
  inCycle: boolean;
  cycleIds: number[];
  directDependents: string[];
  transitiveDependents: BlastRadiusEntry[];
  imports: string[];
}

export interface CycleCluster {
  id: number;
  files: string[];
}

export interface RepoGraphSummary {
  fileCount: number;
  edgeCount: number;
  cycleCount: number;
  orphanCount: number;
  godFileCount: number;
  maxBlastRadiusPct: number;
  maxBlastRadiusFile: string | null;
  truncated: boolean;
  totalSourceFilesDiscovered: number;
  includedTests: boolean;
}

export interface GraphPayload {
  nodes: FileMetrics[];
  edges: GraphEdge[];
  cycles: CycleCluster[];
  hotspots: string[];
  summary: RepoGraphSummary;
}

export interface RepoSnapshotRecord {
  id: string;
  owner: string;
  repo: string;
  commitSha: string;
  defaultBranch: string;
  fileCount: number;
  edgeCount: number;
  cycleCount: number;
  graph: GraphPayload;
  createdAt: string;
}

export interface PrRiskBreakdown {
  blastRadiusScore: number;
  fanInScore: number;
  cyclesScore: number;
  changedFilesScore: number;
  blastRadiusPct: number;
  maxFanInTouched: number;
  cyclesTouched: number;
  changedFileCount: number;
}

export interface PrAnalysisRecord {
  id: string;
  owner: string;
  repo: string;
  prNumber: number;
  headSha: string;
  changedFiles: string[];
  blastRadiusFiles: BlastRadiusEntry[];
  riskScore: number;
  riskBreakdown: PrRiskBreakdown;
  prTitle?: string;
  createdAt: string;
}

export interface ClusterSummaryItem {
  clusterName: string;
  description: string;
  keyFiles: string[];
}

export interface AnalyzeResponse {
  mode: TargetKind;
  cached: boolean;
  rateLimitFallback?: boolean;
  snapshot: RepoSnapshotRecord;
  prAnalysis: PrAnalysisRecord | null;
  aiClusterSummary: ClusterSummaryItem[] | null;
}
