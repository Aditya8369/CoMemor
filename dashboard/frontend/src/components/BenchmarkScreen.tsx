// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BarChart3, Info } from 'lucide-react';
import type { BenchmarkResult } from '../lib/benchmark.js';
import { PageHeader } from './shared/PageHeader.js';
import { Section } from './shared/Section.js';
import { EmptyState } from './shared/EmptyState.js';
import { ErrorState } from './shared/ErrorState.js';
import { Skeleton } from './shared/Skeleton.js';
import { formatMs, formatPercent, formatDateTime, formatBytes } from '../lib/format.js';

interface Props {
  onFetchBenchmarks: () => Promise<BenchmarkResult>;
}

const NR = 'Not reported';
const orNR = (v: string | null): string => v ?? NR;

export function BenchmarkScreen({ onFetchBenchmarks }: Props): ReactNode {
  const [result, setResult] = useState<BenchmarkResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchRef = useRef(onFetchBenchmarks);
  useEffect(() => {
    fetchRef.current = onFetchBenchmarks;
  }, [onFetchBenchmarks]);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      setResult(await fetchRef.current());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const header = (
    <PageHeader
      title="Evaluation"
      description="Benchmark evidence produced by the CoMemor harness. Nothing here is estimated by the dashboard."
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void load()}
          disabled={isLoading}
        >
          {isLoading ? 'Loading…' : 'Reload'}
        </button>
      }
    />
  );

  if (isLoading && !result) {
    return (
      <>
        {header}
        <div aria-busy="true" aria-label="Loading evaluation">
          <Skeleton height={120} />
          <div style={{ height: 24 }} />
          <Skeleton height={220} />
        </div>
      </>
    );
  }

  const view = result?.view ?? null;

  if (!view) {
    if (result?.reason === 'unreachable') {
      return (
        <>
          {header}
          <ErrorState
            variant="block"
            title="Bridge unreachable"
            description="Could not contact the local bridge."
            onRetry={() => void load()}
            retrying={isLoading}
          />
        </>
      );
    }
    return (
      <>
        {header}
        {result?.reason === 'malformed' && (
          <ErrorState
            title="Benchmark file could not be read"
            description="A benchmark file exists but is not valid or contains no baselines, latency or ablation data. Re-run the harness."
            onRetry={() => void load()}
          />
        )}
        <Section>
          <EmptyState
            icon={<BarChart3 size={20} strokeWidth={1.5} />}
            title="No benchmark results yet"
            description={
              <>
                Run the harness from the repository root with{' '}
                <span className="code-inline">npm run benchmark:run</span>. It writes{' '}
                <span className="code-inline">.agent-memory/benchmark-results.json</span>, which
                this page reads. Until then there is nothing to evaluate.
              </>
            }
          />
        </Section>
      </>
    );
  }

  const maxLatency = Math.max(1, ...view.latency.map((l) => l.p95Ms ?? l.p50Ms ?? 0));

  return (
    <>
      {header}

      <Section title="Run identity">
        <dl className="dl">
          <dt>Source</dt>
          <dd>
            {view.source === 'harness-report'
              ? 'Harness report (benchmark-results.json)'
              : 'Legacy summary (benchmarks-latest.json)'}
          </dd>
          <dt>Run date</dt>
          <dd className={view.runDate ? undefined : 'is-missing'}>
            {view.runDate ? formatDateTime(view.runDate) : NR}
          </dd>
          <dt>Harness version</dt>
          <dd className={view.harnessVersion ? 'mono' : 'is-missing'}>
            {orNR(view.harnessVersion)}
          </dd>
          <dt>Model</dt>
          <dd className={view.modelId ? undefined : 'is-missing'}>{orNR(view.modelId)}</dd>
          {view.status && (
            <>
              <dt>Status</dt>
              <dd>{view.status}</dd>
            </>
          )}
          {view.description && (
            <>
              <dt>Description</dt>
              <dd>{view.description}</dd>
            </>
          )}
        </dl>
      </Section>

      {view.limitationWarning && (
        <div className="callout is-warning">
          <Info size={16} />
          <div>
            <strong>Limitation reported by the harness</strong>
            <p>{view.limitationWarning}</p>
          </div>
        </div>
      )}

      {view.baselines.length > 0 && (
        <Section
          title="Baseline comparison"
          description="Each row is one retrieval strategy run over the same scenarios. Lower false reuse and unsafe suggestion rates are better."
          flush
        >
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 880 }}>
              <thead>
                <tr>
                  <th>Baseline</th>
                  <th className="num">Scenarios</th>
                  <th className="num">Success rate</th>
                  <th className="num">Mean repair time</th>
                  <th className="num">Tool calls</th>
                  <th className="num">False reuse</th>
                  <th className="num">Unsafe suggestions</th>
                  <th className="num">Lookup p50 / p95</th>
                  <th className="num">Storage</th>
                </tr>
              </thead>
              <tbody>
                {view.baselines.map((b) => (
                  <tr key={b.name}>
                    <td>
                      <div className="cell-primary">{b.name}</div>
                      {b.description && <div className="cell-secondary">{b.description}</div>}
                    </td>
                    <td className="num">{b.scenarioCount ?? '—'}</td>
                    <td className="num">{formatPercent(b.successRate, 1)}</td>
                    <td className="num">{formatMs(b.meanRepairMs)}</td>
                    <td className="num">{b.meanToolCalls ?? '—'}</td>
                    <td className="num">{formatPercent(b.falseReuseRate, 1)}</td>
                    <td className="num">{formatPercent(b.unsafeSuggestionRate, 1)}</td>
                    <td className="num">
                      {formatMs(b.p50LookupMs)} / {formatMs(b.p95LookupMs)}
                    </td>
                    <td className="num">{formatBytes(b.storageBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-foot">“—” means the run did not report that value.</div>
        </Section>
      )}

      {view.latency.length > 0 && (
        <Section
          title="Retrieval latency by store size"
          description="p95 lookup time as the number of records grows."
        >
          <div className="bench-bars">
            {view.latency.map((l) => (
              <div key={l.scale} className="bench-bar-row">
                <span className="bench-bar-label">{l.scale.toLocaleString()} records</span>
                <div className="bar" aria-hidden="true">
                  <span
                    className="is-info"
                    style={{
                      width: `${String(Math.max(2, ((l.p95Ms ?? 0) / maxLatency) * 100))}%`,
                    }}
                  />
                </div>
                <span className="bench-bar-value num">
                  {formatMs(l.p50Ms)} / {formatMs(l.p95Ms)}
                </span>
              </div>
            ))}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            Values are p50 / p95.
          </p>
        </Section>
      )}

      {view.tests.length > 0 && (
        <Section
          title="Statistical comparisons"
          description="Wilcoxon signed-rank tests between baselines, as reported by the harness."
          flush
        >
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Comparison</th>
                  <th className="num">n</th>
                  <th className="num">p</th>
                  <th className="num">Effect r</th>
                  <th>Interpretation</th>
                </tr>
              </thead>
              <tbody>
                {view.tests.map((t) => (
                  <tr key={`${t.metric}-${t.comparison}`}>
                    <td>{t.metric}</td>
                    <td className="mono">{t.comparison}</td>
                    <td className="num">{t.n ?? '—'}</td>
                    <td className="num">{t.p === null ? '—' : t.p.toFixed(4)}</td>
                    <td className="num">{t.r === null ? '—' : t.r.toFixed(2)}</td>
                    <td>{t.interpretation ?? NR}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {view.ablations.length > 0 && (
        <Section title="Ablations" description="What changes when a safeguard is removed." flush>
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th>Ablation</th>
                  <th className="num">Latency Δ</th>
                  <th className="num">Poisoned retrieval</th>
                  <th className="num">Stale reuse</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {view.ablations.map((a) => (
                  <tr key={a.name}>
                    <td>
                      <div className="cell-primary">{a.name}</div>
                      {a.description && <div className="cell-secondary">{a.description}</div>}
                    </td>
                    <td className="num">
                      {a.latencyDeltaMs === null
                        ? '—'
                        : `${a.latencyDeltaMs > 0 ? '+' : ''}${a.latencyDeltaMs} ms`}
                    </td>
                    <td className="num">
                      {a.poisonedRetrievalPercent === null
                        ? '—'
                        : `${String(a.poisonedRetrievalPercent)}%`}
                    </td>
                    <td className="num">
                      {a.staleReusePercent === null ? '—' : `${String(a.staleReusePercent)}%`}
                    </td>
                    <td>{a.notes ?? a.riskScore ?? <span className="muted">{NR}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </>
  );
}
