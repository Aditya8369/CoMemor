// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ClipboardCheck, ShieldAlert } from 'lucide-react';
import type { PendingApproval } from '../types.js';
import { ConfirmButton } from './shared/ConfirmButton.js';
import { PageHeader } from './shared/PageHeader.js';
import { Section } from './shared/Section.js';
import { Badge, type BadgeTone } from './shared/Badge.js';
import { EmptyState } from './shared/EmptyState.js';
import { ErrorState } from './shared/ErrorState.js';
import { Skeleton } from './shared/Skeleton.js';
import { CopyButton } from './shared/CopyButton.js';
import { formatDateTime, formatRelative } from '../lib/format.js';

interface Props {
  approvals?: PendingApproval[];
  isLoading?: boolean;
  onDecision: (id: string, decision: 'approve' | 'deny', notes?: string) => Promise<boolean>;
  onRefresh?: () => Promise<void>;
}

const RISK_ORDER: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const riskRank = (level?: string): number => RISK_ORDER[level?.toUpperCase() ?? ''] ?? 3;

function riskTone(level?: string): BadgeTone {
  switch (level?.toUpperCase()) {
    case 'HIGH':
      return 'danger';
    case 'MEDIUM':
      return 'warning';
    case 'LOW':
      return 'success';
    default:
      return 'neutral';
  }
}

export function ApprovalQueueScreen({
  approvals = [],
  isLoading,
  onDecision,
  onRefresh,
}: Props): ReactNode {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Refresh once when the screen opens. App passes a stable callback.
  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);
  useEffect(() => {
    void refreshRef.current?.();
  }, []);

  const act = async (id: string, decision: 'approve' | 'deny') => {
    setSubmitting(id);
    setFailedId(null);
    try {
      const ok = await onDecision(id, decision, notes[id]);
      if (ok) {
        setNotes((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      } else setFailedId(id);
    } finally {
      setSubmitting(null);
    }
  };

  const refresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const sorted = [...approvals].sort(
    (a, b) =>
      riskRank(a.risk?.level) - riskRank(b.risk?.level) ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );

  return (
    <>
      <PageHeader
        title="Proposal audit"
        description="Commands an agent proposed that need a human decision. This page records your decision in the audit log."
        actions={
          onRefresh && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void refresh()}
              disabled={refreshing}
            >
              {refreshing ? 'Refreshing…' : 'Refresh queue'}
            </button>
          )
        }
      />

      <div className="callout is-warning">
        <ShieldAlert size={16} />
        <div>
          <strong>Recording a decision does not run anything.</strong>
          <p>
            The dashboard bridge is read-only with respect to your system: it never executes
            commands. An approval here is an audit entry, not authorisation to execute. Run commands
            yourself, in your own shell, after review.
          </p>
        </div>
      </div>

      <Section
        title="Pending proposals"
        description="Highest risk first. Resolved proposals leave this list; the bridge does not expose decision history, so earlier decisions are not shown here."
        flush
      >
        {isLoading && approvals.length === 0 ? (
          <div style={{ padding: 16 }} aria-busy="true" aria-label="Loading proposals">
            <Skeleton height={120} />
          </div>
        ) : sorted.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck size={20} strokeWidth={1.5} />}
            title="No proposals awaiting a decision"
            description="When an agent proposes a command that CoMemor’s policy flags for review, it appears here with its risk assessment."
          />
        ) : (
          sorted.map((a) => {
            const busy = submitting === a.approvalId;
            return (
              <article
                key={a.approvalId}
                className="approval"
                aria-label={`Proposal ${a.approvalId}`}
              >
                <div className="approval-head">
                  <div style={{ minWidth: 0 }}>
                    <div className="approval-badges">
                      <Badge tone={riskTone(a.risk?.level)}>
                        {(a.risk?.level ?? 'Unknown').toString()} risk
                      </Badge>
                      <Badge tone="warning">Pending</Badge>
                      <span className="muted" title={formatDateTime(a.createdAt)}>
                        Proposed {formatRelative(a.createdAt)}
                      </span>
                    </div>
                    <div className="muted mono" style={{ fontSize: 12 }}>
                      {a.approvalId}
                    </div>
                  </div>
                </div>

                <div className="approval-grid">
                  <div>
                    <div className="field-label">Proposed command</div>
                    <div className="code-line">
                      <pre className="code code-scroll">{a.requestedCommand}</pre>
                      <CopyButton value={a.requestedCommand} label="Copy command" />
                    </div>
                  </div>

                  <dl className="dl">
                    <dt>Reason for review</dt>
                    <dd>{a.reason || <span className="is-missing">Not captured</span>}</dd>
                    <dt>Risk factors</dt>
                    <dd>
                      {a.risk?.reasons?.length ? (
                        <ul style={{ margin: 0, paddingLeft: 18 }}>
                          {a.risk.reasons.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="is-missing">Not captured</span>
                      )}
                    </dd>
                    <dt>Related record</dt>
                    <dd className={a.recordId ? 'mono' : 'is-missing'}>
                      {a.recordId ?? 'None linked'}
                    </dd>
                    <dt>Previous decision</dt>
                    <dd className="is-missing">
                      Not available — the bridge returns unresolved proposals only
                    </dd>
                  </dl>

                  <div>
                    <label className="field-label" htmlFor={`notes-${a.approvalId}`}>
                      Reviewer notes (stored with the audit entry)
                    </label>
                    <textarea
                      id={`notes-${a.approvalId}`}
                      className="input"
                      rows={2}
                      style={{
                        height: 'auto',
                        width: '100%',
                        padding: '8px 12px',
                        resize: 'vertical',
                      }}
                      placeholder="Why this decision? Optional."
                      value={notes[a.approvalId] ?? ''}
                      onChange={(e) => setNotes((p) => ({ ...p, [a.approvalId]: e.target.value }))}
                      disabled={busy}
                    />
                  </div>

                  {failedId === a.approvalId && (
                    <ErrorState
                      title="Decision was not recorded"
                      description="The bridge rejected or could not receive the request. Nothing was changed."
                    />
                  )}

                  <div className="approval-actions">
                    <ConfirmButton
                      variant="danger"
                      confirmLabel="Confirm: record denial"
                      confirmText="Confirm denial"
                      disabled={busy}
                      onConfirm={() => act(a.approvalId, 'deny')}
                    >
                      Record denial
                    </ConfirmButton>
                    <ConfirmButton
                      variant="primary"
                      confirmLabel="Confirm: record approval"
                      confirmText="Confirm (nothing runs)"
                      disabled={busy}
                      onConfirm={() => act(a.approvalId, 'approve')}
                    >
                      Record approval
                    </ConfirmButton>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </Section>
    </>
  );
}
