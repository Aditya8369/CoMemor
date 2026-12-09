// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import { type ReactNode } from 'react';
import { AlertTriangle, ClipboardCheck, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { BridgeHealth, LogEvent, MemoryRecordSummary, MemoryStats } from '../types.js';
import { PageHeader } from './shared/PageHeader.js';
import { Section } from './shared/Section.js';
import { Metric, MetricStrip } from './shared/Metric.js';
import { Badge } from './shared/Badge.js';
import { EmptyState } from './shared/EmptyState.js';
import { Skeleton } from './shared/Skeleton.js';
import { InfoTooltip } from './shared/InfoTooltip.js';
import {
  formatClock,
  formatNumber,
  formatPercent,
  workspaceNameFromMemoryDir,
} from '../lib/format.js';
import {
  eventName,
  parseEventTime,
  severityOf,
  SEVERITY_LABEL,
  SEVERITY_TONE,
} from '../lib/events.js';

interface Props {
  stats: MemoryStats | null;
  records: MemoryRecordSummary[];
  events: LogEvent[];
  pendingApprovals: number;
  health: BridgeHealth | null;
  isStreaming: boolean;
  isLoading: boolean;
  onNavigate: (screen: string) => void;
}

function OverviewSkeleton(): ReactNode {
  return (
    <div aria-busy="true" aria-label="Loading overview">
      <Skeleton height={92} />
      <Skeleton height={140} />
      <Skeleton height={200} />
    </div>
  );
}

export function OverviewScreen({
  stats,
  records,
  events,
  pendingApprovals,
  health,
  isStreaming,
  isLoading,
  onNavigate,
}: Props): ReactNode {
  const header = (
    <PageHeader
      title="Workspace overview"
      description="What the local memory store holds, what needs a human decision, and how much to trust it."
    />
  );

  if (!stats && isLoading) {
    return (
      <>
        {header}
        <OverviewSkeleton />
      </>
    );
  }

  if (!stats) {
    return (
      <>
        {header}
        <Section>
          <EmptyState
            title="No statistics available"
            description="The bridge did not return memory statistics. Check that the dashboard was started with the CoMemor CLI, then use Refresh."
          />
        </Section>
      </>
    );
  }

  const total = stats.totalRecords;
  const workspace = workspaceNameFromMemoryDir(health?.memoryDir);

  // Verification mix of the loaded record page (the bridge list is capped at 100).
  const loaded = records.length;
  const failed = records.filter((r) => r.verificationStatus === 'failed').length;
  const unverified = records.filter(
    (r) => r.verificationStatus !== 'verified_success' && r.verificationStatus !== 'failed',
  ).length;
  const failedLoaded = records.filter((r) => r.verificationStatus === 'failed' && !r.isQuarantined);

  const age = stats.ageDistribution;
  const ageTotal = age.under1h + age.under24h + age.under7d + age.over7d;
  const ageBuckets = [
    { label: 'Under 1 hour', value: age.under1h, color: 'var(--accent)' },
    { label: '1–24 hours', value: Math.max(0, age.under24h), color: 'var(--info)' },
    { label: '1–7 days', value: Math.max(0, age.under7d), color: 'var(--violet)' },
    { label: 'Over 7 days', value: age.over7d, color: 'var(--text-3)' },
  ];

  const attention: Array<{
    key: string;
    icon: ReactNode;
    tone: string;
    title: string;
    detail: string;
    action: string;
    screen: string;
  }> = [];
  if (pendingApprovals > 0) {
    attention.push({
      key: 'approvals',
      icon: <ClipboardCheck size={16} />,
      tone: 'is-warning',
      title: `${formatNumber(pendingApprovals)} proposal${pendingApprovals === 1 ? '' : 's'} awaiting a decision`,
      detail: 'Decisions are recorded in the audit log. They do not execute anything.',
      action: 'Review proposals',
      screen: 'approvals',
    });
  }
  if (stats.quarantinedCount > 0) {
    attention.push({
      key: 'quarantine',
      icon: <ShieldAlert size={16} />,
      tone: 'is-danger',
      title: `${formatNumber(stats.quarantinedCount)} quarantined record${stats.quarantinedCount === 1 ? '' : 's'}`,
      detail: 'Flagged by heuristic detectors and withheld from retrieval. Inspect the reasons.',
      action: 'Inspect quarantine',
      screen: 'security',
    });
  }
  if (failedLoaded.length > 0) {
    attention.push({
      key: 'failed',
      icon: <AlertTriangle size={16} />,
      tone: 'is-warning',
      title: `${formatNumber(failedLoaded.length)} record${failedLoaded.length === 1 ? '' : 's'} with a failed verification report`,
      detail: `Among the ${formatNumber(loaded)} most recent records loaded here.`,
      action: 'Open records',
      screen: 'records',
    });
  }

  const recent = events.slice(-6).reverse();

  return (
    <>
      {header}

      <Section
        title="Health summary"
        description="Component states as reported by the bridge. The event stream is shown separately and does not imply store health."
      >
        <dl className="dl">
          <dt>Local bridge</dt>
          <dd>
            {health ? (
              <Badge tone="success" dot>
                Responding
              </Badge>
            ) : (
              <Badge tone="danger" dot>
                Not responding
              </Badge>
            )}
          </dd>
          <dt>Workspace</dt>
          <dd className={workspace ? undefined : 'is-missing'}>{workspace ?? 'Not available'}</dd>
          <dt>Memory directory</dt>
          <dd className={health?.memoryDir ? 'mono' : 'is-missing'}>
            {health?.memoryDir ?? 'Not available'}
          </dd>
          <dt>Live event stream</dt>
          <dd>
            <Badge tone={isStreaming ? 'success' : 'warning'} dot>
              {isStreaming ? 'Connected' : 'Reconnecting'}
            </Badge>
          </dd>
          <dt>Pending proposals</dt>
          <dd>{formatNumber(pendingApprovals)}</dd>
        </dl>
      </Section>

      <MetricStrip>
        <Metric
          label="Total records"
          value={formatNumber(total)}
          note="Stored failure → fix pairs"
        />
        <Metric
          label="Reported verified"
          value={formatNumber(stats.verifiedCount)}
          tone="success"
          note="A verification outcome was reported; not independently re-run"
        />
        <Metric
          label="Stale"
          value={formatNumber(stats.staleCount)}
          tone={stats.staleCount > 0 ? 'warning' : 'default'}
          note="Evaluated at retrieval time, not persisted"
        />
        <Metric
          label="Quarantined"
          value={formatNumber(stats.quarantinedCount)}
          tone={stats.quarantinedCount > 0 ? 'danger' : 'default'}
          note="Withheld from retrieval"
          onClick={() => onNavigate('security')}
          ariaLabel="Open security screen"
        />
        <Metric
          label={
            <>
              Verification confidence{' '}
              <InfoTooltip content="Mean Wilson 95% lower bound over records with verification attempts. It is a conservative estimate of how often a fix worked, not a pass rate and not retrieval similarity." />
            </>
          }
          value={total === 0 ? '—' : formatPercent(stats.successRate, 1)}
          note="Statistical lower bound"
        />
      </MetricStrip>

      <Section
        title="Needs attention"
        description="Items that wait on a person. Unverified records are not listed: unverified does not mean failed."
        flush
      >
        {attention.length === 0 ? (
          <div className="callout is-neutral" style={{ margin: 16 }}>
            <ShieldCheck size={16} />
            <div>
              <strong>Nothing is waiting on you.</strong>
              <p>No pending proposals, quarantined records or failed verification reports.</p>
            </div>
          </div>
        ) : (
          <ul className="list">
            {attention.map((a) => (
              <li key={a.key}>
                <span className={`list-icon ${a.tone}`}>{a.icon}</span>
                <div className="list-main">
                  <div className="list-title">{a.title}</div>
                  <div className="list-sub">{a.detail}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigate(a.screen)}
                >
                  {a.action}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="grid-2">
        <Section
          title="Record age"
          description="Time since each record was captured. Buckets are mutually exclusive."
        >
          {ageTotal === 0 ? (
            <EmptyState
              title="No records yet"
              description="Records appear after an agent calls record_failure_success through the CoMemor MCP server."
            />
          ) : (
            <>
              <div className="stackbar" role="img" aria-label="Record age distribution">
                {ageBuckets.map((b) => (
                  <span
                    key={b.label}
                    style={{ flexGrow: b.value, background: b.color }}
                    title={`${b.label}: ${String(b.value)}`}
                  />
                ))}
              </div>
              <div className="legend">
                {ageBuckets.map((b) => (
                  <div key={b.label} className="legend-item">
                    <span>
                      <span className="legend-swatch" style={{ background: b.color }} />
                      {b.label}
                    </span>
                    <strong className="num">{formatNumber(b.value)}</strong>
                  </div>
                ))}
              </div>
            </>
          )}
        </Section>

        <Section
          title="Verification status"
          description={`Across the ${formatNumber(loaded)} most recent records loaded in this view.`}
        >
          {loaded === 0 ? (
            <EmptyState
              title="No records loaded"
              description="Verification status appears once records exist."
            />
          ) : (
            <dl className="dl">
              <dt>Reported verified</dt>
              <dd>{formatNumber(loaded - failed - unverified)}</dd>
              <dt>Unverified</dt>
              <dd>
                {formatNumber(unverified)} <span className="muted">no outcome reported yet</span>
              </dd>
              <dt>Failed verification</dt>
              <dd>{formatNumber(failed)}</dd>
            </dl>
          )}
        </Section>
      </div>

      <Section
        title="Recent activity"
        description="Latest events from the live stream."
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('feed')}>
            Open live activity
          </button>
        }
        flush
      >
        {recent.length === 0 ? (
          <EmptyState
            title="No events received"
            description="Events appear when an agent uses CoMemor tools while this console is connected."
          />
        ) : (
          <ul className="list">
            {recent.map((e, i) => {
              const sev = severityOf(e);
              const when = parseEventTime(e);
              return (
                <li key={`${String(e.time)}-${String(i)}`}>
                  <Badge tone={SEVERITY_TONE[sev]}>{SEVERITY_LABEL[sev]}</Badge>
                  <div className="list-main">
                    <span className="mono">{eventName(e)}</span>
                    {e.command && <span className="list-sub mono"> {e.command}</span>}
                  </div>
                  <span className="list-meta mono">{when ? formatClock(when) : '—'}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}
