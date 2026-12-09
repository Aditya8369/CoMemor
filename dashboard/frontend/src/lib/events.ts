// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import type { LogEvent } from '../types.js';

export type Severity = 'error' | 'warn' | 'info' | 'debug';

/** pino numeric levels: 10 trace, 20 debug, 30 info, 40 warn, 50 error, 60 fatal. */
export function severityOf(e: LogEvent): Severity {
  const level = typeof e.level === 'number' ? e.level : 30;
  if (level >= 50) return 'error';
  if (level >= 40) return 'warn';
  if (level >= 30) return 'info';
  return 'debug';
}

export const SEVERITY_LABEL: Record<Severity, string> = {
  error: 'Error',
  warn: 'Warning',
  info: 'Info',
  debug: 'Debug',
};

export const SEVERITY_TONE: Record<Severity, 'danger' | 'warning' | 'info' | 'neutral'> = {
  error: 'danger',
  warn: 'warning',
  info: 'info',
  debug: 'neutral',
};

/** "record_failure_success" -> "record failure success". The raw name stays visible in detail. */
export function eventName(e: LogEvent): string {
  return e.event ?? e.msg ?? 'log';
}

export function parseEventTime(e: LogEvent): Date | null {
  if (!e.time) return null;
  const t = typeof e.time === 'number' ? e.time : Date.parse(e.time);
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}
