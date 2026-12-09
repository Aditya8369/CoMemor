// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * CLI Argument Parser & Metadata helpers for CoMemor.
 *
 * Uses Node.js built-in util.parseArgs (no extra dependencies).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const DEFAULT_DASHBOARD_PORT = 4321;

export interface CliOptions {
  dashboard: boolean;
  dashboardPort: number;
  explicitPort: boolean;
  verbose: boolean;
  help: boolean;
  version: boolean;
  memoryDir?: string;
  repositoryId?: string;
}

export function loadPackageVersion(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../package.json'),
    path.resolve(here, '../package.json'),
    path.resolve(process.cwd(), 'package.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as {
          name?: string;
          version?: string;
        };
        if (parsed.name === 'comemor' && parsed.version) {
          return parsed.version;
        }
      }
    } catch {
      // Ignore unreadable package.json candidate
    }
  }
  return '1.1.5';
}

function parsePortValue(raw: string | undefined): number {
  if (!raw) return DEFAULT_DASHBOARD_PORT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid port value "${raw}". Expected an integer between 1 and 65535.`);
  }
  return parsed;
}

export function parseCliArgs(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): CliOptions {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    strict: true,
    options: {
      dashboard: { type: 'boolean', default: true },
      'no-dashboard': { type: 'boolean', default: false },
      port: { type: 'string', short: 'p' },
      'dashboard-port': { type: 'string' },
      dir: { type: 'string' },
      repo: { type: 'string' },
      verbose: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'V', default: false },
    },
  });

  const envNoDashboard = env.COMEMOR_NO_DASHBOARD === '1' || env.COMEMOR_NO_DASHBOARD === 'true';
  const dashboardEnabled = !values['no-dashboard'] && values.dashboard && !envNoDashboard;

  const rawPort =
    values['dashboard-port'] ?? values.port ?? env.COMEMOR_DASHBOARD_PORT ?? env.BRIDGE_PORT;
  const explicitPort = rawPort !== undefined && rawPort.trim().length > 0;
  const dashboardPort = explicitPort ? parsePortValue(rawPort.trim()) : DEFAULT_DASHBOARD_PORT;

  const verbose = values.verbose || env.COMEMOR_VERBOSE === '1';

  const result: CliOptions = {
    dashboard: dashboardEnabled,
    dashboardPort,
    explicitPort,
    verbose,
    help: values.help,
    version: values.version,
  };

  if (values.dir !== undefined) {
    result.memoryDir = values.dir;
  }
  if (values.repo !== undefined) {
    result.repositoryId = values.repo;
  }

  return result;
}

export function formatHelpText(version: string): string {
  return [
    `CoMemor v${version} — Persistent engineering memory for AI coding agents`,
    '',
    'Usage:',
    '  npx comemor [options]',
    '',
    'Options:',
    '  --no-dashboard            Run MCP stdio server only without launching the local dashboard',
    '  -p, --port <port>         Preferred dashboard port (default: 4321, falls back if occupied)',
    '  --dashboard-port <port>   Alias for --port',
    '  --dir <path>              Memory storage directory (overrides AGENT_MEMORY_DIR)',
    '  --repo <name>             Repository scope identifier (overrides AGENT_MEMORY_REPO)',
    '  -v, --verbose             Show verbose startup and diagnostic logs on stderr',
    '  -V, --version             Print CoMemor version to stderr and exit',
    '  -h, --help                Show this help text to stderr and exit',
    '',
    'Environment Variables:',
    '  AGENT_MEMORY_DIR          Memory storage path (default: ./.agent-memory)',
    '  AGENT_MEMORY_REPO         Repository scope name (default: current directory name)',
    '  COMEMOR_DASHBOARD_PORT    Preferred dashboard port (default: 4321)',
    '  COMEMOR_NO_DASHBOARD=1    Disable automatic dashboard startup',
    '  NO_COLOR=1                Disable ANSI terminal colors',
    '  COMEMOR_ASCII=1           Use plain ASCII fallback characters instead of Unicode',
    '',
  ].join('\n');
}
