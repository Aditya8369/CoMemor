// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

interface ErrorStateProps {
  title: string;
  description?: ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  /** "banner" sits above content; "block" replaces it. */
  variant?: 'banner' | 'block';
}

export function ErrorState({
  title,
  description,
  onRetry,
  retrying = false,
  variant = 'banner',
}: ErrorStateProps): ReactNode {
  return (
    <div className={`error-state error-state-${variant}`} role="alert">
      <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" className="error-state-icon" />
      <div className="error-state-text">
        <strong>{title}</strong>
        {description && <span>{description}</span>}
      </div>
      {onRetry && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onRetry}
          disabled={retrying}
        >
          {retrying ? 'Retrying…' : 'Retry'}
        </button>
      )}
    </div>
  );
}
