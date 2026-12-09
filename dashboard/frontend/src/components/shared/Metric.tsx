// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import type { ReactNode } from 'react';

interface MetricProps {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  /** Makes the whole cell a navigation target. */
  onClick?: () => void;
  ariaLabel?: string;
}

/** One cell of a MetricStrip. */
export function Metric({
  label,
  value,
  note,
  tone = 'default',
  onClick,
  ariaLabel,
}: MetricProps): ReactNode {
  const body = (
    <>
      <span className="metric-label">{label}</span>
      <span className={`metric-value metric-${tone}`}>{value}</span>
      {note && <span className="metric-note">{note}</span>}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        className="metric metric-action"
        onClick={onClick}
        aria-label={ariaLabel}
      >
        {body}
      </button>
    );
  }
  return <div className="metric">{body}</div>;
}

/** A single bordered row of metrics with hairline dividers, instead of floating cards. */
export function MetricStrip({ children }: { children: ReactNode }): ReactNode {
  return <div className="metric-strip">{children}</div>;
}
