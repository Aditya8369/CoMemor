/**
 * Unit tests for CLI argument parsing, terminal capability detection,
 * CoMemor logo/banner rendering, and targeted SQLite warning filtering.
 */

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseCliArgs, formatHelpText, loadPackageVersion } from '../../src/cli/args.js';
import {
  LOGO_ART,
  detectTerminalCapabilities,
  renderStartupBanner,
  renderNonTtySummary,
  formatHumanError,
} from '../../src/cli/ui.js';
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
        version: '1.1.1',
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
    expect(output).toContain('CoMemor v1.1.1');
    expect(output).toContain('Persistent engineering memory for AI coding agents');
    expect(output).toContain('MCP SERVER    ● Running');
    expect(output).toContain('WORKSPACE     portfolio-prasanna');
    expect(output).toContain('MEMORY        ● Connected');
    expect(output).toContain('DASHBOARD     http://127.0.0.1:4321');
    expect(output).toContain('Ready. Waiting for your AI coding agent.');
    expect(output).toContain('Press Ctrl+C to stop CoMemor');
  });

  it('renders ascii-art derived fallback for COMEMOR_ASCII=1 and fits narrow terminals without wrapping', () => {
    const disabledBanner = renderStartupBanner(
      {
        version: '1.1.1',
        workspace: 'my-app',
        memoryDir: '/tmp/.agent-memory',
        dashboard: { status: 'disabled', reason: '--no-dashboard' },
      },
      { isTTY: true, supportsColor: false, supportsUnicode: false, columns: 80 },
    );
    expect(disabledBanner).not.toContain('o   o--o');
    expect(disabledBanner).not.toContain('█');
    expect(disabledBanner).toContain('####');
    for (const line of disabledBanner.split('\n')) {
      expect(line.length).toBeLessThanOrEqual(80);
    }
    expect(disabledBanner).toContain('MCP SERVER    * Running');
    expect(disabledBanner).toContain('DASHBOARD     o Disabled (--no-dashboard)');

    const failedBanner = renderStartupBanner(
      {
        version: '1.1.1',
        workspace: 'my-app',
        memoryDir: '/tmp/.agent-memory',
        dashboard: { status: 'unavailable', reason: 'bundle missing' },
      },
      { isTTY: true, supportsColor: false, supportsUnicode: false },
    );
    expect(failedBanner).toContain('DASHBOARD     ! Unavailable (bundle missing)');
  });

  it('renders minimal single-line summary for non-TTY hosts and crisp human errors', () => {
    const summary = renderNonTtySummary({
      version: '1.1.1',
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
