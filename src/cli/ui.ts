/**
 * Terminal UI & Capabilities Renderer for CoMemor CLI.
 *
 * CRITICAL INVARIANT:
 * Every render function writes strictly to stderr (or returns formatted strings
 * for stderr). CoMemor NEVER prints banners, URLs, or diagnostics to stdout.
 */

export interface TerminalCapabilities {
  isTTY: boolean;
  supportsColor: boolean;
  supportsUnicode: boolean;
  columns?: number;
}

export type DashboardDisplayState =
  | { status: 'running'; url: string; reused?: boolean }
  | { status: 'disabled'; reason?: string }
  | { status: 'unavailable'; reason: string };

export interface StartupDisplayInfo {
  version: string;
  workspace: string;
  memoryDir: string;
  dashboard: DashboardDisplayState;
}

export function detectTerminalCapabilities(
  stream: { isTTY?: boolean; columns?: number } = process.stderr,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): TerminalCapabilities {
  const isTTY = Boolean(stream.isTTY);

  // ANSI color detection following https://no-color.org/
  const hasNoColor = env.NO_COLOR !== undefined && env.NO_COLOR !== '';
  const forceColorOff = env.FORCE_COLOR === '0';
  const forceColorOn =
    env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '' && env.FORCE_COLOR !== '0';
  const isDumb = env.TERM === 'dumb';

  const supportsColor = !hasNoColor && !forceColorOff && !isDumb && (forceColorOn || isTTY);

  // Unicode support detection across Windows Terminal, PowerShell, macOS, Linux
  let supportsUnicode = true;
  if (env.COMEMOR_ASCII === '1' || env.COMEMOR_ASCII === 'true') {
    supportsUnicode = false;
  } else if (isDumb || env.TERM === 'linux') {
    supportsUnicode = false;
  } else if (platform === 'win32') {
    const winIndicators = [
      env.WT_SESSION,
      env.TERM_PROGRAM,
      env.ConEmuANSI === 'ON' ? 'on' : undefined,
      env.ConEmuTask,
      env.TERM === 'xterm-256color' || env.TERM === 'xterm' ? env.TERM : undefined,
      env.PSModulePath,
    ];
    supportsUnicode = winIndicators.some((v) => typeof v === 'string' && v.length > 0);
  } else {
    const locale = (env.LC_ALL ?? env.LC_CTYPE ?? env.LANG ?? '').toUpperCase();
    if (locale === 'C' || locale === 'POSIX') {
      supportsUnicode = false;
    }
  }

  return {
    isTTY,
    supportsColor,
    supportsUnicode,
    ...(typeof stream.columns === 'number' ? { columns: stream.columns } : {}),
  };
}

interface Palette {
  bold: (s: string) => string;
  dim: (s: string) => string;
  brand: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  red: (s: string) => string;
  cyan: (s: string) => string;
}

function createPalette(useColor: boolean): Palette {
  if (!useColor) {
    const id = (s: string): string => s;
    return {
      bold: id,
      dim: id,
      brand: id,
      green: id,
      yellow: id,
      red: id,
      cyan: id,
    };
  }
  const wrap =
    (code: string) =>
    (s: string): string =>
      `\x1b[${code}m${s}\x1b[0m`;

  return {
    bold: wrap('1'),
    dim: wrap('90'),
    brand: wrap('1;36'),
    green: wrap('32'),
    yellow: wrap('33'),
    red: wrap('31'),
    cyan: wrap('36'),
  };
}

/** CoMemor logo sourced from `src/cli/ascii-art.txt` (outer blank padding trimmed). */
export const LOGO_ART: readonly string[] = [
  '     █████████                          ████████                           ████████',
  '  ██████████████                     ██████████████                     ██████████████',
  ' ████████████████                   █████████████████                 █████████████████',
  '██████████████████                 ███████████████████████       ███████████████████████',
  '██████████████████                 █████████████████████████████████████████████████████',
  '██████████████████                 █████████████████████████████████████████████████████',
  ' ████████████████                   ██████████████████               ██████████████████',
  '  ██████████████                     ██████████████                     ██████████████',
  '    ███████████                        ██████████                         ██████████',
  '     ████████                           ████████           █████',
  '      ██████                             ██████         ███████████',
  '       ████                               ████        ███████████████',
  '       ████                               ████       █████████████████',
  '       ████                               ████       █████████████████',
  '       ████                               ████       █████████████████',
  '       ████                               ████       █████████████████',
  '       ████                               ████        ███████████████',
  '      ██████                             ██████        █████████████',
  '     ████████                           ████████          ███████',
  '    ██████████                         ██████████                         █████████',
  '  ██████████████                     ██████████████                     ██████████████',
  ' ██████████████████                █████████████████                   ████████████████',
  '███████████████████████       ███████████████████████                 ██████████████████',
  '█████████████████████████████████████████████████████                 ██████████████████',
  '█████████████████████████   █████████████████████████                 ██████████████████',
  ' ██████████████████               ██████████████████                   ████████████████',
  '  ██████████████                     ██████████████                     ██████████████',
  '    ██████████                         ██████████                         ██████████',
];

const LOGO_FULL_WIDTH = 88;
const RULE_WIDTH = 54;
const LABEL_WIDTH = 14;

function selectLogoLines(caps: TerminalCapabilities): string[] {
  const needsNarrowFit = caps.columns !== undefined && caps.columns < LOGO_FULL_WIDTH + 2;
  const baseLines = needsNarrowFit
    ? LOGO_ART.filter((_, rowIdx) => rowIdx % 2 === 0).map((row) =>
        row
          .split('')
          .filter((_, colIdx) => colIdx % 2 === 0)
          .join('')
          .trimEnd(),
      )
    : [...LOGO_ART];

  return caps.supportsUnicode ? baseLines : baseLines.map((line) => line.replace(/█/g, '#'));
}

function formatRow(label: string, value: string, p: Palette): string {
  return `  ${p.dim(label.padEnd(LABEL_WIDTH))}${value}`;
}

export function renderStartupBanner(
  info: StartupDisplayInfo,
  caps: TerminalCapabilities = detectTerminalCapabilities(),
): string {
  const p = createPalette(caps.supportsColor);
  const logoLines = selectLogoLines(caps);
  const dot = caps.supportsUnicode ? '●' : '*';
  const offDot = caps.supportsUnicode ? '○' : 'o';
  const warnSym = caps.supportsUnicode ? '▲' : '!';
  const rule = (caps.supportsUnicode ? '─' : '-').repeat(RULE_WIDTH);

  let dashboardValue: string;
  if (info.dashboard.status === 'running') {
    const sharedTag = info.dashboard.reused ? ` ${p.dim('(shared)')}` : '';
    dashboardValue = `${p.cyan(info.dashboard.url)}${sharedTag}`;
  } else if (info.dashboard.status === 'disabled') {
    const reason = info.dashboard.reason ?? '--no-dashboard';
    dashboardValue = `${p.dim(offDot)} ${p.dim(`Disabled (${reason})`)}`;
  } else {
    dashboardValue = `${p.yellow(warnSym)} ${p.yellow(`Unavailable (${info.dashboard.reason})`)}`;
  }

  const lines = [
    '',
    ...logoLines.map((line) => `  ${p.brand(line)}`),
    '',
    `  ${p.bold('CoMemor')} ${p.dim(`v${info.version}`)}`,
    `  ${p.dim('Persistent engineering memory for AI coding agents')}`,
    '',
    `  ${p.dim(rule)}`,
    '',
    formatRow('MCP SERVER', `${p.green(dot)} Running`, p),
    formatRow('WORKSPACE', info.workspace, p),
    formatRow('MEMORY', `${p.green(dot)} Connected`, p),
    formatRow('DASHBOARD', dashboardValue, p),
    '',
    `  ${p.dim(rule)}`,
    `  Ready. Waiting for your AI coding agent.`,
    '',
    `  ${p.dim('Press Ctrl+C to stop CoMemor')}`,
    '',
  ];

  return lines.join('\n');
}

export function renderNonTtySummary(info: StartupDisplayInfo): string {
  let dashboardSummary: string;
  if (info.dashboard.status === 'running') {
    dashboardSummary = info.dashboard.reused
      ? `${info.dashboard.url} (shared)`
      : info.dashboard.url;
  } else if (info.dashboard.status === 'disabled') {
    dashboardSummary = 'disabled';
  } else {
    dashboardSummary = `unavailable (${info.dashboard.reason})`;
  }

  return `CoMemor v${info.version} MCP server ready (workspace: ${info.workspace}, dashboard: ${dashboardSummary})\n`;
}

export function formatHumanError(
  title: string,
  detail: string,
  hint?: string,
  caps: TerminalCapabilities = detectTerminalCapabilities(),
): string {
  const p = createPalette(caps.supportsColor);
  const sym = caps.supportsUnicode ? '✖' : 'x';
  const lines = ['', `  ${p.red(sym)} ${p.bold(title)}`, `    ${detail}`];
  if (hint) {
    lines.push(`    ${p.dim(hint)}`);
  }
  lines.push('');
  return lines.join('\n');
}
