// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

/** Small, dependency-free formatting helpers shared by every screen. */

export const NOT_AVAILABLE = 'Not available';
export const NOT_CAPTURED = 'Not captured';

export function formatClock(d: Date): string {
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return NOT_CAPTURED;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? NOT_CAPTURED : d.toLocaleString();
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return NOT_CAPTURED;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? NOT_CAPTURED : d.toLocaleDateString();
}

/** "3m ago", "2h ago", "5d ago". Falls back to a date for anything older than 30 days. */
export function formatRelative(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return NOT_CAPTURED;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return NOT_CAPTURED;
  const sec = Math.max(0, Math.round((now - t) / 1000));
  if (sec < 45) return 'just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${String(min)}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${String(hr)}h ago`;
  const day = Math.round(hr / 24);
  if (day <= 30) return `${String(day)}d ago`;
  return new Date(t).toLocaleDateString();
}

/** 0..1 -> "87.4%". null/undefined/NaN -> "—" (never "0%"). */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString();
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  return ms >= 100 ? `${ms.toFixed(0)} ms` : `${ms.toFixed(2)} ms`;
}

/** sha256:abcdef…  -> "abcdef0123456789…" (prefix stripped, truncated). */
export function shortHash(hash: string | null | undefined, length = 12): string {
  if (!hash) return '—';
  const bare = hash.replace(/^sha256:/, '');
  return bare.length > length ? `${bare.slice(0, length)}…` : bare;
}

/**
 * The bridge reports the .agent-memory directory. The workspace is its parent folder.
 * Works for POSIX and Windows separators. Returns null when the path is unusable.
 */
export function workspaceNameFromMemoryDir(memoryDir: string | null | undefined): string | null {
  if (!memoryDir) return null;
  const parts = memoryDir.split(/[\\/]+/).filter(Boolean);
  if (parts.length === 0) return null;
  const last = parts[parts.length - 1] ?? '';
  if (last === '.agent-memory' && parts.length >= 2) return parts[parts.length - 2] ?? null;
  return last;
}

export type VerificationTone = 'success' | 'warning' | 'neutral';

/**
 * Maps the bridge's verification status vocabulary to an honest label.
 * "Unverified" is NOT a failure: it means no verification outcome has been reported yet.
 */
export function describeVerification(status: string | null | undefined): {
  label: string;
  tone: VerificationTone;
} {
  switch (status) {
    case 'verified_success':
    case 'passed':
      return { label: 'Verified', tone: 'success' };
    case 'failed':
      return { label: 'Verification failed', tone: 'warning' };
    default:
      return { label: 'Unverified', tone: 'neutral' };
  }
}

export interface GitBranchDisplay {
  label: string;
  rawBranch: string | null;
  isDetached: boolean;
  isMissing: boolean;
}

/**
 * Formats Git branch provenance for display, gracefully handling missing
 * branch metadata (non-git directories) and detached HEAD states.
 */
export function formatGitBranch(
  provenance?: { branch?: string | null; gitBranch?: string | null } | null,
): GitBranchDisplay {
  const primary = provenance?.branch?.trim();
  const fallback = provenance?.gitBranch?.trim();
  const raw = primary || fallback || '';
  if (!raw) {
    return {
      label: 'No branch',
      rawBranch: null,
      isDetached: false,
      isMissing: true,
    };
  }
  if (raw === 'HEAD') {
    return {
      label: 'HEAD (detached)',
      rawBranch: raw,
      isDetached: true,
      isMissing: false,
    };
  }
  return {
    label: raw,
    rawBranch: raw,
    isDetached: false,
    isMissing: false,
  };
}

export interface WilsonConfidenceDisplay {
  percent: string;
  context: string;
  hasData: boolean;
  isSparse: boolean;
}

/**
 * Formats Wilson 95% lower-bound confidence along with sample-size context so
 * zero-outcome and sparse-sample records are not misread.
 */
export function formatWilsonConfidence(
  wilsonLowerBound: number | null | undefined,
  attemptCount?: number,
  successCount?: number,
): WilsonConfidenceDisplay {
  if (
    wilsonLowerBound === null ||
    wilsonLowerBound === undefined ||
    Number.isNaN(wilsonLowerBound)
  ) {
    return {
      percent: '—',
      context: 'No outcomes yet',
      hasData: false,
      isSparse: false,
    };
  }
  const percent = formatPercent(wilsonLowerBound, 1);
  if (typeof attemptCount === 'number' && attemptCount > 0) {
    const successes = typeof successCount === 'number' ? successCount : 0;
    const isSparse = attemptCount < 5;
    return {
      percent,
      context: isSparse
        ? `${String(successes)}/${String(attemptCount)} (sparse)`
        : `${String(successes)}/${String(attemptCount)} passed`,
      hasData: true,
      isSparse,
    };
  }
  return {
    percent,
    context: 'Reported',
    hasData: true,
    isSparse: false,
  };
}
