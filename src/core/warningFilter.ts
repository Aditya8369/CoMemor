// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Targeted Node.js warning filter for CoMemor.
 *
 * CoMemor intentionally uses Node.js built-in `node:sqlite` (`DatabaseSync`,
 * available since Node 22.5.0) per ADR-003 to provide zero-native-compilation
 * local FTS5 indexing across Windows, macOS, and Linux.
 *
 * Until Node removes the experimental flag on `node:sqlite`, importing it emits
 * `ExperimentalWarning: SQLite is an experimental feature and might change at any time`.
 *
 * This module suppresses ONLY that specific SQLite experimental notice in normal
 * runs while preserving all other Node.js warnings (deprecations, custom warnings,
 * other experimental notices) and showing it again when `--verbose` is active.
 */

const INSTALL_SYMBOL = Symbol.for('comemor.sqliteWarningFilterInstalled');

export interface WarningLike {
  name?: string;
  message?: string;
  detail?: string;
  stack?: string;
}

export function shouldSuppressSqliteWarning(
  warning: WarningLike,
  env: NodeJS.ProcessEnv = process.env,
  argv: string[] = process.argv,
): boolean {
  if (env.COMEMOR_VERBOSE === '1' || env.COMEMOR_SHOW_SQLITE_WARNING === '1') {
    return false;
  }
  if (argv.includes('--verbose')) {
    return false;
  }
  return (
    warning.name === 'ExperimentalWarning' &&
    typeof warning.message === 'string' &&
    warning.message.startsWith('SQLite is an experimental feature')
  );
}

export function formatNodeWarning(warning: WarningLike): string {
  const name = warning.name ?? 'Warning';
  const message = warning.message ?? '';
  const detail = warning.detail ? `\n${warning.detail}` : '';
  return `(node:${String(process.pid)}) ${name}: ${message}${detail}\n`;
}

export function installSqliteWarningFilter(): void {
  const g = globalThis as Record<symbol, boolean | undefined>;
  if (g[INSTALL_SYMBOL]) return;
  g[INSTALL_SYMBOL] = true;

  const existingListeners = process.listeners('warning').slice();
  process.removeAllListeners('warning');

  process.on('warning', (warning: Error & { detail?: string }) => {
    if (shouldSuppressSqliteWarning(warning)) {
      return;
    }
    if (existingListeners.length > 0) {
      for (const listener of existingListeners) {
        listener.call(process, warning);
      }
      return;
    }
    process.stderr.write(formatNodeWarning(warning));
  });
}

// Install immediately when imported first in the entrypoint module graph.
installSqliteWarningFilter();
