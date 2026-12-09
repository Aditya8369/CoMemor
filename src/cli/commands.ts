// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Interactive CLI Command Processor & REPL for CoMemor.
 *
 * Activated ONLY in interactive terminal sessions (`stdin.isTTY && stderr.isTTY`).
 * Non-TTY MCP host sessions bypass this module completely so raw JSON-RPC on
 * `stdin`/`stdout` is untouched. All CLI output goes strictly to `stderr`.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import type { MemoryService } from '../core/memoryService.js';
import type { MemoryRecord, VerificationSummary } from '../types.js';
import { probeDashboardHealth } from './dashboardLauncher.js';
import {
  createPalette,
  detectTerminalCapabilities,
  formatRule,
  getFrameWidth,
  renderStartupBanner,
  type Palette,
  type StartupDisplayInfo,
  type TerminalCapabilities,
} from './ui.js';

export const SLASH_COMMANDS = [
  '/help',
  '/log',
  '/stats',
  '/records',
  '/status',
  '/dashboard',
  '/clear',
  '/version',
  '/quit',
  '/exit',
] as const;

export interface CliCommandContext {
  displayInfo: StartupDisplayInfo;
  service: MemoryService;
  startedAtMs: number;
  caps?: TerminalCapabilities;
  probeHealth?: (url: string, memoryDir: string) => Promise<boolean>;
}

export interface CliCommandResult {
  output: string;
  shouldExit?: boolean;
  clearScreen?: boolean;
}

interface ParsedLogEntry {
  level?: number | string;
  time?: string | number;
  event?: string;
  msg?: string;
  id?: string;
  recordId?: string;
  matchCount?: number;
  outcome?: string;
  reason?: string;
}

function levelLabel(
  level: number | string | undefined,
  caps: TerminalCapabilities,
  p: Palette,
): string {
  if (typeof level === 'string') {
    const norm = level.trim().toLowerCase();
    if (norm === 'fatal') return p.red('FATAL');
    if (norm === 'error') return p.red('ERROR');
    if (norm === 'warn' || norm === 'warning') return p.yellow('WARN ');
    if (norm === 'debug' || norm === 'trace') return p.dim('DEBUG');
    return caps.supportsColor ? p.green('INFO ') : 'INFO ';
  }
  if (level !== undefined && level >= 60) return p.red('FATAL');
  if (level !== undefined && level >= 50) return p.red('ERROR');
  if (level !== undefined && level >= 40) return p.yellow('WARN ');
  if (level !== undefined && level <= 20) return p.dim('DEBUG');
  return caps.supportsColor ? p.green('INFO ') : 'INFO ';
}

function formatLogTime(rawTime: string | number | undefined): string {
  if (rawTime === undefined) return '--:--:--';
  const date = typeof rawTime === 'number' ? new Date(rawTime) : new Date(rawTime);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toISOString().slice(11, 19);
}

/** Strips C0/DEL control characters before collapsing whitespace to keep stderr safe from untrusted ANSI injections. */
function stripControlChars(text: string): string {
  let cleaned = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if ((code >= 0x20 && code !== 0x7f) || code === 0x09 || code === 0x0a || code === 0x0d) {
      cleaned += ch;
    } else {
      cleaned += ' ';
    }
  }
  return cleaned;
}

function truncateText(text: string, maxLen: number): string {
  const singleLine = stripControlChars(text).replace(/\s+/g, ' ').trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, Math.max(1, maxLen - 3))}...`;
}

/**
 * Parses an integer limit from plain (`2`) or bracketed (`[2]`, `[ 2 ]`) CLI arguments.
 */
function parsePositiveLimit(
  arg: string | undefined,
  defaultVal: number,
  maxVal: number,
): number | null {
  const cleaned = arg?.trim();
  if (!cleaned) return defaultVal;
  const match = /^(?:\[\s*(\d+)\s*\]|(\d+))$/.exec(cleaned);
  const digits = match?.[1] ?? match?.[2];
  if (!digits) return null;
  const n = parseInt(digits, 10);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(n, maxVal);
}

function renderSectionHeader(title: string, caps: TerminalCapabilities, p: Palette): string[] {
  return ['', `  ${p.bold(title)}`, formatRule(caps, p)];
}

function renderHelpOutput(caps: TerminalCapabilities, p: Palette): string {
  const rows: [string, string][] = [
    ['/help', 'Show this interactive command reference'],
    ['/log [n]', 'Show recent memory server log summary (default 15, max 100)'],
    ['/stats', 'Show stored record, verification, quarantine & approval counts'],
    ['/records [n]', 'List most recent stored failure-fix records (default 10, max 50)'],
    ['/status', 'Show live MCP server, workspace, and dashboard health'],
    ['/dashboard', 'Display active Memory Console dashboard URL & connection status'],
    ['/clear', 'Clear terminal screen and redraw the CoMemor banner'],
    ['/version', 'Show CoMemor version and Node.js runtime info'],
    ['/quit', 'Stop CoMemor and clean up any owned dashboard process'],
  ];

  const lines = [
    ...renderSectionHeader('CoMemor CLI Commands', caps, p),
    ...rows.map(([cmd, desc]) => `  ${p.bold(cmd.padEnd(15))}${p.silver(desc)}`),
    formatRule(caps, p),
    '',
  ];
  return lines.join('\n');
}

function formatLogSummaryOutput(
  memoryDir: string,
  arg: string | undefined,
  caps: TerminalCapabilities,
  p: Palette,
): string {
  const limit = parsePositiveLimit(arg, 15, 100);
  if (limit === null) {
    return `\n  ${p.yellow('Invalid log count.')} Usage: ${p.bold('/log <1..100>')} ${p.dim('(e.g. /log 15)')}\n\n`;
  }

  const logPath = path.join(memoryDir, 'logs.jsonl');
  if (!fs.existsSync(logPath)) {
    return `\n  ${p.dim(`No log file found yet at ${logPath}`)}\n\n`;
  }

  let content: string;
  try {
    content = fs.readFileSync(logPath, 'utf8');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return `\n  ${p.yellow(`Unable to read log file: ${truncateText(msg, 64)}`)}\n\n`;
  }

  const rawLines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);

  if (rawLines.length === 0) {
    return `\n  ${p.dim('No log events recorded yet.')}\n\n`;
  }

  const recentRaw = rawLines.slice(-limit);
  const frameWidth = getFrameWidth(caps);
  const header = renderSectionHeader(
    `Recent Logs (showing ${String(recentRaw.length)} of ${String(rawLines.length)})`,
    caps,
    p,
  );

  const formattedRows: string[] = [];
  for (const rawLine of recentRaw) {
    try {
      const entry = JSON.parse(rawLine) as ParsedLogEntry;
      const timeStr = formatLogTime(entry.time);
      const lvl = levelLabel(entry.level, caps, p);
      const eventStr =
        typeof entry.event === 'string' && entry.event.trim().length > 0 ? entry.event : 'log';
      const evtName = truncateText(eventStr, 24).padEnd(25);
      const msgMax = Math.max(20, frameWidth - 40);
      const details: string[] = [];
      const msgText =
        typeof entry.msg === 'string' && entry.msg.trim().length > 0 ? entry.msg : undefined;
      if (msgText) details.push(msgText);
      const recRef =
        typeof entry.recordId === 'string'
          ? entry.recordId
          : typeof entry.id === 'string'
            ? entry.id
            : undefined;
      if (recRef && !msgText?.includes(recRef)) details.push(`[${recRef}]`);
      if (typeof entry.matchCount === 'number' && !msgText?.includes('match')) {
        details.push(`matches=${String(entry.matchCount)}`);
      }
      if (!msgText && typeof entry.reason === 'string') details.push(entry.reason);
      if (details.length === 0 && typeof entry.outcome === 'string') details.push(entry.outcome);
      const summary = truncateText(details.join(' '), msgMax + 24);
      formattedRows.push(`  ${p.dim(timeStr)}  ${lvl}  ${p.white(evtName)}${p.silver(summary)}`);
    } catch {
      formattedRows.push(
        `  ${p.dim('--:--:--')}  ${p.yellow('RAW  ')}  ${truncateText(rawLine, 48)}`,
      );
    }
  }

  return [...header, ...formattedRows, formatRule(caps, p), ''].join('\n');
}

function renderStatsOutput(
  service: MemoryService,
  workspace: string,
  caps: TerminalCapabilities,
  p: Palette,
): string {
  const stats = service.getStats();
  const rows: [string, string][] = [
    ['Workspace', p.white(workspace)],
    ['Stored Records', p.bold(String(stats.totalRecords))],
    ['Exact Fingerprints', p.white(String(stats.exactFingerprints))],
    ['Verified Passed', p.green(String(stats.successfulVerificationsCount))],
    [
      'Verified Failed',
      stats.failedVerificationsCount > 0
        ? p.red(String(stats.failedVerificationsCount))
        : p.silver('0'),
    ],
    ['Unverified', p.silver(String(stats.unverifiedRecordsCount))],
    [
      'Quarantined',
      stats.quarantinedCount > 0 ? p.yellow(String(stats.quarantinedCount)) : p.silver('0'),
    ],
    [
      'Pending Approvals',
      stats.pendingApprovalsCount > 0
        ? p.yellow(String(stats.pendingApprovalsCount))
        : p.silver('0'),
    ],
    [
      'Schema / Normalizer',
      p.dim(`v${String(stats.schemaVersion)} / v${String(stats.normalizerVersion)}`),
    ],
  ];

  return [
    ...renderSectionHeader('Memory Store Statistics', caps, p),
    ...rows.map(([k, v]) => `  ${p.dim(k.padEnd(21))}${v}`),
    formatRule(caps, p),
    '',
  ].join('\n');
}

function formatRecordStatus(
  rec: MemoryRecord,
  summary: VerificationSummary | undefined,
  p: Palette,
): string {
  if (Boolean(rec.poisoningFlag)) return p.yellow('quarantined');
  const status = summary?.latestOutcome ?? rec.verification.status;
  if (status === 'passed') return p.green('passed     ');
  if (status === 'failed') return p.red('failed     ');
  return p.silver('unknown    ');
}

function renderRecordsOutput(
  service: MemoryService,
  arg: string | undefined,
  caps: TerminalCapabilities,
  p: Palette,
): string {
  const limit = parsePositiveLimit(arg, 10, 50);
  if (limit === null) {
    return `\n  ${p.yellow('Invalid limit.')} Usage: ${p.bold('/records <1..50>')} ${p.dim('(e.g. /records 10)')}\n\n`;
  }

  const ids = service.listRecentIds(limit);
  if (ids.length === 0) {
    return `\n  ${p.dim('No failure-fix records stored in this workspace yet.')}\n\n`;
  }

  const records: MemoryRecord[] = [];
  for (const id of ids) {
    const rec = service.getRecordById(id);
    if (rec) records.push(rec);
  }
  if (records.length === 0) {
    return `\n  ${p.dim('No failure-fix records stored in this workspace yet.')}\n\n`;
  }

  const summaries = service.getVerificationSummaries(records);
  const idColWidth = Math.max(18, ...records.map((r) => r.id.length + 2));
  const rows: string[] = [];
  for (const rec of records) {
    const status = formatRecordStatus(rec, summaries.get(rec.id), p);
    const risk = rec.fix.risk.padEnd(8);
    const cmd = truncateText(rec.command, 36);
    rows.push(`  ${p.white(rec.id.padEnd(idColWidth))}${status}  ${p.dim(risk)}${p.silver(cmd)}`);
  }

  return [
    ...renderSectionHeader(`Recent Records (${String(rows.length)})`, caps, p),
    `  ${p.dim('ID'.padEnd(idColWidth))}${p.dim('STATUS'.padEnd(13))}${p.dim('RISK'.padEnd(8))}${p.dim('COMMAND')}`,
    ...rows,
    formatRule(caps, p),
    '',
  ].join('\n');
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${String(hrs)}h ${String(mins)}m ${String(secs)}s`;
  if (mins > 0) return `${String(mins)}m ${String(secs)}s`;
  return `${String(secs)}s`;
}

async function isDashboardHealthy(
  ctx: CliCommandContext,
  url: string,
  memoryDir: string,
): Promise<boolean> {
  if (ctx.probeHealth) {
    return ctx.probeHealth(url, memoryDir);
  }
  return (await probeDashboardHealth(url, memoryDir, 600)) !== null;
}

async function renderStatusOutput(
  ctx: CliCommandContext,
  caps: TerminalCapabilities,
  p: Palette,
): Promise<string> {
  const { displayInfo } = ctx;
  const stats = ctx.service.getStats();
  const dot = caps.supportsUnicode ? '●' : '*';
  const offDot = caps.supportsUnicode ? '○' : 'o';

  let dashLine: string;
  if (displayInfo.dashboard.status === 'running') {
    const healthy = await isDashboardHealthy(ctx, displayInfo.dashboard.url, displayInfo.memoryDir);
    const stateTag = healthy ? p.green(`${dot} Healthy`) : p.yellow(`${dot} Unreachable`);
    dashLine = `${p.white(displayInfo.dashboard.url)} (${stateTag})`;
  } else if (displayInfo.dashboard.status === 'disabled') {
    dashLine = p.dim(`${offDot} Disabled (${displayInfo.dashboard.reason ?? '--no-dashboard'})`);
  } else {
    dashLine = p.yellow(`! Unavailable (${displayInfo.dashboard.reason})`);
  }

  const rows: [string, string][] = [
    ['CoMemor Version', p.white(`v${displayInfo.version}`)],
    ['MCP Transport', `${p.green(dot)} Running (stdio JSON-RPC)`],
    [
      'Process / Uptime',
      `${p.white(`pid ${String(process.pid)}`)} · ${formatDuration(Date.now() - ctx.startedAtMs)}`,
    ],
    ['Workspace', p.white(displayInfo.workspace)],
    ['Memory Directory', p.dim(displayInfo.memoryDir)],
    [
      'Records / Quar.',
      `${p.white(String(stats.totalRecords))} stored · ${p.white(String(stats.quarantinedCount))} quarantined`,
    ],
    ['Dashboard', dashLine],
  ];

  return [
    ...renderSectionHeader('CoMemor Live Status', caps, p),
    ...rows.map(([k, v]) => `  ${p.dim(k.padEnd(19))}${v}`),
    formatRule(caps, p),
    '',
  ].join('\n');
}

async function renderDashboardOutput(
  ctx: CliCommandContext,
  caps: TerminalCapabilities,
  p: Palette,
): Promise<string> {
  const { dashboard, memoryDir } = ctx.displayInfo;
  if (dashboard.status !== 'running') {
    const msg =
      dashboard.status === 'disabled'
        ? `Dashboard is disabled (${dashboard.reason ?? '--no-dashboard'}). Start without --no-dashboard or run npx comemor-dashboard.`
        : `Dashboard is unavailable (${dashboard.reason}). Try running npx comemor-dashboard separately.`;
    return `\n  ${p.yellow(msg)}\n\n`;
  }

  const healthy = await isDashboardHealthy(ctx, dashboard.url, memoryDir);
  const sharedLabel = dashboard.reused ? 'reused shared instance' : 'managed by this session';
  const healthLabel = healthy ? p.green('reachable') : p.yellow('not responding');

  return [
    ...renderSectionHeader('Memory Console Dashboard', caps, p),
    `  ${p.dim('URL'.padEnd(15))}${p.bold(dashboard.url)}`,
    `  ${p.dim('Health'.padEnd(15))}${healthLabel} (${sharedLabel})`,
    `  ${p.dim('Open Browser'.padEnd(15))}${p.silver(`Open ${dashboard.url} in your browser`)}`,
    formatRule(caps, p),
    '',
  ].join('\n');
}

/**
 * Executes a single interactive CLI command and returns formatted output for `stderr`.
 */
export async function executeCliCommand(
  rawInput: string,
  ctx: CliCommandContext,
): Promise<CliCommandResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { output: '' };
  }

  const caps = ctx.caps ?? detectTerminalCapabilities(process.stderr, process.env);
  const p = createPalette(caps.supportsColor);
  const compactBracketMatch = /^(\/?(?:log|logs|records|list))(\[.+\])$/i.exec(trimmed);
  let cmdRaw: string;
  let arg: string | undefined;
  if (compactBracketMatch) {
    cmdRaw = (compactBracketMatch[1] ?? '').toLowerCase();
    arg = compactBracketMatch[2];
  } else {
    const parts = trimmed.split(/\s+/);
    cmdRaw = (parts[0] ?? '').toLowerCase();
    arg = parts.length > 1 ? parts.slice(1).join(' ') : undefined;
  }
  const cmd = cmdRaw.startsWith('/') ? cmdRaw : `/${cmdRaw}`;

  switch (cmd) {
    case '/help':
    case '/?':
      return { output: renderHelpOutput(caps, p) };

    case '/log':
    case '/logs':
      return { output: formatLogSummaryOutput(ctx.displayInfo.memoryDir, arg, caps, p) };

    case '/stats':
      return { output: renderStatsOutput(ctx.service, ctx.displayInfo.workspace, caps, p) };

    case '/records':
    case '/list':
      return { output: renderRecordsOutput(ctx.service, arg, caps, p) };

    case '/status':
      return { output: await renderStatusOutput(ctx, caps, p) };

    case '/dashboard':
      return { output: await renderDashboardOutput(ctx, caps, p) };

    case '/clear':
    case '/cls': {
      const clearPrefix = caps.supportsColor ? '\x1b[2J\x1b[H' : '\n'.repeat(2);
      return {
        output: clearPrefix + renderStartupBanner(ctx.displayInfo, caps),
        clearScreen: true,
      };
    }

    case '/version':
    case '/v':
      return {
        output: `\n  ${p.bold('CoMemor')} ${p.silver(`v${ctx.displayInfo.version}`)} ${p.dim(`(Node ${process.version}, ${process.platform}/${process.arch})`)}\n\n`,
      };

    case '/quit':
    case '/exit':
    case '/q':
      return {
        output: `\n  ${p.dim('Shutting down CoMemor...')}\n\n`,
        shouldExit: true,
      };

    default:
      return {
        output: `\n  ${p.yellow(`Unknown command "${trimmed}".`)} Type ${p.bold('/help')} to list available commands.\n\n`,
      };
  }
}

export interface InteractiveReplHandle {
  close: () => void;
}

/**
 * Starts an interactive `stderr`-bound REPL for human terminal sessions.
 * Uses tab autocompletion for slash commands and forwards any accidental raw
 * JSON-RPC lines if `onRawJsonLine` is provided.
 */
export function startInteractiveRepl(
  ctx: CliCommandContext,
  options: {
    onExitRequest: () => void;
    onRawJsonLine?: (line: string) => void;
  },
): InteractiveReplHandle {
  const caps = ctx.caps ?? detectTerminalCapabilities(process.stderr, process.env);
  const p = createPalette(caps.supportsColor);
  const promptText = `  ${p.silver('comemor>')} `;

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stderr,
    prompt: promptText,
    terminal: true,
    completer: (line: string): [string[], string] => {
      const hits = SLASH_COMMANDS.filter((c) => c.startsWith(line.trim().toLowerCase()));
      return [hits.length > 0 ? hits : [...SLASH_COMMANDS], line];
    },
  });

  let closed = false;
  let queue: Promise<void> = Promise.resolve();

  const processLine = async (line: string): Promise<void> => {
    const trimmed = line.trim();
    if (!trimmed) {
      if (!closed) rl.prompt();
      return;
    }

    if (trimmed.startsWith('{') && options.onRawJsonLine) {
      options.onRawJsonLine(line);
      if (!closed) rl.prompt();
      return;
    }

    const res = await executeCliCommand(trimmed, ctx);
    if (res.output) {
      process.stderr.write(res.output);
    }
    if (res.shouldExit) {
      closed = true;
      rl.close();
      options.onExitRequest();
      return;
    }
    if (!closed) {
      rl.prompt();
    }
  };

  rl.on('line', (line: string) => {
    queue = queue
      .then(() => processLine(line))
      .catch(() => {
        if (!closed) rl.prompt();
      });
  });

  rl.once('SIGINT', () => {
    if (!closed) {
      closed = true;
      process.stderr.write(`\n  ${p.dim('Shutting down CoMemor...')}\n\n`);
      rl.close();
      options.onExitRequest();
    }
  });

  rl.once('close', () => {
    if (!closed) {
      closed = true;
      options.onExitRequest();
    }
  });

  rl.prompt();

  return {
    close: () => {
      if (!closed) {
        closed = true;
        rl.close();
      }
    },
  };
}
