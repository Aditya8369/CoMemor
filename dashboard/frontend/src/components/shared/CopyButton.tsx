// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
  value: string;
  label: string;
  /** Show the word "Copy" next to the icon. */
  withText?: boolean;
}

export function CopyButton({ value, label, withText = false }: CopyButtonProps): ReactNode {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const onCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard needs a secure context; the bridge is served from 127.0.0.1 so this is rare.
    }
  };

  return (
    <button
      type="button"
      className={withText ? 'btn btn-ghost btn-sm' : 'btn btn-ghost btn-icon btn-sm'}
      onClick={(e) => void onCopy(e)}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
    >
      {copied ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={1.75} />}
      {withText && <span>{copied ? 'Copied' : 'Copy'}</span>}
    </button>
  );
}
