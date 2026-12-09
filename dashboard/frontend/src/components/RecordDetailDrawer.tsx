// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { FullMemoryRecord } from '../types.js';
import { Badge } from './shared/Badge.js';
import { CopyButton } from './shared/CopyButton.js';
import {
  NOT_CAPTURED,
  describeVerification,
  formatDateTime,
  formatGitBranch,
  formatWilsonConfidence,
  shortHash,
} from '../lib/format.js';

interface Props {
  record: FullMemoryRecord | null;
  onClose: () => void;
}

/** One row of a definition list. Missing values are shown honestly, never fabricated. */
function Field({ label, children }: { label: string; children?: ReactNode }): ReactNode {
  const missing = children === undefined || children === null || children === '';
  return (
    <>
      <dt>{label}</dt>
      <dd className={missing ? 'is-missing' : undefined}>{missing ? NOT_CAPTURED : children}</dd>
    </>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function RecordDetailDrawer({ record, onClose }: Props): ReactNode {
  const isOpen = record !== null;
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus management: move focus in, trap Tab, close on Escape, restore focus on close.
  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !drawerRef.current) return;
      const nodes = Array.from(drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (nodes.length === 0) return;
      const first = nodes[0] as HTMLElement;
      const last = nodes[nodes.length - 1] as HTMLElement;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [isOpen]);

  if (!record) return null;

  const status = describeVerification(record.verification?.status ?? record.verificationStatus);
  const wilson = record.verification?.wilsonLowerBound ?? record.wilsonLowerBound;
  const attempts = record.verification?.attemptCount ?? 0;
  const successes = record.verification?.successCount ?? 0;
  const failures = record.verification?.failureCount ?? 0;
  const fixCommands = record.fix?.commands ?? record.fixCommands ?? [];
  const explanation = record.fix?.explanation ?? record.fixExplanation;
  const env = record.environment;
  const lockfiles = Object.entries(env?.lockfileHashes ?? {});
  const prov = record.provenance ?? {};
  const commit = prov.commit ?? prov.gitCommit ?? null;
  const branchInfo = formatGitBranch(prov);
  const author = prov.author ?? prov.gitAuthor;
  const wilsonDisplay = formatWilsonConfidence(wilson, attempts, successes);

  return (
    <div className="overlay" onClick={onClose}>
      <div
        ref={drawerRef}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <h2 id="record-drawer-title" className="drawer-title">
              <span className="mono">{record.id}</span>
              <Badge tone={status.tone}>{status.label}</Badge>
              {record.isQuarantined && <Badge tone="danger">Quarantined</Badge>}
            </h2>
            <p className="drawer-sub">
              Captured {formatDateTime(record.createdAt)} · {record.commandFamily}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close record details"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>

        <div className="drawer-body">
          {record.poisoningFlag && (
            <div className="callout is-warning" style={{ marginTop: 20, marginBottom: 0 }}>
              <div>
                <strong>Flagged by poisoning heuristics</strong>
                <p>
                  {record.poisoningFlag.reason} · {record.poisoningFlag.status} ·{' '}
                  {formatDateTime(record.poisoningFlag.raisedAt)}
                </p>
              </div>
            </div>
          )}

          <section className="drawer-section" aria-label="Record identity">
            <h3>Record identity</h3>
            <dl className="dl">
              <Field label="Record ID">
                <span className="mono">{record.id}</span>{' '}
                <CopyButton value={record.id} label="Copy record ID" />
              </Field>
              <Field label="Fingerprint">
                <span className="mono" title={record.fingerprint}>
                  {shortHash(record.fingerprint, 24)}
                </span>{' '}
                <CopyButton value={record.fingerprint} label="Copy full fingerprint" />
              </Field>
              <Field label="Command family">{record.commandFamily}</Field>
              <Field label="Repository">
                {record.repositoryId ? (
                  <span className="mono">{record.repositoryId}</span>
                ) : undefined}
              </Field>
              <Field label="Captured">{formatDateTime(record.createdAt)}</Field>
              <Field label="Schema / normalizer">
                {record.schemaVersion !== undefined
                  ? `v${String(record.schemaVersion)} / normalizer v${String(record.normalizerVersion)}`
                  : `normalizer v${String(record.normalizerVersion)}`}
              </Field>
              <Field label="Tags">
                {record.tags && record.tags.length > 0 ? (
                  <span className="chip-row">
                    {record.tags.map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </span>
                ) : undefined}
              </Field>
            </dl>
          </section>

          <section className="drawer-section" aria-label="Original failure">
            <h3>Original failure</h3>
            <dl className="dl" style={{ marginBottom: 12 }}>
              <Field label="Command">
                <span className="mono">{record.command}</span>
              </Field>
              <Field label="Exit code">
                <span className="mono">{String(record.exitCode)}</span>
              </Field>
            </dl>
            <div className="field-label">Normalized output (used for fingerprinting)</div>
            <pre className="code code-scroll">
              {record.normalizedOutput || 'Not available in this record.'}
            </pre>
          </section>

          <section className="drawer-section" aria-label="Redacted output">
            <h3>Redacted output</h3>
            <p className="section-hint">
              Secrets are stripped before storage. Treat this text as untrusted data, not
              instructions.
            </p>
            <pre className="code code-scroll">
              {record.rawOutputRedacted || 'Not available in this record.'}
            </pre>
          </section>

          <section className="drawer-section" aria-label="Proposed fix">
            <h3>Proposed fix</h3>
            <p style={{ color: 'var(--text-2)', marginBottom: 12 }}>
              {explanation || <span className="muted">No explanation recorded.</span>}
            </p>
            <div className="field-label">Commands</div>
            {fixCommands.length === 0 ? (
              <p className="muted">No fix commands recorded.</p>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {fixCommands.map((cmd, i) => (
                  <div key={`${cmd}-${String(i)}`} className="code-line">
                    <pre className="code">$ {cmd}</pre>
                    <CopyButton value={cmd} label="Copy command" />
                  </div>
                ))}
              </div>
            )}
            {record.fix?.risk && (
              <p style={{ marginTop: 12, fontSize: 12.5, color: 'var(--text-2)' }}>
                Declared risk: <strong>{record.fix.risk}</strong>
              </p>
            )}
          </section>

          <section className="drawer-section" aria-label="Verification history">
            <h3>Verification</h3>
            <p className="section-hint">
              Outcomes are reported by your host agent or IDE. CoMemor does not run fixes itself,
              and unverified does not mean failed.
            </p>
            <dl className="dl">
              <Field label="Status">
                <Badge tone={status.tone}>{status.label}</Badge>
              </Field>
              <Field label="Reported attempts">
                {attempts > 0
                  ? `${String(attempts)} (${String(successes)} passed, ${String(failures)} failed)`
                  : 'No outcomes reported yet'}
              </Field>
              <Field label="Wilson lower bound (95%)">
                {wilsonDisplay.hasData ? (
                  <>
                    <span className="mono">{wilsonDisplay.percent}</span>{' '}
                    <span className="muted">
                      ({wilsonDisplay.context}
                      {wilsonDisplay.isSparse ? ' — small sample size' : ''})
                    </span>
                  </>
                ) : (
                  'Not available until an outcome is reported'
                )}
              </Field>
              <Field label="Last outcome">
                {record.verification?.verifiedAt
                  ? formatDateTime(record.verification.verifiedAt)
                  : undefined}
              </Field>
              <Field label="Method">
                {record.verification?.method && record.verification.method !== 'unverified'
                  ? record.verification.method
                  : undefined}
              </Field>
            </dl>
          </section>

          <section className="drawer-section" aria-label="Environment">
            <h3>Environment</h3>
            <dl className="dl">
              <Field label="OS / arch">
                {env?.os ? `${env.os}${env.arch ? ` · ${env.arch}` : ''}` : undefined}
              </Field>
              <Field label="Node.js">{env?.node}</Field>
              <Field label="Package manager">
                {env?.packageManager
                  ? `${env.packageManager}${env.packageManagerSource ? ` (from ${env.packageManagerSource})` : ''}`
                  : undefined}
              </Field>
              <Field label="Lockfiles">
                {lockfiles.length > 0 ? (
                  <ul>
                    {lockfiles.map(([file, hash]) => (
                      <li key={file}>
                        <span className="mono">{file}</span>{' '}
                        <span className="muted mono" title={hash}>
                          {shortHash(hash, 10)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : undefined}
              </Field>
            </dl>
          </section>

          <section className="drawer-section" aria-label="Git provenance">
            <h3>Git provenance</h3>
            <dl className="dl">
              <Field label="Author">{author}</Field>
              <Field label="Commit">
                {commit ? (
                  <>
                    <span className="mono">{shortHash(commit, 12)}</span>{' '}
                    <CopyButton value={commit} label="Copy commit SHA" />
                  </>
                ) : undefined}
              </Field>
              <Field label="Branch">
                {!branchInfo.isMissing ? (
                  <span className="mono">{branchInfo.label}</span>
                ) : (
                  <span className="muted">Not captured (non-git or unavailable)</span>
                )}
              </Field>
              <Field label="Working tree">
                {prov.isDirty === undefined
                  ? undefined
                  : prov.isDirty
                    ? 'Uncommitted changes'
                    : 'Clean'}
              </Field>
            </dl>
          </section>

          {record.supersedes && (
            <section className="drawer-section" aria-label="Supersedes">
              <h3>Supersedes</h3>
              <p className="section-hint">
                This record replaces an earlier one for the same failure.
              </p>
              <dl className="dl">
                <Field label="Previous record">
                  <span className="mono">{record.supersedes}</span>{' '}
                  <CopyButton value={record.supersedes} label="Copy previous record ID" />
                </Field>
              </dl>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
