// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Unit tests for CLI argument parsing, terminal capability detection,
 * CoMemor logo/banner rendering, and targeted SQLite warning filtering.
 */

import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseCliArgs, formatHelpText, loadPackageVersion } from '../../src/cli/args.js';
import {
  LOGO_ART,
  detectTerminalCapabilities,
  renderStartupBanner,
  renderNonTtySummary,
  formatHumanError,
} from '../../src/cli/ui.js';
import { executeCliCommand } from '../../src/cli/commands.js';
import { createMemoryLogger } from '../../src/core/logger.js';
import { MemoryService } from '../../src/core/memoryService.js';
import { shouldSuppressSqliteWarning, formatNodeWarning } from '../../src/core/warningFilter.js';

describe('CLI Argument Parser (src/cli/args.ts)', () => {
  it('uses expected defaults with no flags or env overrides', () => {
    const opts = parseCliArgs([], {});
    expect(opts.dashboard).toBe(true);
    expect(opts.dashboardPort).toBe(4321);
    expect(opts.explicitPort).toBe(false);
    expect(opts.verbose).toBe(false);
    expect(opts.help).toBe(false);
    expect(opts.version).toBe(false);
  });

  it('supports --no-dashboard, --port, --dashboard-port, --dir, --repo, --verbose, --help, --version', () => {
    const opts = parseCliArgs(
      [
        '--no-dashboard',
        '--dashboard-port',
        '4555',
        '--dir',
        '/tmp/mem',
        '--repo',
        'my-repo',
        '--verbose',
      ],
      {},
    );
    expect(opts.dashboard).toBe(false);
    expect(opts.dashboardPort).toBe(4555);
    expect(opts.explicitPort).toBe(true);
    expect(opts.memoryDir).toBe('/tmp/mem');
    expect(opts.repositoryId).toBe('my-repo');
    expect(opts.verbose).toBe(true);

    expect(parseCliArgs(['--help'], {}).help).toBe(true);
    expect(parseCliArgs(['--version'], {}).version).toBe(true);
  });

  it('reads COMEMOR_NO_DASHBOARD and COMEMOR_DASHBOARD_PORT from env', () => {
    const opts = parseCliArgs([], {
      COMEMOR_NO_DASHBOARD: '1',
      COMEMOR_DASHBOARD_PORT: '4888',
      COMEMOR_VERBOSE: '1',
    });
    expect(opts.dashboard).toBe(false);
    expect(opts.dashboardPort).toBe(4888);
    expect(opts.verbose).toBe(true);
  });

  it('rejects invalid port numbers cleanly', () => {
    expect(() => parseCliArgs(['--port', '99999'], {})).toThrow(/Invalid port value/);
    expect(() => parseCliArgs(['--port', 'abc'], {})).toThrow(/Invalid port value/);
  });

  it('loads version and renders help text', () => {
    const version = loadPackageVersion();
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
    const help = formatHelpText(version);
    expect(help).toContain('--no-dashboard');
    expect(help).toContain('--verbose');
    expect(help).toContain('npx comemor');
  });
});

describe('Cross-Platform Terminal Capabilities & Logo Rendering (src/cli/ui.ts)', () => {
  it('detects Windows Terminal, PowerShell, macOS, and Linux capabilities cleanly', () => {
    const winWt = detectTerminalCapabilities({ isTTY: true }, { WT_SESSION: 'abc-123' }, 'win32');
    expect(winWt).toEqual({ isTTY: true, supportsColor: true, supportsUnicode: true });

    const macTerm = detectTerminalCapabilities(
      { isTTY: true },
      { LANG: 'en_US.UTF-8', TERM: 'xterm-256color' },
      'darwin',
    );
    expect(macTerm).toEqual({ isTTY: true, supportsColor: true, supportsUnicode: true });

    const linuxC = detectTerminalCapabilities(
      { isTTY: true },
      { LC_ALL: 'C', NO_COLOR: '1' },
      'linux',
    );
    expect(linuxC).toEqual({ isTTY: true, supportsColor: false, supportsUnicode: false });

    const nonTty = detectTerminalCapabilities({ isTTY: false }, {}, 'linux');
    expect(nonTty.isTTY).toBe(false);
    expect(nonTty.supportsColor).toBe(false);
  });

  it('respects NO_COLOR, TERM=dumb, and COMEMOR_ASCII=1 fallbacks', () => {
    const dumb = detectTerminalCapabilities({ isTTY: true }, { TERM: 'dumb' }, 'linux');
    expect(dumb.supportsColor).toBe(false);
    expect(dumb.supportsUnicode).toBe(false);

    const ascii = detectTerminalCapabilities(
      { isTTY: true },
      { COMEMOR_ASCII: '1', WT_SESSION: '1' },
      'win32',
    );
    expect(ascii.supportsUnicode).toBe(false);
  });

  it('matches trimmed lines from src/cli/ascii-art.txt and renders aligned startup banner', () => {
    const rawLines = fs
      .readFileSync(path.resolve('src/cli/ascii-art.txt'), 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    const minIndent = Math.min(...rawLines.map((l) => l.search(/\S/)));
    const expectedArt = rawLines.map((l) => l.slice(minIndent).trimEnd());
    expect(LOGO_ART).toEqual(expectedArt);

    const output = renderStartupBanner(
      {
        version: '1.1.5',
        workspace: 'portfolio-prasanna',
        memoryDir: '/repo/.agent-memory',
        dashboard: { status: 'running', url: 'http://127.0.0.1:4321' },
      },
      { isTTY: true, supportsColor: false, supportsUnicode: true },
    );

    expect(output).not.toContain('\x1b[');
    expect(output).not.toContain('●   ●──●');
    expect(output).toContain(LOGO_ART[0]);
    expect(output).toContain(LOGO_ART[LOGO_ART.length - 1]);
    expect(output).toContain('CoMemor');
    expect(output).toContain('v1.1.5');
    expect(output).toContain('Persistent engineering memory for AI coding agents');
    expect(output).toContain('MCP SERVER     ● Running  (stdio JSON-RPC)');
    expect(output).toContain('WORKSPACE      portfolio-prasanna');
    expect(output).toContain('MEMORY         ● Connected');
    expect(output).toContain('DASHBOARD      http://127.0.0.1:4321');
    expect(output).toContain('Ready. Waiting for your AI coding agent.');
    expect(output).toContain('Type /help for commands (/log, /stats) · Ctrl+C to stop');

    const nonInteractive = renderStartupBanner(
      {
        version: '1.1.5',
        workspace: 'portfolio-prasanna',
        memoryDir: '/repo/.agent-memory',
        dashboard: { status: 'running', url: 'http://127.0.0.1:4321' },
        interactive: false,
      },
      { isTTY: true, supportsColor: false, supportsUnicode: true },
    );
    expect(nonInteractive).toContain('Press Ctrl+C to stop CoMemor');
  });

  it('uses pure monochrome white-to-silver gradient on logo lines with zero chromatic hue', () => {
    const colored = renderStartupBanner(
      {
        version: '1.1.5',
        workspace: 'portfolio-prasanna',
        memoryDir: '/repo/.agent-memory',
        dashboard: { status: 'running', url: 'http://127.0.0.1:4321' },
      },
      { isTTY: true, supportsColor: true, supportsUnicode: true },
      { COLORTERM: 'truecolor' },
    );
    const lines = colored.split('\n');
    const logoRenderedLines = lines.slice(1, 1 + LOGO_ART.length);
    expect(logoRenderedLines).toHaveLength(LOGO_ART.length);
    for (const logoLine of logoRenderedLines) {
      // Must not use cyan (1;36 or 36) or any RGB color with unequal R/G/B channels
      const escPrefix = `${String.fromCodePoint(27)}[`;
      expect(logoLine).toContain(`${escPrefix}38;2;`);
      expect(logoLine).not.toContain(`${escPrefix}1;36m`);
      expect(logoLine).not.toContain(`${escPrefix}36m`);
      const afterCode = logoLine.slice(
        logoLine.indexOf(`${escPrefix}38;2;`) + escPrefix.length + 5,
      );
      const channels = afterCode.slice(0, afterCode.indexOf('m')).split(';');
      expect(channels).toHaveLength(3);
      expect(channels[0]).toBe(channels[1]);
      expect(channels[1]).toBe(channels[2]);
    }
  });

  it('renders ascii-art derived fallback for COMEMOR_ASCII=1 and fits narrow terminals without wrapping', () => {
    const disabledBanner = renderStartupBanner(
      {
        version: '1.1.5',
        workspace: 'my-app',
        memoryDir: '/tmp/.agent-memory',
        dashboard: { status: 'disabled', reason: '--no-dashboard' },
      },
      { isTTY: true, supportsColor: false, supportsUnicode: false, columns: 60 },
    );
    expect(disabledBanner).not.toContain('o   o--o');
    expect(disabledBanner).not.toContain('█');
    expect(disabledBanner).toContain('####');
    for (const line of disabledBanner.split('\n')) {
      expect(line.length).toBeLessThanOrEqual(60);
    }
    expect(disabledBanner).toContain('MCP SERVER     * Running  (stdio JSON-RPC)');
    expect(disabledBanner).toContain('DASHBOARD      o Disabled (--no-dashboard)');

    const failedBanner = renderStartupBanner(
      {
        version: '1.1.5',
        workspace: 'my-app',
        memoryDir: '/tmp/.agent-memory',
        dashboard: { status: 'unavailable', reason: 'bundle missing' },
      },
      { isTTY: true, supportsColor: false, supportsUnicode: false },
    );
    expect(failedBanner).toContain('DASHBOARD      ! Unavailable (bundle missing)');
  });

  it('renders minimal single-line summary for non-TTY hosts and crisp human errors', () => {
    const summary = renderNonTtySummary({
      version: '1.1.5',
      workspace: 'repo-x',
      memoryDir: '/repo-x/.agent-memory',
      dashboard: { status: 'running', url: 'http://127.0.0.1:4321' },
    });
    expect(summary.trim().split('\n')).toHaveLength(1);
    expect(summary).toContain('dashboard: http://127.0.0.1:4321');

    const errText = formatHumanError(
      'Cannot start CoMemor',
      'Directory invalid',
      'Check AGENT_MEMORY_DIR',
      { isTTY: true, supportsColor: false, supportsUnicode: true },
    );
    expect(errText).toContain('✖ Cannot start CoMemor');
    expect(errText).toContain('Directory invalid');
    expect(errText).toContain('Check AGENT_MEMORY_DIR');
  });
});

describe('Targeted SQLite ExperimentalWarning Filter (src/core/warningFilter.ts)', () => {
  it('suppresses ONLY SQLite ExperimentalWarning in normal mode', () => {
    const sqliteWarn = {
      name: 'ExperimentalWarning',
      message: 'SQLite is an experimental feature and might change at any time',
    };
    const otherExperimental = {
      name: 'ExperimentalWarning',
      message: 'Custom Experimental API warning',
    };
    const deprecation = {
      name: 'DeprecationWarning',
      message: 'Buffer() is deprecated',
    };

    expect(shouldSuppressSqliteWarning(sqliteWarn, {}, [])).toBe(true);
    expect(shouldSuppressSqliteWarning(otherExperimental, {}, [])).toBe(false);
    expect(shouldSuppressSqliteWarning(deprecation, {}, [])).toBe(false);
  });

  it('does NOT suppress SQLite ExperimentalWarning when --verbose is passed', () => {
    const sqliteWarn = {
      name: 'ExperimentalWarning',
      message: 'SQLite is an experimental feature and might change at any time',
    };
    expect(shouldSuppressSqliteWarning(sqliteWarn, {}, ['--verbose'])).toBe(false);
    expect(shouldSuppressSqliteWarning(sqliteWarn, { COMEMOR_VERBOSE: '1' }, [])).toBe(false);
  });

  it('formats preserved warnings cleanly for stderr', () => {
    const formatted = formatNodeWarning({
      name: 'DeprecationWarning',
      message: 'Legacy option',
    });
    expect(formatted).toContain('DeprecationWarning: Legacy option');
  });
});

describe('Interactive CLI Commands (src/cli/commands.ts)', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
    tmpDirs.length = 0;
  });

  it('handles /help, /log, /stats, /records, /status, /dashboard, /clear, /version, and /quit cleanly', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comemor-cli-cmd-'));
    tmpDirs.push(tmpDir);
    const memoryDir = path.join(tmpDir, '.agent-memory');
    fs.mkdirSync(memoryDir, { recursive: true });

    const logger = createMemoryLogger({
      logFilePath: path.join(memoryDir, 'logs.jsonl'),
      stderrLevel: 'silent',
    });
    const service = new MemoryService({ memoryDir, repositoryId: 'cli-app-repo', logger });
    await service.recordFailure({
      command: 'npm run build',
      exitCode: 1,
      output: 'error TS2307: Cannot find module "./missing.js"',
      fixCommands: ['npm install'],
      explanation: 'Install missing dependency',
      risk: 'low',
    });

    fs.writeFileSync(
      path.join(memoryDir, 'logs.jsonl'),
      [
        JSON.stringify({
          level: 30,
          time: '2026-12-06T10:00:01.000Z',
          event: 'service_initialized',
          msg: 'MemoryService initialized',
        }),
        JSON.stringify({
          level: 30,
          time: '2026-12-06T10:00:05.000Z',
          event: 'record_failure_success',
          id: 'rec_demo_1',
          msg: 'Recorded failure rec_demo_1',
        }),
        '{not-valid-json',
      ].join('\n') + '\n',
      'utf8',
    );

    const ctx = {
      displayInfo: {
        version: '1.1.5',
        workspace: 'cli-app-repo',
        memoryDir,
        dashboard: { status: 'running' as const, url: 'http://127.0.0.1:4321' },
      },
      service,
      startedAtMs: Date.now() - 5000,
      caps: { isTTY: true, supportsColor: false, supportsUnicode: true },
      probeHealth: () => Promise.resolve(true),
    };

    try {
      const help = await executeCliCommand('/help', ctx);
      expect(help.output).toContain('CoMemor CLI Commands');
      expect(help.output).toContain('/log [n]');
      expect(help.output).toContain('/stats');
      expect(help.output).toContain('/records [n]');

      const logs = await executeCliCommand('/log 2', ctx);
      expect(logs.output).toContain('Recent Logs (showing 2 of 3)');
      expect(logs.output).toContain('record_failure_success');
      expect(logs.output).toContain('RAW');

      // Bracketed limits must work cleanly as well (/log [2], /log [ 2 ], /log[2])
      const bracketedLog = await executeCliCommand('/log [2]', ctx);
      expect(bracketedLog.output).toContain('Recent Logs (showing 2 of 3)');
      const spacedBracketLog = await executeCliCommand('/log [ 1 ]', ctx);
      expect(spacedBracketLog.output).toContain('Recent Logs (showing 1 of 3)');
      const compactBracketLog = await executeCliCommand('/log[2]', ctx);
      expect(compactBracketLog.output).toContain('Recent Logs (showing 2 of 3)');

      const zeroLog = await executeCliCommand('/log 0', ctx);
      expect(zeroLog.output).toContain('Invalid log count');
      expect(zeroLog.output).toContain('/log <1..100>');

      const badLog = await executeCliCommand('/log abc', ctx);
      expect(badLog.output).toContain('Invalid log count');

      const badBracketLog = await executeCliCommand('/log [abc]', ctx);
      expect(badBracketLog.output).toContain('Invalid log count');

      const stats = await executeCliCommand('/stats', ctx);
      expect(stats.output).toContain('Stored Records');
      expect(stats.output).toContain('1');

      const records = await executeCliCommand('/records 5', ctx);
      expect(records.output).toContain('Recent Records (1)');
      expect(records.output).toContain('npm run build');
      expect(records.output).toContain('unknown');

      // Record verification outcome and ensure /records reflects passed status & bracket syntax
      const recId = service.listRecentIds(1)[0];
      expect(recId).toBeDefined();
      await service.recordVerificationOutcome({
        attemptId: 'att_cli_1',
        recordId: recId!,
        outcome: 'passed',
        method: 'human_confirmed',
      });

      const verifiedRecords = await executeCliCommand('/records [1]', ctx);
      expect(verifiedRecords.output).toContain('Recent Records (1)');
      expect(verifiedRecords.output).toContain('passed');

      const zeroRecords = await executeCliCommand('/records [0]', ctx);
      expect(zeroRecords.output).toContain('Invalid limit');
      expect(zeroRecords.output).toContain('/records <1..50>');

      const status = await executeCliCommand('/status', ctx);
      expect(status.output).toContain('CoMemor Live Status');
      expect(status.output).toContain('Healthy');

      const dash = await executeCliCommand('/dashboard', ctx);
      expect(dash.output).toContain('http://127.0.0.1:4321');
      expect(dash.output).toContain('reachable');

      const ver = await executeCliCommand('/version', ctx);
      expect(ver.output).toContain('v1.1.5');

      const cleared = await executeCliCommand('/clear', ctx);
      expect(cleared.clearScreen).toBe(true);
      expect(cleared.output).toContain('CoMemor');

      const unknown = await executeCliCommand('/doesnotexist', ctx);
      expect(unknown.output).toContain('Unknown command');

      const quit = await executeCliCommand('/quit', ctx);
      expect(quit.shouldExit).toBe(true);
    } finally {
      service.close();
    }
  });
});
