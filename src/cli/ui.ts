// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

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
  interactive?: boolean;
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

export function detectTrueColorSupport(env: NodeJS.ProcessEnv = process.env): boolean {
  const colorTerm = (env.COLORTERM ?? '').toLowerCase();
  if (colorTerm === 'truecolor' || colorTerm === '24bit') {
    return true;
  }
  return Boolean(
    env.WT_SESSION ??
    (env.TERM_PROGRAM === 'vscode' ||
      env.TERM_PROGRAM === 'iTerm.app' ||
      env.TERM_PROGRAM === 'WezTerm' ||
      env.TERM_PROGRAM === 'Ghostty'),
  );
}

export interface Palette {
  bold: (s: string) => string;
  white: (s: string) => string;
  dim: (s: string) => string;
  silver: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  red: (s: string) => string;
  cyan: (s: string) => string;
}

export function createPalette(useColor: boolean): Palette {
  if (!useColor) {
    const id = (s: string): string => s;
    return {
      bold: id,
      white: id,
      dim: id,
      silver: id,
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
    bold: wrap('1;97'),
    white: wrap('97'),
    dim: wrap('90'),
    silver: wrap('37'),
    green: wrap('32'),
    yellow: wrap('33'),
    red: wrap('31'),
    cyan: wrap('36'),
  };
}

/** CoMemor logo sourced from `src/cli/ascii-art.txt` (outer blank padding trimmed). */
export const LOGO_ART: readonly string[] = [
  '   ██████                  █████                  ██████',
  ' ██████████              ██████████             ██████████',
  '████████████            ██████████████      ███████████████',
  '████████████            ███████████████████████████████████',
  ' ██████████             ████████████           ███████████',
  '  ████████                ███████                ████████',
  '   █████                   █████        ███',
  '    ███                     ███      █████████',
  '     ██                     ███     ███████████',
  '     ██                      █     ████████████',
  '     ██                     ███     ███████████',
  '    ███                     ███      █████████',
  '    ████                   █████       █████',
  '  ████████                ███████                 ███████',
  ' ███████████            ███████████             ██████████',
  '███████████████████████████████████            ████████████',
  '████████████████   ████████████████            ████████████',
  ' ██████████             ███████████             ██████████',
  '  ███████                 ███████                 ███████',
];

export const LOGO_FULL_WIDTH = 59;
export const CLI_FRAME_WIDTH = 59;
const LABEL_WIDTH = 15;

/**
 * Applies a subtle pure-monochrome white-to-silver gradient across the logo
 * rows without introducing any color tint. Falls back to crisp 16-color white/silver
 * on terminals without 24-bit color and plain text when `supportsColor=false`.
 */
export function styleLogoLine(
  line: string,
  rowIndex: number,
  totalRows: number,
  supportsColor: boolean,
  trueColor: boolean,
): string {
  if (!supportsColor) {
    return line;
  }

  const ratio = totalRows > 1 ? rowIndex / (totalRows - 1) : 0;
  if (trueColor) {
    // Pure white (255,255,255) smoothly tapering to crisp silver (178,178,178)
    const shade = Math.round(255 - ratio * 77);
    const s = String(shade);
    return `\x1b[38;2;${s};${s};${s}m${line}\x1b[0m`;
  }

  if (ratio < 0.34) {
    return `\x1b[1;97m${line}\x1b[0m`;
  }
  if (ratio < 0.72) {
    return `\x1b[97m${line}\x1b[0m`;
  }
  return `\x1b[37m${line}\x1b[0m`;
}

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

export function getFrameWidth(caps: TerminalCapabilities): number {
  if (caps.columns !== undefined && caps.columns < CLI_FRAME_WIDTH + 4) {
    return Math.max(36, caps.columns - 4);
  }
  return CLI_FRAME_WIDTH;
}

export function formatRule(caps: TerminalCapabilities, p: Palette): string {
  const ch = caps.supportsUnicode ? '─' : '-';
  return `  ${p.dim(ch.repeat(getFrameWidth(caps)))}`;
}

function formatRow(label: string, value: string, p: Palette): string {
  return `  ${p.dim(label.padEnd(LABEL_WIDTH))}${value}`;
}

export function renderStartupBanner(
  info: StartupDisplayInfo,
  caps: TerminalCapabilities = detectTerminalCapabilities(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  const p = createPalette(caps.supportsColor);
  const trueColor = caps.supportsColor && detectTrueColorSupport(env);
  const logoLines = selectLogoLines(caps);
  const frameWidth = getFrameWidth(caps);
  const dot = caps.supportsUnicode ? '●' : '*';
  const offDot = caps.supportsUnicode ? '○' : 'o';
  const warnSym = caps.supportsUnicode ? '▲' : '!';
  const sepDot = caps.supportsUnicode ? '·' : '|';
  const rule = formatRule(caps, p);

  const titleLeft = 'CoMemor';
  const versionRight = `v${info.version}`;
  const headerGap = Math.max(2, frameWidth - titleLeft.length - versionRight.length);
  const titleLine = `  ${p.bold(titleLeft)}${' '.repeat(headerGap)}${p.silver(versionRight)}`;

  let dashboardValue: string;
  if (info.dashboard.status === 'running') {
    const sharedTag = info.dashboard.reused ? ` ${p.dim('(shared)')}` : '';
    dashboardValue = `${p.white(info.dashboard.url)}${sharedTag}`;
  } else if (info.dashboard.status === 'disabled') {
    const reason = info.dashboard.reason ?? '--no-dashboard';
    dashboardValue = `${p.dim(offDot)} ${p.dim(`Disabled (${reason})`)}`;
  } else {
    dashboardValue = `${p.yellow(warnSym)} ${p.yellow(`Unavailable (${info.dashboard.reason})`)}`;
  }

  const styledLogo = logoLines.map(
    (line, idx) => `  ${styleLogoLine(line, idx, logoLines.length, caps.supportsColor, trueColor)}`,
  );

  const footerHint =
    info.interactive === false
      ? `  ${p.dim('Press Ctrl+C to stop CoMemor')}`
      : `  ${p.silver('Type')} ${p.bold('/help')} ${p.silver(`for commands (/log, /stats) ${sepDot} Ctrl+C to stop`)}`;

  const lines = [
    '',
    ...styledLogo,
    '',
    titleLine,
    `  ${p.dim('Persistent engineering memory for AI coding agents')}`,
    rule,
    formatRow('MCP SERVER', `${p.green(dot)} Running  ${p.dim('(stdio JSON-RPC)')}`, p),
    formatRow('WORKSPACE', p.white(info.workspace), p),
    formatRow('MEMORY', `${p.green(dot)} Connected`, p),
    formatRow('DASHBOARD', dashboardValue, p),
    rule,
    `  ${p.white('Ready.')} ${p.dim('Waiting for your AI coding agent.')}`,
    footerHint,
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
