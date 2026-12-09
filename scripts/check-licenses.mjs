// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Checks production dependency licenses across root, dashboard/bridge, and
 * dashboard/frontend against the CoMemor allowlist and docs/license-exceptions.md,
 * and emits THIRD_PARTY_LICENSES.txt.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_LICENSES = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'MPL-2.0',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'Python-2.0',
]);

const FORBIDDEN_PATTERNS = [
  /\bUNLICENSED\b/i,
  /\bUNKNOWN\b/i,
  /\bAGPL\b/i,
  /\bSSPL\b/i,
  /SEE LICENSE IN/i,
];

const PACKAGES = [
  { name: 'root (comemor)', dir: '.' },
  { name: 'dashboard/bridge', dir: 'dashboard/bridge' },
  { name: 'dashboard/frontend', dir: 'dashboard/frontend' },
];

const CHECKER_PKG = 'license-checker-rseidelsohn@5.0.1';

function parseArgs(argv) {
  let outPath = 'THIRD_PARTY_LICENSES.txt';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out' && argv[i + 1]) {
      outPath = argv[i + 1];
      i += 1;
    }
  }
  return { outPath };
}

/**
 * Reads explicit package exceptions from docs/license-exceptions.md.
 * Matches markdown table rows where column 1 is a valid npm package name
 * and column 5 has a non-empty written justification.
 */
function loadExceptions(filePath) {
  const exceptions = new Map();
  if (!fs.existsSync(filePath)) return exceptions;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;
    const cols = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cols.length < 5) continue;
    const [pkg, version, , , reason] = cols;
    if (
      !pkg ||
      pkg === 'Package' ||
      pkg.startsWith(':---') ||
      pkg.startsWith('_None') ||
      !reason ||
      reason === '—'
    ) {
      continue;
    }
    const key = version && version !== '—' && version !== '*' ? `${pkg}@${version}` : pkg;
    exceptions.set(key, reason);
  }
  return exceptions;
}

/**
 * Evaluates simple and compound SPDX expressions (AND / OR, parenthesized).
 */
function isSpdxAllowed(rawLicense) {
  if (!rawLicense || typeof rawLicense !== 'string') return false;
  const expr = rawLicense.trim();
  if (expr.endsWith('*')) return false;
  for (const pat of FORBIDDEN_PATTERNS) {
    if (pat.test(expr)) return false;
  }
  if (ALLOWED_LICENSES.has(expr)) return true;

  // Tokenize parentheses, AND, OR, and license identifiers
  const tokens = expr
    .replace(/\(/g, ' ( ')
    .replace(/\)/g, ' ) ')
    .trim()
    .split(/\s+/);

  let pos = 0;
  function parseOr() {
    let val = parseAnd();
    while (pos < tokens.length && tokens[pos] === 'OR') {
      pos += 1;
      const rhs = parseAnd();
      val = val || rhs;
    }
    return val;
  }
  function parseAnd() {
    let val = parseAtom();
    while (pos < tokens.length && tokens[pos] === 'AND') {
      pos += 1;
      const rhs = parseAtom();
      val = val && rhs;
    }
    return val;
  }
  function parseAtom() {
    if (pos >= tokens.length) return false;
    const tok = tokens[pos];
    if (tok === '(') {
      pos += 1;
      const inner = parseOr();
      if (tokens[pos] !== ')') return false;
      pos += 1;
      return inner;
    }
    pos += 1;
    return ALLOWED_LICENSES.has(tok);
  }

  try {
    const result = parseOr();
    return pos === tokens.length && result;
  } catch {
    return false;
  }
}

function runLicenseChecker(pkgDir) {
  const args = ['--yes', CHECKER_PKG, '--start', pkgDir, '--production', '--json'];
  const stdout =
    process.platform === 'win32'
      ? execFileSync('cmd.exe', ['/d', '/s', '/c', 'npx', ...args], {
          encoding: 'utf8',
          maxBuffer: 20 * 1024 * 1024,
        })
      : execFileSync('npx', args, {
          encoding: 'utf8',
          maxBuffer: 20 * 1024 * 1024,
        });
  return JSON.parse(stdout);
}

function isExceptionCovered(pkgId, exceptions) {
  if (exceptions.has(pkgId)) return exceptions.get(pkgId);
  const atIdx = pkgId.lastIndexOf('@');
  if (atIdx > 0) {
    const bareName = pkgId.slice(0, atIdx);
    if (exceptions.has(bareName)) return exceptions.get(bareName);
  }
  return null;
}

const { outPath } = parseArgs(process.argv.slice(2));
const exceptions = loadExceptions(path.resolve('docs/license-exceptions.md'));

const reportLines = [
  'CoMemor Third-Party Production Dependency Licenses',
  `Generated: ${new Date().toISOString()}`,
  `Allowlist: ${Array.from(ALLOWED_LICENSES).join(', ')}`,
  '',
];

const flagged = [];
const compoundNotes = [];

for (const pkg of PACKAGES) {
  const data = runLicenseChecker(pkg.dir);
  const entries = Object.entries(data).sort(([a], [b]) => a.localeCompare(b));
  const counts = new Map();

  reportLines.push(`=== ${pkg.name} (${entries.length} production packages) ===`);
  for (const [pkgId, info] of entries) {
    const lic = Array.isArray(info.licenses) ? info.licenses.join(' OR ') : String(info.licenses);
    counts.set(lic, (counts.get(lic) || 0) + 1);

    const allowed = isSpdxAllowed(lic);
    const exceptionReason = isExceptionCovered(pkgId, exceptions);

    if (!allowed && !exceptionReason) {
      flagged.push({
        scope: pkg.name,
        pkgId,
        license: lic,
        repository: info.repository || 'n/a',
      });
    } else if (allowed && !ALLOWED_LICENSES.has(lic)) {
      compoundNotes.push({ scope: pkg.name, pkgId, license: lic });
    }

    const repoStr = info.repository ? ` | ${info.repository}` : '';
    const excNote = exceptionReason ? ` [EXCEPTION: ${exceptionReason}]` : '';
    reportLines.push(`- ${pkgId}: ${lic}${repoStr}${excNote}`);
  }
  reportLines.push('');

  console.log(`[${pkg.name}] ${entries.length} production packages scanned.`);
  for (const [lic, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  - ${lic}: ${count}`);
  }
}

fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, `${reportLines.join('\n')}\n`, 'utf8');
console.log(`Wrote license report to ${outPath}`);

if (compoundNotes.length > 0) {
  console.log('\nCompound SPDX expressions accepted (all required terms in allowlist):');
  for (const note of compoundNotes) {
    console.log(`  - [${note.scope}] ${note.pkgId}: ${note.license}`);
  }
}

if (flagged.length > 0) {
  console.error(`\nLicense check FAILED: ${flagged.length} disallowed/unlisted package(s):`);
  for (const item of flagged) {
    console.error(`  - [${item.scope}] ${item.pkgId} | ${item.license} | ${item.repository}`);
  }
  process.exit(1);
}

console.log('\nLicense check PASSED across all packages.');
