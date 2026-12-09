// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

export interface MemoryStats {
  totalRecords: number;
  exactFingerprints: number;
  quarantinedCount: number;
  verifiedCount: number;
  staleCount: number;
  successRate: number;
  ageDistribution: {
    under1h: number;
    under24h: number;
    under7d: number;
    over7d: number;
  };
}

export interface MemoryRecordSummary {
  id: string;
  fingerprint: string;
  command: string;
  commandFamily: string;
  exitCode: number;
  repositoryId: string;
  createdAt: string;
  normalizerVersion: number;
  isQuarantined: boolean;
  wilsonLowerBound: number | null;
  verificationStatus: string;
  verificationAttempts?: number;
  verificationSuccesses?: number;
  verificationFailures?: number;
  fixExplanation: string;
  fixCommands: string[];
  poisoningFlag: {
    raisedAt: string;
    reason: string;
    status: string;
  } | null;
  provenance: {
    commit?: string | null;
    branch?: string;
    author?: string;
    isDirty?: boolean;
    gitCommit?: string;
    gitBranch?: string;
    gitAuthor?: string;
    capturedAt?: string;
  };
}

export interface FullMemoryRecord extends MemoryRecordSummary {
  rawOutputRedacted: string;
  normalizedOutput: string;
  fix: {
    explanation: string;
    commands: string[];
    risk?: string;
    riskAssessment?: string;
  };
  environment?: {
    envSchemaVersion?: number;
    os?: string;
    arch?: string;
    node?: string;
    packageManager?: string;
    packageManagerSource?: string;
    lockfileHashes?: Record<string, string>;
  };
  schemaVersion?: number;
  tags?: string[];
  verification?: {
    status: string;
    verifiedAt?: string | null;
    method?: string;
    wilsonLowerBound?: number | null;
    attemptCount?: number;
    successCount?: number;
    failureCount?: number;
  };
  supersedes?: string | null;
}

export interface PendingApproval {
  approvalId: string;
  createdAt: string;
  requestedCommand: string;
  recordId: string | null;
  risk: {
    level: string;
    reasons: string[];
  };
  reason: string;
  status: string;
}

export interface LogEvent {
  level?: number;
  time?: string;
  pid?: number;
  event?: string;
  repo?: string;
  command?: string;
  fingerprint?: string;
  matchCount?: number;
  status?: string;
  quarantined?: boolean;
  msg?: string;
  [key: string]: unknown;
}

/**
 * Response of GET /api/explainability.
 * The bridge cannot compute retrieval similarity (that happens in the MCP server's
 * find_fix), so those fields are null and must never be rendered as zero.
 */
export interface ExplainabilityCandidate {
  id: string;
  command: string;
  commandFamily: string;
  matchType: 'exact' | 'fuzzy' | null;
  similarityScore: number | null;
  trustScore: number | null;
  passesThreshold: boolean | null;
  passedFilters: {
    repository: boolean;
    commandFamily: boolean;
    exitCode: boolean;
  } | null;
  staleReasons: string[];
  isStale: boolean;
  isQuarantined: boolean;
  note?: string;
}

export interface ExplainabilityData {
  query: string | null;
  threshold: number;
  candidates: ExplainabilityCandidate[];
  note?: string;
}

/** Response of GET /api/health. */
export interface BridgeHealth {
  service: string;
  status: string;
  memoryDir: string;
  pid: number;
  url: string | null;
}

/** Response of GET /api/security-audit. */
export interface SecurityAuditData {
  redactionLayers: Array<{
    layer: string;
    status: string;
    patterns?: string[];
    threshold?: number;
    highEntropyCaptured?: boolean;
    note?: string;
  }>;
  poisoningAudit: {
    totalInspected: number;
    quarantinedCount: number;
    quarantinedRecords: Array<{
      id: string;
      command: string;
      createdAt: string;
      flagReason: string;
      status: string;
    }>;
    detectors: Array<{ id: string; name: string; status: string }>;
    note?: string;
  };
}

export interface BenchmarkData {
  status: string;
  description: string;
  baselines: Array<{
    name: string;
    timeToRepairSec: number;
    toolCalls: number;
    successRate: number;
    falseReuseRate: number;
  }>;
  retrievalLatencyMs: {
    records100: { p50: number; p95: number };
    records1000: { p50: number; p95: number };
    records10000: { p50: number; p95: number };
  };
  ablations: Array<{
    name: string;
    riskScore?: string;
    staleReusePercent?: number;
    poisonedRetrievalPercent?: number;
    latencyDeltaMs: number;
  }>;
}

/**
 * Shape written by scripts/benchmark/harness.ts to .agent-memory/benchmark-results.json
 * (served by GET /api/benchmark).
 */
export interface BenchmarkReport {
  harnessVersion: string;
  runDate: string;
  modelId: string;
  limitationWarning: string;
  baselines: Array<{
    name: string;
    description: string;
    scenarios?: unknown[];
    successRate: number;
    meanElapsedMs: number;
    meanToolCalls: number;
    falseReuseRate: number;
    unsafeSuggestionRate: number;
    p50LookupMs: number;
    p95LookupMs: number;
    storageBytes: number;
  }>;
  wilcoxon?: Record<
    string,
    Record<
      string,
      { W: number; p: number; r: number; n: number; interpretation: string; limitation?: string }
    >
  >;
  retrievalLatency: Array<{ scale: number; p50Ms: number; p95Ms: number }>;
  ablations: Array<{
    name: string;
    description?: string;
    baselineRef?: string;
    latencyDeltaMs: number;
    poisonedRetrievalPercent?: number;
    staleReusePercent?: number;
    notes?: string;
  }>;
}
