// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Info, ShieldCheck } from 'lucide-react';
import type { FullMemoryRecord, SecurityAuditData } from '../types.js';
import { RecordDetailDrawer } from './RecordDetailDrawer.js';
import { useRecordInspector } from '../hooks/useRecordInspector.js';
import { PageHeader } from './shared/PageHeader.js';
import { Section } from './shared/Section.js';
import { Metric, MetricStrip } from './shared/Metric.js';
import { Badge } from './shared/Badge.js';
import { EmptyState } from './shared/EmptyState.js';
import { ErrorState } from './shared/ErrorState.js';
import { Skeleton } from './shared/Skeleton.js';
import { formatNumber, formatRelative } from '../lib/format.js';

interface Props {
  onFetchAudit: () => Promise<SecurityAuditData | null>;
  onFetchRecordDetail: (id: string) => Promise<FullMemoryRecord | null>;
}

function statusTone(status: string): 'success' | 'warning' | 'neutral' {
  const s = status.toLowerCase();
  if (s.includes('active') || s.includes('enabled')) return 'success';
  if (s.includes('warn') || s.includes('degrad') || s.includes('partial')) return 'warning';
  return 'neutral';
}

export function SecurityAuditScreen({ onFetchAudit, onFetchRecordDetail }: Props): ReactNode {
  const [data, setData] = useState<SecurityAuditData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const inspector = useRecordInspector(onFetchRecordDetail);

  const fetchRef = useRef(onFetchAudit);
  useEffect(() => {
    fetchRef.current = onFetchAudit;
  }, [onFetchAudit]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setFailed(false);
    try {
      const res = await fetchRef.current();
      if (res) setData(res);
      else setFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const header = (
    <PageHeader
      title="Security"
      description="How CoMemor sanitises stored output and what it has flagged. Each block says what kind of evidence it is."
      actions={
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void load()}
          disabled={isLoading}
        >
          {isLoading ? 'Refreshing…' : 'Refresh'}
        </button>
      }
    />
  );

  if (isLoading && !data) {
    return (
      <>
        {header}
        <div aria-busy="true" aria-label="Loading security audit">
          <Skeleton height={92} />
          <div style={{ height: 24 }} />
          <Skeleton height={220} />
        </div>
      </>
    );
  }

  if (!data) {
    return (
      <>
        {header}
        <ErrorState
          variant="block"
          title="Security audit unavailable"
          description="The bridge did not return the security audit."
          onRetry={() => void load()}
          retrying={isLoading}
        />
      </>
    );
  }

  const audit = data.poisoningAudit;

  return (
    <>
      {header}

      {failed && (
        <ErrorState
          title="Refresh failed"
          description="Showing the previous result."
          onRetry={() => void load()}
        />
      )}

      <div className="callout is-neutral">
        <Info size={16} />
        <div>
          <strong>This is not a guarantee of detection.</strong>
          <p>
            Redaction and quarantine are best-effort and pattern-based. The bridge does not measure
            recall or false-negative rate, so none is shown. A record that is not quarantined has
            not been proven safe.
          </p>
        </div>
      </div>

      <MetricStrip>
        <Metric
          label="Quarantined"
          value={formatNumber(audit.quarantinedCount)}
          tone={audit.quarantinedCount > 0 ? 'danger' : 'default'}
          note="Flagged and withheld from retrieval"
        />
        <Metric
          label="Records inspected"
          value={formatNumber(audit.totalInspected)}
          note="Most recent records, capped at 1,000 by the bridge"
        />
        <Metric
          label="Redaction layers"
          value={formatNumber(data.redactionLayers.length)}
          note="Described by the bridge"
        />
        <Metric
          label="Quarantine detectors"
          value={formatNumber(audit.detectors.length)}
          note="Described by the bridge"
        />
      </MetricStrip>

      <Section
        title="Redaction layers"
        description="Active implementation: what runs on output before it is stored. Status is as described by the bridge, not a live probe."
        flush
      >
        {data.redactionLayers.length === 0 ? (
          <EmptyState
            title="No layers described"
            description="The bridge returned no redaction layer descriptions."
          />
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th>Layer</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {data.redactionLayers.map((l) => (
                  <tr key={l.layer}>
                    <td className="cell-primary">{l.layer}</td>
                    <td>
                      <Badge tone={statusTone(l.status)}>{l.status}</Badge>
                    </td>
                    <td>
                      {l.note && <div>{l.note}</div>}
                      {l.patterns && l.patterns.length > 0 && (
                        <div className="chip-row" style={{ marginTop: 4 }}>
                          {l.patterns.map((p) => (
                            <span key={p} className="code-inline">
                              {p}
                            </span>
                          ))}
                        </div>
                      )}
                      {typeof l.threshold === 'number' && (
                        <div className="cell-secondary">Entropy threshold {l.threshold}</div>
                      )}
                      {typeof l.highEntropyCaptured === 'boolean' && (
                        <div className="cell-secondary">
                          High-entropy strings {l.highEntropyCaptured ? 'are' : 'are not'} captured
                        </div>
                      )}
                      {!l.note &&
                        !l.patterns?.length &&
                        l.threshold === undefined &&
                        l.highEntropyCaptured === undefined && (
                          <span className="muted">No further detail reported</span>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="Quarantine detectors"
        description="Heuristic detection: rules that flag suspicious records. Heuristics can miss attacks and can flag harmless records."
        flush
      >
        {audit.detectors.length === 0 ? (
          <EmptyState
            title="No detectors described"
            description="The bridge returned no detector descriptions."
          />
        ) : (
          <ul className="list">
            {audit.detectors.map((d) => (
              <li key={d.id}>
                <div className="list-main">
                  <div className="list-title">{d.name}</div>
                  <div className="list-sub mono">{d.id}</div>
                </div>
                <Badge tone={statusTone(d.status)}>{d.status}</Badge>
              </li>
            ))}
          </ul>
        )}
        {audit.note && <div className="table-foot">{audit.note}</div>}
      </Section>

      <Section
        title="Quarantined records"
        description="Recorded inspection: records that were flagged. Select one to see the full record and its redacted output."
        flush
      >
        {inspector.error && (
          <ErrorState
            title="Record could not be opened"
            description={inspector.error}
            onRetry={inspector.clearError}
          />
        )}
        {audit.quarantinedRecords.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck size={20} strokeWidth={1.5} />}
            title="No quarantined records"
            description={`${formatNumber(audit.totalInspected)} records were inspected and none is flagged. This does not prove the rest are safe.`}
          />
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th>Command</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Captured</th>
                </tr>
              </thead>
              <tbody>
                {audit.quarantinedRecords.map((r) => (
                  <tr
                    key={r.id}
                    className="is-clickable"
                    tabIndex={0}
                    onClick={() => void inspector.inspect(r.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void inspector.inspect(r.id);
                      }
                    }}
                  >
                    <td>
                      <div className="cell-cmd cell-clip" title={r.command}>
                        {r.command}
                      </div>
                      <div className="cell-secondary mono">{r.id}</div>
                    </td>
                    <td>{r.flagReason || <span className="muted">Not captured</span>}</td>
                    <td>
                      <Badge tone="danger">{r.status}</Badge>
                    </td>
                    <td title={r.createdAt}>{formatRelative(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Not measured" description="Evidence this dashboard cannot show.">
        <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-2)' }}>
          <li>Redaction recall and false-negative rate on real-world secrets.</li>
          <li>Detector precision and recall for poisoning attempts.</li>
          <li>Records created outside the inspected window (older than the newest 1,000).</li>
        </ul>
      </Section>

      <RecordDetailDrawer record={inspector.record} onClose={inspector.close} />
    </>
  );
}
