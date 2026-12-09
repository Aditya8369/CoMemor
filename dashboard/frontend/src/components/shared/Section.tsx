// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import type { ReactNode } from 'react';

interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Remove body padding (used for tables and lists that run edge to edge). */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}

/** A single bordered content block with an optional header row. */
export function Section({
  title,
  description,
  actions,
  flush = false,
  className = '',
  children,
}: SectionProps): ReactNode {
  return (
    <section className={`section ${className}`.trim()}>
      {(title || actions) && (
        <div className="section-head">
          <div className="section-head-text">
            {title && <h2 className="section-title">{title}</h2>}
            {description && <p className="section-desc">{description}</p>}
          </div>
          {actions && <div className="section-actions">{actions}</div>}
        </div>
      )}
      <div className={flush ? 'section-body section-body-flush' : 'section-body'}>{children}</div>
    </section>
  );
}
