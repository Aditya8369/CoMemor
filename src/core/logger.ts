// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Structured JSON Logger for CoMemor.
 * Directs logs to stderr AND .agent-memory/logs.jsonl.
 * NEVER writes to stdout (preserves MCP stdio JSON-RPC protocol framing).
 */

import { pino, type StreamEntry, type LevelWithSilent } from 'pino';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_MAX_LOG_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface LoggerOptions {
  logFilePath?: string;
  level?: string;
  /** Optional independent log level for stderr (e.g. 'silent' for clean CLI UI, 'debug' for --verbose). */
  stderrLevel?: string;
  maxLogSizeBytes?: number;
}

/**
 * Rotates log file if it exceeds the specified maximum byte size.
 * Keeps one previous rotated file (.1).
 */
export function rotateLogFileIfNeeded(
  logFilePath: string,
  maxBytes: number = DEFAULT_MAX_LOG_SIZE_BYTES,
): boolean {
  if (!fs.existsSync(logFilePath)) return false;
  try {
    const stat = fs.statSync(logFilePath);
    if (stat.size >= maxBytes) {
      const backupPath = logFilePath + '.1';
      if (fs.existsSync(backupPath)) {
        fs.unlinkSync(backupPath);
      }
      fs.renameSync(logFilePath, backupPath);
      return true;
    }
  } catch {
    // If rotation fails (e.g. temporary file lock), continue writing to current file
  }
  return false;
}

export function createMemoryLogger(options: LoggerOptions = {}) {
  const level = (options.level ?? process.env.LOG_LEVEL ?? 'info') as LevelWithSilent;
  const stderrLevel = (options.stderrLevel ?? level) as LevelWithSilent;

  const streams: StreamEntry<LevelWithSilent>[] = [];

  // Destination 1: stderr (omitted when stderrLevel === 'silent')
  if (stderrLevel !== 'silent') {
    streams.push({ stream: process.stderr, level: stderrLevel });
  }

  // Destination 2: log file (.agent-memory/logs.jsonl)
  if (options.logFilePath) {
    const dir = path.dirname(options.logFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    } else {
      rotateLogFileIfNeeded(options.logFilePath, options.maxLogSizeBytes);
    }
    const dest = pino.destination({
      dest: options.logFilePath,
      sync: true,
      mkdir: true,
    });
    streams.push({ stream: dest, level });
  }

  return pino<string>(
    {
      level,
      timestamp: pino.stdTimeFunctions.isoTime,
      base: {
        pid: process.pid,
      },
      redact: {
        paths: [
          'password',
          'secret',
          'token',
          'apiKey',
          'authorization',
          '*.password',
          '*.token',
          '*.apiKey',
          '*.secret',
        ],
        censor: '[REDACTED_SECRET]',
      },
    },
    pino.multistream(streams),
  );
}

export type MemoryLogger = ReturnType<typeof createMemoryLogger>;
