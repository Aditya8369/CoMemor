// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import type { ReactNode } from 'react';

/**
 * Semantic tones used consistently on every screen:
 *  success  reported-verified, healthy
 *  warning  stale, failed verification, medium risk
 *  danger   quarantined, high risk
 *  info     retrieval / diagnostic information
 *  violet   provenance / Git
 *  neutral  everything else, including "unverified" (which is NOT a failure)
 *
 * The old colour-named tones are still accepted so existing call sites keep compiling.
 */
export type BadgeTone =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'violet'
  | 'neutral'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'cyan'
  | 'blue'
  | 'gray';

const ALIAS: Record<string, string> = {
  emerald: 'success',
  amber: 'warning',
  rose: 'danger',
  cyan: 'info',
  blue: 'info',
  gray: 'neutral',
};

interface BadgeProps {
  tone?: BadgeTone;
  /** Prepends a small status dot. */
  dot?: boolean;
  children: ReactNode;
  className?: string;
}

export function Badge({
  tone = 'neutral',
  dot = false,
  children,
  className = '',
}: BadgeProps): ReactNode {
  const resolved = ALIAS[tone] ?? tone;
  return (
    <span className={`badge badge-${resolved} ${className}`.trim()}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
