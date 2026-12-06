import { type ReactNode, type KeyboardEvent } from 'react';
import type { MemoryStats } from '../types.js';
import { InfoButton } from './shared/InfoTooltip.js';

interface Props {
  stats: MemoryStats | null;
  isLoading?: boolean;
  onNavigate: (screen: string) => void;
}

/* ── Helpers ─────────────────────────────────────────────────────── */
function clickableProps(onActivate: () => void, label?: string) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': label,
    onClick: onActivate,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onActivate();
      }
    },
  };
}

function LabelWithInfo({ text, info }: { text: string; info: ReactNode }): ReactNode {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
      {text}
      <InfoButton content={info} />
    </span>
  );
}

/* ── Subsystem status row ────────────────────────────────────────── */
interface SubsystemRowProps {
  title: string;
  description: string;
  tags: { label: string; variant: string }[];
  info: ReactNode;
}

function SubsystemRow({ title, description, tags, info }: SubsystemRowProps): ReactNode {
  return (
    <div className="subsystem-row">
      <div className="subsystem-row-header">
        <span className="subsystem-row-title">
          {title}
          <InfoButton content={info} size="sm" />
        </span>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {tags.map((t) => (
            <span key={t.label} className={`badge ${t.variant}`}>
              {t.label}
            </span>
          ))}
        </div>
      </div>
      <div className="subsystem-row-desc">{description}</div>
    </div>
  );
}

/* ── SVG icons for empty / status ───────────────────────────────── */
function IconShield(): ReactNode {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function IconCheck(): ReactNode {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <polyline points="2 6 5 9 10 3" />
    </svg>
  );
}

function IconAlert(): ReactNode {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
      <path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    </svg>
  );
}

/* ── Main component ─────────────────────────────────────────────── */
export function OverviewScreen({ stats, isLoading, onNavigate }: Props): ReactNode {
  if (isLoading) {
    return (
      <div>
        <div className="screen-header">
          <div
            className="skeleton-box"
            style={{ width: '240px', height: '28px', marginBottom: '8px' }}
          />
          <div className="skeleton-box" style={{ width: '380px', height: '16px' }} />
        </div>
        <div className="stat-hero-grid">
          <div className="skeleton-box" style={{ height: '120px' }} />
          <div className="skeleton-box" style={{ height: '120px' }} />
          <div className="skeleton-box" style={{ height: '120px' }} />
        </div>
        <div className="stat-grid">
          <div className="skeleton-box" style={{ height: '96px' }} />
          <div className="skeleton-box" style={{ height: '96px' }} />
          <div className="skeleton-box" style={{ height: '96px' }} />
        </div>
        <div className="panel" style={{ height: '200px' }}>
          <div className="skeleton-box" style={{ height: '100%' }} />
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div>
        <div className="screen-header">
          <h1 className="screen-title">System Overview</h1>
        </div>
        <div className="panel">
          <div className="empty-state">
            <div className="empty-state-icon">
              <IconShield />
            </div>
            <h2 className="empty-state-title">No Memory Telemetry Active</h2>
            <p className="empty-state-desc">
              No records yet. Once an MCP client calls <code>record_failure</code> or{' '}
              <code>find_fix</code>, telemetry will populate here.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const age = stats.ageDistribution ?? { under1h: 0, under24h: 0, under7d: 0, over7d: 0 };
  const ageMax = Math.max(1, age.under1h, age.under24h, age.under7d, age.over7d);

  const hasQuarantine = stats.quarantinedCount > 0;
  const hasStale = stats.staleCount > 0;
  const verifiedPct =
    stats.totalRecords > 0 ? Math.round((stats.verifiedCount / stats.totalRecords) * 100) : 0;

  return (
    <div>
      <div className="screen-header">
        <div className="screen-title-row">
          <div>
            <h1 className="screen-title">System Overview</h1>
            <p className="screen-subtitle">
              Health of your agent's memory at a glance. Anything that needs your attention appears
              first.
            </p>
          </div>
          <div
            className={`badge ${hasQuarantine ? 'rose' : 'emerald'}`}
            style={{ padding: '0.32rem 0.7rem', fontSize: '0.78rem', alignSelf: 'flex-start' }}
          >
            {hasQuarantine ? <IconAlert /> : <IconCheck />}
            {hasQuarantine ? 'Action Required' : 'System Nominal'}
          </div>
        </div>
      </div>

      {/* ── Needs attention (only when something is wrong) ── */}
      {(hasQuarantine || hasStale) && (
        <div className="attention-banner">
          {hasQuarantine && (
            <div className="attention-item danger">
              <span>
                <strong>
                  {stats.quarantinedCount} quarantined{' '}
                  {stats.quarantinedCount === 1 ? 'memory' : 'memories'}
                </strong>{' '}
                blocked from retrieval pending review.
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onNavigate('security')}
              >
                Open Security Audit
              </button>
            </div>
          )}
          {hasStale && (
            <div className="attention-item warning">
              <span>
                <strong>
                  {stats.staleCount} stale {stats.staleCount === 1 ? 'record' : 'records'}
                </strong>{' '}
                may no longer match your current lockfiles.
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onNavigate('records')}
              >
                Review Records
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Primary Hero Metrics ── */}
      <div className="stat-hero-grid">
        {/* 1. Quarantine / Poisoning */}
        <div
          className={`stat-hero-card ${hasQuarantine ? 'rose' : 'emerald'}`}
          {...clickableProps(() => onNavigate('security'), 'View security quarantine audit')}
        >
          <div className="stat-label">
            <LabelWithInfo
              text="Quarantine Flags"
              info={
                <>
                  <strong>Quarantine Flags</strong>
                  Count of memories isolated due to suspected prompt-injection or adversarial
                  content. A non-zero value requires immediate review in the <em>
                    Security Audit
                  </em>{' '}
                  tab.
                  <br />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.75em' }}>
                    Example: a memory containing <code>{'</s>[INST]'}</code> would trigger
                    quarantine.
                  </span>
                </>
              }
            />
            <span className={`badge ${hasQuarantine ? 'rose' : 'emerald'}`}>
              {hasQuarantine ? 'ACTION REQUIRED' : 'CLEAN'}
            </span>
          </div>
          <div
            className="stat-value"
            style={{ color: hasQuarantine ? 'var(--status-danger)' : 'var(--status-success)' }}
          >
            {stats.quarantinedCount}
          </div>
          <div className="stat-subtext">
            {hasQuarantine
              ? 'Isolated memories blocked from retrieval. Click to review.'
              : 'No adversarial memories detected.'}
          </div>
        </div>

        {/* 2. Stale Drift */}
        <div
          className={`stat-hero-card ${hasStale ? 'amber' : 'emerald'}`}
          {...clickableProps(() => onNavigate('records'), 'View stale warnings')}
        >
          <div className="stat-label">
            <LabelWithInfo
              text="Stale Records"
              info={
                <>
                  <strong>Stale Records</strong>
                  Memories whose associated dependency lockfile has changed since the fix was
                  verified. This means the fix may no longer apply to the current codebase.
                  <br />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.75em' }}>
                    Triggered when <code>package-lock.json</code> or <code>Cargo.lock</code> hash
                    drifts.
                  </span>
                </>
              }
            />
            <span className={`badge ${hasStale ? 'amber' : 'emerald'}`}>
              {hasStale ? 'DRIFT DETECTED' : 'IN SYNC'}
            </span>
          </div>
          <div
            className="stat-value"
            style={{ color: hasStale ? 'var(--status-warning)' : 'var(--text-primary)' }}
          >
            {stats.staleCount}
          </div>
          <div className="stat-subtext">
            {hasStale
              ? 'Re-verification advised. Click to review.'
              : 'All records match current lockfiles.'}
          </div>
        </div>

        {/* 3. Statistical Confidence */}
        <div className="stat-hero-card emerald">
          <div className="stat-label">
            <LabelWithInfo
              text="Fix Confidence"
              info={
                <>
                  <strong>Wilson Score Lower Bound (95% CI)</strong>
                  A conservative statistical confidence score for the fix-success rate. Unlike a raw
                  success rate, the Wilson lower bound avoids over-optimistic estimates when the
                  sample size is small.
                  <br />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.75em' }}>
                    E.g., 3 successes / 3 attempts = 100% raw rate, but Wilson CI &asymp; 43% at
                    95%.
                  </span>
                </>
              }
            />
            <span className="badge emerald">95% CI</span>
          </div>
          <div className="stat-value" style={{ color: 'var(--status-success)' }}>
            {(stats.successRate * 100).toFixed(1)}%
          </div>
          <div className="stat-subtext">
            Conservative lower bound — prevents over-confident fix recommendations.
          </div>
        </div>
      </div>

      {/* ── Secondary Telemetry Cards ── */}
      <div className="stat-grid">
        <div
          className="stat-card"
          {...clickableProps(() => onNavigate('records'), 'Browse all records')}
        >
          <div className="stat-label">
            <LabelWithInfo
              text="Total Records"
              info={
                <>
                  <strong>Total Memory Records</strong>
                  All indexed error-fix pairs stored by this agent. Each record links an error
                  fingerprint to a validated fix and is scoped to a repository.
                </>
              }
            />
            <span className="badge gray">Catalog</span>
          </div>
          <div className="stat-value">{stats.totalRecords}</div>
          <div className="stat-subtext">Total indexed error-fix pairs</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <LabelWithInfo
              text="Verified Fixes"
              info={
                <>
                  <strong>Verified Fixes</strong>
                  Records that have been confirmed via reported host verification outcomes or
                  operator review. Verified fixes carry higher retrieval weight.
                </>
              }
            />
            <span className="badge gray">Confirmed</span>
          </div>
          <div className="stat-value">{stats.verifiedCount}</div>
          <div className="stat-subtext">
            {stats.totalRecords > 0
              ? `${verifiedPct}% of all records · reported or operator-reviewed`
              : 'Reported verified or operator-reviewed'}
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">
            <LabelWithInfo
              text="Unique Fingerprints"
              info={
                <>
                  <strong>Unique Error Fingerprints</strong>
                  Deduplicated SHA-256 hashes of normalized error payloads. Two errors with
                  different line numbers but the same root cause produce the same fingerprint,
                  preventing duplicate records.
                </>
              }
            />
            <span className="badge gray">SHA-256</span>
          </div>
          <div className="stat-value">{stats.exactFingerprints}</div>
          <div className="stat-subtext">Deduplicated by normalized error hash</div>
        </div>
      </div>

      {/* ── Age distribution + subsystem reference side by side ── */}
      <div className="split-grid">
        <div className="panel">
          <div className="panel-header">
            <h2
              className="panel-title"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              Memory Age Distribution
              <InfoButton
                size="md"
                content={
                  <>
                    <strong>Age-Based Retrieval Weighting</strong>
                    Older, unverified records receive a decay penalty during retrieval scoring.
                    Fresh records are trusted more because the environment is less likely to have
                    changed.
                    <br />
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75em' }}>
                      Weight tiers: &lt;1h = 1.0&times;, &lt;24h = 0.95&times;, &lt;7d =
                      0.85&times;, 7d+ = 0.70&times;
                    </span>
                  </>
                }
              />
            </h2>
            <span className="badge gray" style={{ fontSize: '0.72rem' }}>
              Retrieval weight
            </span>
          </div>

          <div className="age-dist-grid">
            {[
              {
                label: '< 1 Hour',
                sub: 'Fresh',
                count: age.under1h,
                color: 'var(--status-success)',
                decay: '1.0×',
              },
              {
                label: '< 24 Hours',
                sub: 'Recent',
                count: age.under24h,
                color: 'var(--text-secondary)',
                decay: '0.95×',
              },
              {
                label: '< 7 Days',
                sub: 'Established',
                count: age.under7d,
                color: 'var(--text-muted)',
                decay: '0.85×',
              },
              {
                label: '7+ Days',
                sub: 'Aging',
                count: age.over7d,
                color: 'var(--border-strong)',
                decay: '0.70×',
              },
            ].map((item) => (
              <div key={item.label} className="age-dist-cell">
                <div className="age-dist-header">
                  <div>
                    <div className="age-dist-label">{item.label}</div>
                    <div className="age-dist-sub">{item.sub}</div>
                  </div>
                  <strong
                    className="mono"
                    style={{ color: 'var(--text-primary)', fontSize: '1.1rem' }}
                  >
                    {item.count}
                  </strong>
                </div>

                <div className="age-dist-bar-track">
                  <div
                    className="age-dist-bar-fill"
                    style={{
                      width: item.count > 0 ? `${Math.max(3, (item.count / ageMax) * 100)}%` : '0%',
                      background: item.color,
                    }}
                  />
                </div>

                <div className="age-dist-weight">
                  Weight <span style={{ color: item.color, fontWeight: 600 }}>{item.decay}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">How it's protected</h2>
            <span className="badge gray">Built-in safeguards</span>
          </div>

          <div className="subsystem-rows">
            <SubsystemRow
              title="Transport & Channel"
              description="MCP 1.x stdio transport (2024-11-05 baseline). Bridge operates strictly on loopback (127.0.0.1)."
              tags={[
                { label: 'stdio', variant: 'gray' },
                { label: 'Zero stdout leaks', variant: 'emerald' },
              ]}
              info={
                <>
                  <strong>Transport Conformance</strong>
                  The server communicates via the MCP stdio transport — no network socket is
                  exposed. All dashboard traffic passes through the local bridge (default port
                  4321).
                </>
              }
            />
            <SubsystemRow
              title="Storage Engine"
              description="Append-only JSONL source of truth with a rebuildable SQLite FTS5 full-text search index."
              tags={[
                { label: 'SQLite WAL', variant: 'gray' },
                { label: 'Read-only handle', variant: 'gray' },
              ]}
              info={
                <>
                  <strong>Append-Only JSONL + SQLite</strong>
                  Every record is written to a JSONL file first (the canonical source of truth),
                  then indexed into SQLite for fast full-text search. The SQLite index can be
                  rebuilt from the JSONL at any time without data loss.
                </>
              }
            />
            <SubsystemRow
              title="Security & Redaction"
              description="Regex + Shannon entropy scanning redacts secrets before storage. Quarantine gate blocks injected memories."
              tags={[
                { label: 'Redaction active', variant: 'emerald' },
                { label: 'Quarantine active', variant: hasQuarantine ? 'rose' : 'emerald' },
              ]}
              info={
                <>
                  <strong>Defense Layers</strong>
                  <strong>1. Regex redaction</strong>Strips API keys, tokens, and passwords before
                  storage. <br />
                  <strong>2. Entropy scan</strong>High-entropy strings (e.g., base64 secrets) are
                  flagged. <br />
                  <strong>3. Quarantine gate</strong>Memories with prompt-injection patterns are
                  isolated and excluded from retrieval until reviewed. <br />
                </>
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
