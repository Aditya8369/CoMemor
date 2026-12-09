// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Database, Search } from 'lucide-react';
import type { FullMemoryRecord, MemoryRecordSummary } from '../types.js';
import { RecordDetailDrawer } from './RecordDetailDrawer.js';
import { useRecordInspector } from '../hooks/useRecordInspector.js';
import { PageHeader } from './shared/PageHeader.js';
import { Section } from './shared/Section.js';
import { Badge } from './shared/Badge.js';
import { EmptyState } from './shared/EmptyState.js';
import { ErrorState } from './shared/ErrorState.js';
import { CopyButton } from './shared/CopyButton.js';
import { Skeleton } from './shared/Skeleton.js';
import { InfoTooltip } from './shared/InfoTooltip.js';
import {
  describeVerification,
  formatGitBranch,
  formatRelative,
  formatWilsonConfidence,
  shortHash,
} from '../lib/format.js';

interface Props {
  records: MemoryRecordSummary[];
  /** Total records in the store (GET /api/stats). The list itself is capped at 100. */
  totalCount?: number;
  isLoading?: boolean;
  onFetchDetail: (id: string) => Promise<FullMemoryRecord | null>;
}

type StatusFilter = 'all' | 'verified' | 'unverified' | 'failed' | 'quarantined';
type SortKey = 'createdAt' | 'confidence';

const RECORD_LIMIT = 100; // App requests /api/records?limit=100
const isVerified = (s: string) => s === 'verified_success' || s === 'passed';

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'verified', label: 'Reported verified' },
  { id: 'unverified', label: 'Unverified' },
  { id: 'failed', label: 'Failed' },
  { id: 'quarantined', label: 'Quarantined' },
];

function matchesStatus(r: MemoryRecordSummary, f: StatusFilter): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'verified':
      return isVerified(r.verificationStatus);
    case 'failed':
      return r.verificationStatus === 'failed';
    case 'unverified':
      return !isVerified(r.verificationStatus) && r.verificationStatus !== 'failed';
    case 'quarantined':
      return r.isQuarantined;
  }
}

export function RecordBrowserScreen({
  records,
  totalCount,
  isLoading,
  onFetchDetail,
}: Props): ReactNode {
  const [searchTerm, setSearchTerm] = useState('');
  const [familyFilter, setFamilyFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDesc, setSortDesc] = useState(true);
  const inspector = useRecordInspector(onFetchDetail);

  // Press "/" anywhere (outside an input) to jump to the search box.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable)
        return;
      e.preventDefault();
      document.getElementById('record-search-input')?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const families = useMemo(
    () => Array.from(new Set(records.map((r) => r.commandFamily))).sort(),
    [records],
  );

  const branches = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      const b = formatGitBranch(r.provenance);
      if (b.rawBranch) set.add(b.rawBranch);
    }
    return Array.from(set).sort();
  }, [records]);

  const rows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = records.filter((r) => {
      if (familyFilter !== 'all' && r.commandFamily !== familyFilter) return false;
      if (branchFilter !== 'all') {
        const b = formatGitBranch(r.provenance);
        if (branchFilter === '__none__' && !b.isMissing) return false;
        if (branchFilter !== '__none__' && b.rawBranch !== branchFilter) return false;
      }
      if (!matchesStatus(r, statusFilter)) return false;
      if (!q) return true;
      const branchLabel = formatGitBranch(r.provenance).label.toLowerCase();
      return (
        r.command.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.fingerprint.toLowerCase().includes(q) ||
        r.fixExplanation.toLowerCase().includes(q) ||
        branchLabel.includes(q)
      );
    });
    const dir = sortDesc ? -1 : 1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'confidence') {
        // Null confidence sorts last in both directions: it means "no data", not zero.
        if (a.wilsonLowerBound === null && b.wilsonLowerBound === null) return 0;
        if (a.wilsonLowerBound === null) return 1;
        if (b.wilsonLowerBound === null) return -1;
        return (a.wilsonLowerBound - b.wilsonLowerBound) * dir;
      }
      return (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * dir;
    });
  }, [records, familyFilter, branchFilter, statusFilter, searchTerm, sortKey, sortDesc]);

  const hasFilters =
    searchTerm !== '' || familyFilter !== 'all' || branchFilter !== 'all' || statusFilter !== 'all';
  const resetFilters = () => {
    setSearchTerm('');
    setFamilyFilter('all');
    setBranchFilter('all');
    setStatusFilter('all');
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDesc((d) => !d);
    else {
      setSortKey(key);
      setSortDesc(true);
    }
  };
  const sortIcon = (key: SortKey): ReactNode =>
    sortKey === key ? sortDesc ? <ArrowDown size={12} /> : <ArrowUp size={12} /> : null;
  const ariaSort = (key: SortKey): 'ascending' | 'descending' | 'none' =>
    sortKey === key ? (sortDesc ? 'descending' : 'ascending') : 'none';

  const truncated = typeof totalCount === 'number' && totalCount > records.length;

  return (
    <>
      <PageHeader
        title="Memory records"
        description="Failure → fix memories captured by agents. Select a row to inspect the full record, its redacted output and provenance."
      />

      {inspector.error && (
        <ErrorState
          title="Record could not be opened"
          description={inspector.error}
          onRetry={inspector.clearError}
        />
      )}

      <Section flush>
        <div className="toolbar">
          <div className="search">
            <Search size={14} aria-hidden="true" />
            <input
              id="record-search-input"
              className="input"
              type="search"
              placeholder="Search command, ID, fingerprint, fix  ( / )"
              aria-label="Search records"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <select
            className="select"
            aria-label="Filter by command family"
            value={familyFilter}
            onChange={(e) => setFamilyFilter(e.target.value)}
          >
            <option value="all">All command families</option>
            {families.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          {branches.length > 0 && (
            <select
              className="select"
              aria-label="Filter by git branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
            >
              <option value="all">All branches</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b === 'HEAD' ? 'HEAD (detached)' : b}
                </option>
              ))}
              <option value="__none__">No branch (non-git)</option>
            </select>
          )}
          <div className="segmented" role="group" aria-label="Filter by status">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={statusFilter === s.id}
                onClick={() => setStatusFilter(s.id)}
              >
                {s.label}
                <span className="count">
                  {records.filter((r) => matchesStatus(r, s.id)).length}
                </span>
              </button>
            ))}
          </div>
          {hasFilters && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
              Reset
            </button>
          )}
        </div>

        {isLoading && records.length === 0 ? (
          <div style={{ padding: 16 }} aria-busy="true" aria-label="Loading records">
            <Skeleton height={36} />
            <div style={{ height: 8 }} />
            <Skeleton height={36} />
            <div style={{ height: 8 }} />
            <Skeleton height={36} />
          </div>
        ) : records.length === 0 ? (
          <EmptyState
            icon={<Database size={20} strokeWidth={1.5} />}
            title="No memory records yet"
            description="Records are created when an agent calls record_failure_success through the CoMemor MCP server after fixing a failing command."
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Search size={20} strokeWidth={1.5} />}
            title="No records match"
            description="Nothing in the loaded records matches the current search and filters."
            action={
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
                Reset filters
              </button>
            }
          />
        ) : (
          <div className="table-wrap is-tall">
            <table className="table" style={{ minWidth: 960 }}>
              <thead>
                <tr>
                  <th>Command</th>
                  <th>Status</th>
                  <th aria-sort={ariaSort('confidence')}>
                    <button
                      type="button"
                      className="th-sort"
                      onClick={() => toggleSort('confidence')}
                    >
                      Fix confidence {sortIcon('confidence')}
                    </button>{' '}
                    <InfoTooltip content="Wilson 95% lower bound of the fix success rate from reported verification attempts. “—” means no attempts have been reported; it is not 0%." />
                  </th>
                  <th>Exit</th>
                  <th>Repository / Branch</th>
                  <th aria-sort={ariaSort('createdAt')}>
                    <button
                      type="button"
                      className="th-sort"
                      onClick={() => toggleSort('createdAt')}
                    >
                      Captured {sortIcon('createdAt')}
                    </button>
                  </th>
                  <th>Fingerprint</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const v = describeVerification(r.verificationStatus);
                  const branch = formatGitBranch(r.provenance);
                  const conf = formatWilsonConfidence(
                    r.wilsonLowerBound,
                    r.verificationAttempts,
                    r.verificationSuccesses,
                  );
                  return (
                    <tr
                      key={r.id}
                      className="is-clickable"
                      tabIndex={0}
                      aria-busy={inspector.openingId === r.id}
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
                        <div className="cell-secondary">{r.commandFamily}</div>
                      </td>
                      <td>
                        <div className="chip-row">
                          {r.isQuarantined ? (
                            <Badge tone="danger">Quarantined</Badge>
                          ) : (
                            <Badge tone={v.tone}>{v.label}</Badge>
                          )}
                        </div>
                      </td>
                      <td className="num">
                        <div>{conf.percent}</div>
                        <div className="cell-secondary">{conf.context}</div>
                      </td>
                      <td className="mono">{r.exitCode}</td>
                      <td>
                        <div
                          className="cell-clip mono"
                          style={{ maxWidth: 180 }}
                          title={r.repositoryId}
                        >
                          {r.repositoryId}
                        </div>
                        <div
                          className="cell-secondary cell-clip mono"
                          style={{ maxWidth: 180 }}
                          title={branch.label}
                        >
                          {branch.label}
                        </div>
                      </td>
                      <td title={r.createdAt}>{formatRelative(r.createdAt)}</td>
                      <td>
                        <div className="cell-fp">
                          <span className="mono muted">{shortHash(r.fingerprint, 10)}</span>
                          <CopyButton value={r.fingerprint} label="Copy fingerprint" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {records.length > 0 && (
          <div className="table-foot">
            <span>
              {rows.length} of {records.length} loaded records
              {truncated && ` · store holds ${String(totalCount)}`}
            </span>
            <span>
              {truncated
                ? `Search and filters apply to the newest ${String(RECORD_LIMIT)} records only`
                : 'Search and filters run in your browser'}
            </span>
          </div>
        )}
      </Section>

      <RecordDetailDrawer record={inspector.record} onClose={inspector.close} />
    </>
  );
}
