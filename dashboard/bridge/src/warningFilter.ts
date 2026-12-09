// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Targeted SQLite ExperimentalWarning filter for the standalone dashboard bridge.
 * Preserves all non-SQLite Node.js warnings and shows SQLite notice in verbose mode.
 */

const INSTALL_SYMBOL = Symbol.for('comemor.dashboardSqliteWarningFilterInstalled');

interface WarningLike {
  name?: string;
  message?: string;
  detail?: string;
}

function shouldSuppressSqliteWarning(warning: WarningLike): boolean {
  if (
    process.env.COMEMOR_VERBOSE === '1' ||
    process.env.COMEMOR_SHOW_SQLITE_WARNING === '1' ||
    process.argv.includes('--verbose')
  ) {
    return false;
  }
  return (
    warning.name === 'ExperimentalWarning' &&
    typeof warning.message === 'string' &&
    warning.message.startsWith('SQLite is an experimental feature')
  );
}

export function installBridgeWarningFilter(): void {
  const g = globalThis as Record<symbol, boolean | undefined>;
  if (g[INSTALL_SYMBOL]) return;
  g[INSTALL_SYMBOL] = true;

  const existingListeners = process.listeners('warning').slice();
  process.removeAllListeners('warning');

  process.on('warning', (warning: Error & { detail?: string }) => {
    if (shouldSuppressSqliteWarning(warning)) return;
    if (existingListeners.length > 0) {
      for (const listener of existingListeners) {
        listener.call(process, warning);
      }
      return;
    }
    const name = warning.name ?? 'Warning';
    const message = warning.message ?? '';
    const detail = warning.detail ? `\n${warning.detail}` : '';
    process.stderr.write(`(node:${String(process.pid)}) ${name}: ${message}${detail}\n`);
  });
}

installBridgeWarningFilter();
