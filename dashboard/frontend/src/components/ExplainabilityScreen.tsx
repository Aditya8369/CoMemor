// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Info, Search } from 'lucide-react';
import type { ExplainabilityCandidate, ExplainabilityData, FullMemoryRecord } from '../types.js';
import { RecordDetailDrawer } from './RecordDetailDrawer.js';
import { useRecordInspector } from '../hooks/useRecordInspector.js';
import { PageHeader } from './shared/PageHeader.js';
import { Section } from './shared/Section.js';
import { Badge } from './shared/Badge.js';
import { EmptyState } from './shared/EmptyState.js';
import { ErrorState } from './shared/ErrorState.js';
import { Skeleton } from './shared/Skeleton.js';
import { InfoTooltip } from './shared/InfoTooltip.js';
import { formatPercent } from '../lib/format.js';

interface Props {
  onFetchExplainability: (query?: string) => Promise<ExplainabilityData | null>;
  onFetchRecordDetail: (id: string) => Promise<FullMemoryRecord | null>;
}

const NOT_COMPUTED = 'Not computed';

function Unavailable(): ReactNode {
  return (
    <span
      className="muted"
      title="The bridge does not compute this. Similarity is evaluated inside the MCP server’s find_fix."
    >
      {NOT_COMPUTED}
    </span>
  );
}

function Confidence({ value }: { value: number | null }): ReactNode {
  if (value === null) return <span className="muted">No data</span>;
  return (
    <div className="conf">
      <div className="bar" aria-hidden="true">
        <span className="is-info" style={{ width: `${String(Math.round(value * 100))}%` }} />
      </div>
      <span className="conf-value num">{formatPercent(value, 0)}</span>
    </div>
  );
}

function Filters({ c }: { c: ExplainabilityCandidate }): ReactNode {
  if (!c.passedFilters) return <Unavailable />;
  const items: Array<[string, boolean]> = [
    ['Repository', c.passedFilters.repository],
    ['Family', c.passedFilters.commandFamily],
    ['Exit code', c.passedFilters.exitCode],
  ];
  return (
    <div className="chip-row">
      {items.map(([label, ok]) => (
        <Badge key={label} tone={ok ? 'success' : 'warning'}>
          {label} {ok ? 'pass' : 'fail'}
        </Badge>
      ))}
    </div>
  );
}

export function ExplainabilityScreen({
  onFetchExplainability,
  onFetchRecordDetail,
}: Props): ReactNode {
  const [data, setData] = useState<ExplainabilityData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [queryInput, setQueryInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const inspector = useRecordInspector(onFetchRecordDetail);

  const fetchRef = useRef(onFetchExplainability);
  useEffect(() => {
    fetchRef.current = onFetchExplainability;
  }, [onFetchExplainability]);

  const load = useCallback(async (query: string) => {
    setIsLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetchRef.current(query || undefined);
      if (res) setData(res);
      else setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load('');
  }, [load]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = queryInput.trim();
    setActiveQuery(q);
    void load(q);
  };

  const candidates = data?.candidates ?? [];

  return (
    <>
      <PageHeader
        title="Retrieval diagnostics"
        description="Inspect which records the store would consider for a failure and why. Relevance and fix confidence are different measures and are shown separately."
      />

      <div className="callout is-neutral">
        <Info size={16} />
        <div>
          <strong>Relevance is not confidence.</strong>
          <p>
            <b>Similarity</b> says how closely a record matches the failing command.{' '}
            <b>Fix confidence</b> (Wilson lower bound) says how reliably the fix worked after
            verification. This bridge cannot compute similarity or threshold decisions — those
            happen in the MCP server’s <span className="code-inline">find_fix</span> — so they are
            shown as “{NOT_COMPUTED}”, never as 0.
          </p>
        </div>
      </div>

      <Section flush>
        <form className="toolbar" onSubmit={submit} role="search">
          <div className="search" style={{ flex: 1, minWidth: 240 }}>
            <Search size={14} aria-hidden="true" />
            <input
              className="input"
              type="search"
              placeholder="Failing command or error text (leave empty for recent records)"
              aria-label="Retrieval query"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={isLoading}>
            {isLoading ? 'Running…' : 'Run diagnostics'}
          </button>
        </form>

        {isLoading && !data ? (
          <div style={{ padding: 16 }} aria-busy="true" aria-label="Loading diagnostics">
            <Skeleton height={36} />
            <div style={{ height: 8 }} />
            <Skeleton height={36} />
          </div>
        ) : loadFailed && !data ? (
          <ErrorState
            variant="block"
            title="Diagnostics unavailable"
            description="The bridge did not return retrieval diagnostics."
            onRetry={() => void load(activeQuery)}
            retrying={isLoading}
          />
        ) : (
          data && (
            <>
              <div
                className="table-foot"
                style={{ borderTop: 0, borderBottom: '1px solid var(--border)' }}
              >
                <span>
                  Query:{' '}
                  {data.query ? (
                    <span className="mono">{data.query}</span>
                  ) : (
                    <em>none (most recent records)</em>
                  )}
                </span>
                <span>
                  Acceptance threshold <b className="num">{data.threshold}</b> · {candidates.length}{' '}
                  candidate
                  {candidates.length === 1 ? '' : 's'}
                </span>
              </div>
              {loadFailed && (
                <ErrorState
                  title="Last run failed"
                  description="Showing the previous result."
                  onRetry={() => void load(activeQuery)}
                />
              )}
              {candidates.length === 0 ? (
                <EmptyState
                  title="No candidate records"
                  description={
                    data.note ??
                    'Nothing in the store matched this query. Record a fix first, or try a broader query.'
                  }
                />
              ) : (
                <div className="table-wrap">
                  <table className="table" style={{ minWidth: 900 }}>
                    <thead>
                      <tr>
                        <th>Candidate</th>
                        <th>Match type</th>
                        <th>Similarity</th>
                        <th>
                          Fix confidence{' '}
                          <InfoTooltip content="Wilson 95% lower bound from reported verification attempts. It does not measure how similar the record is to your query." />
                        </th>
                        <th>Threshold</th>
                        <th>Filters</th>
                        <th>Flags</th>
                      </tr>
                    </thead>
                    <tbody>
                      {candidates.map((c) => (
                        <tr
                          key={c.id}
                          className="is-clickable"
                          tabIndex={0}
                          onClick={() => void inspector.inspect(c.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void inspector.inspect(c.id);
                            }
                          }}
                        >
                          <td>
                            <div className="cell-cmd cell-clip" title={c.command}>
                              {c.command}
                            </div>
                            <div className="cell-secondary">{c.commandFamily}</div>
                          </td>
                          <td>
                            {c.matchType ? (
                              <Badge tone="info">{c.matchType}</Badge>
                            ) : (
                              <Unavailable />
                            )}
                          </td>
                          <td className="num">
                            {c.similarityScore === null ? (
                              <Unavailable />
                            ) : (
                              formatPercent(c.similarityScore, 1)
                            )}
                          </td>
                          <td>
                            <Confidence value={c.trustScore} />
                          </td>
                          <td>
                            {c.passesThreshold === null ? (
                              <Unavailable />
                            ) : (
                              <Badge tone={c.passesThreshold ? 'success' : 'warning'}>
                                {c.passesThreshold ? 'Passes' : 'Below'}
                              </Badge>
                            )}
                          </td>
                          <td>
                            <Filters c={c} />
                          </td>
                          <td>
                            <div className="chip-row">
                              {c.isQuarantined && <Badge tone="danger">Quarantined</Badge>}
                              {c.isStale && <Badge tone="warning">Stale</Badge>}
                              {c.staleReasons.map((r) => (
                                <Badge key={r} tone="warning">
                                  {r}
                                </Badge>
                              ))}
                              {!c.isQuarantined && !c.isStale && (
                                <span className="muted">None</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {data.note && candidates.length > 0 && <div className="table-foot">{data.note}</div>}
            </>
          )
        )}
      </Section>

      {inspector.error && (
        <ErrorState
          title="Record could not be opened"
          description={inspector.error}
          onRetry={inspector.clearError}
        />
      )}
      <RecordDetailDrawer record={inspector.record} onClose={inspector.close} />
    </>
  );
}
