// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import type { BenchmarkData, BenchmarkReport } from '../types.js';

/**
 * The bridge exposes two benchmark endpoints that return different shapes:
 *  - GET /api/benchmark         -> BenchmarkReport (written by scripts/benchmark/harness.ts)
 *  - GET /api/benchmarks/latest -> legacy BenchmarkData (arbitrary JSON in benchmarks-latest.json)
 *
 * This module turns either into one view model. Anything a payload does not contain stays
 * `null` so the UI can say "Not reported" instead of inventing a number.
 */

export interface BenchmarkBaselineView {
  name: string;
  description: string | null;
  successRate: number | null;
  meanRepairMs: number | null;
  meanToolCalls: number | null;
  falseReuseRate: number | null;
  unsafeSuggestionRate: number | null;
  p50LookupMs: number | null;
  p95LookupMs: number | null;
  storageBytes: number | null;
  scenarioCount: number | null;
}

export interface BenchmarkLatencyView {
  scale: number;
  p50Ms: number | null;
  p95Ms: number | null;
}

export interface BenchmarkAblationView {
  name: string;
  description: string | null;
  baselineRef: string | null;
  latencyDeltaMs: number | null;
  poisonedRetrievalPercent: number | null;
  staleReusePercent: number | null;
  riskScore: string | null;
  notes: string | null;
}

export interface BenchmarkTestView {
  metric: string;
  comparison: string;
  W: number | null;
  p: number | null;
  r: number | null;
  n: number | null;
  interpretation: string | null;
}

export interface BenchmarkView {
  source: 'harness-report' | 'legacy-summary';
  harnessVersion: string | null;
  runDate: string | null;
  modelId: string | null;
  status: string | null;
  description: string | null;
  limitationWarning: string | null;
  baselines: BenchmarkBaselineView[];
  latency: BenchmarkLatencyView[];
  ablations: BenchmarkAblationView[];
  tests: BenchmarkTestView[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

function scaleFromKey(key: string): number | null {
  const m = /(\d+)$/.exec(key);
  return m ? Number(m[1]) : null;
}

/** Returns null when the payload has nothing the screen can display. */
export function normalizeBenchmark(raw: unknown): BenchmarkView | null {
  if (!isObj(raw)) return null;

  const rawBaselines = Array.isArray(raw.baselines) ? raw.baselines : [];
  const baselines: BenchmarkBaselineView[] = rawBaselines.filter(isObj).map((b) => {
    const repairMs =
      num(b.meanElapsedMs) ??
      (num(b.timeToRepairSec) !== null ? (num(b.timeToRepairSec) as number) * 1000 : null);
    return {
      name: str(b.name) ?? 'Unnamed baseline',
      description: str(b.description),
      successRate: num(b.successRate),
      meanRepairMs: repairMs,
      meanToolCalls: num(b.meanToolCalls) ?? num(b.toolCalls),
      falseReuseRate: num(b.falseReuseRate),
      unsafeSuggestionRate: num(b.unsafeSuggestionRate),
      p50LookupMs: num(b.p50LookupMs),
      p95LookupMs: num(b.p95LookupMs),
      storageBytes: num(b.storageBytes),
      scenarioCount: Array.isArray(b.scenarios) ? b.scenarios.length : null,
    };
  });

  const latency: BenchmarkLatencyView[] = [];
  if (Array.isArray(raw.retrievalLatency)) {
    for (const l of raw.retrievalLatency.filter(isObj)) {
      const scale = num(l.scale);
      if (scale !== null) latency.push({ scale, p50Ms: num(l.p50Ms), p95Ms: num(l.p95Ms) });
    }
  } else if (isObj(raw.retrievalLatencyMs)) {
    for (const [key, value] of Object.entries(raw.retrievalLatencyMs)) {
      const scale = scaleFromKey(key);
      if (scale !== null && isObj(value)) {
        latency.push({ scale, p50Ms: num(value.p50), p95Ms: num(value.p95) });
      }
    }
  }
  latency.sort((a, b) => a.scale - b.scale);

  const ablations: BenchmarkAblationView[] = (Array.isArray(raw.ablations) ? raw.ablations : [])
    .filter(isObj)
    .map((a) => ({
      name: str(a.name) ?? 'Unnamed ablation',
      description: str(a.description),
      baselineRef: str(a.baselineRef),
      latencyDeltaMs: num(a.latencyDeltaMs),
      poisonedRetrievalPercent: num(a.poisonedRetrievalPercent),
      staleReusePercent: num(a.staleReusePercent),
      riskScore: str(a.riskScore),
      notes: str(a.notes),
    }));

  const tests: BenchmarkTestView[] = [];
  if (isObj(raw.wilcoxon)) {
    for (const [metric, comparisons] of Object.entries(raw.wilcoxon)) {
      if (!isObj(comparisons)) continue;
      for (const [comparison, result] of Object.entries(comparisons)) {
        if (!isObj(result)) continue;
        tests.push({
          metric,
          comparison,
          W: num(result.W),
          p: num(result.p),
          r: num(result.r),
          n: num(result.n),
          interpretation: str(result.interpretation),
        });
      }
    }
  }

  if (baselines.length === 0 && latency.length === 0 && ablations.length === 0) return null;

  const isReport = 'harnessVersion' in raw || 'retrievalLatency' in raw;
  return {
    source: isReport ? 'harness-report' : 'legacy-summary',
    harnessVersion: str(raw.harnessVersion),
    runDate: str(raw.runDate),
    modelId: str(raw.modelId),
    status: str(raw.status),
    description: str(raw.description),
    limitationWarning: str(raw.limitationWarning),
    baselines,
    latency,
    ablations,
    tests,
  };
}

// Re-exported so callers can keep type-level documentation of the two accepted payloads.
export type BenchmarkPayload = BenchmarkReport | BenchmarkData;

/** Result of looking for benchmark evidence through the two existing bridge endpoints. */
export interface BenchmarkResult {
  view: BenchmarkView | null;
  /** Why there is nothing to show. `null` when `view` is present. */
  reason: 'not-generated' | 'unreachable' | 'malformed' | null;
}
