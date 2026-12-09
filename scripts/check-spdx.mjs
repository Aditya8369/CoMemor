// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Verifies that every tracked first-party source file contains inline
 * SPDX copyright and GPL-3.0-only license headers.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const SOURCE_EXT_RE = /\.(ts|tsx|js|mjs|cjs|css|html|yml)$/;
const EXCLUDED_EXACT = new Set(['web/googlea2b88911026fc0f3.html']);
const EXCLUDED_PATH_RE =
  /(^|\/)(node_modules|dist|build|dist-benchmark|coverage|\.git|\.agent-memory)\/|\.min\.(js|css)$|\.d\.ts$/;

const REQUIRED_LICENSE = 'SPDX-License-Identifier' + ': GPL-3.0-only';
const ALLOWED_COPYRIGHTS = [
  'SPDX-FileCopyrightText' + ': 2026 Prasanna Sai S and CoMemor contributors',
  'SPDX-FileCopyrightText' + ': 2026 Prasanna Sai S',
];

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

const missing = [];
let checked = 0;

for (const relPath of tracked) {
  if (!SOURCE_EXT_RE.test(relPath)) continue;
  if (EXCLUDED_EXACT.has(relPath) || EXCLUDED_PATH_RE.test(relPath)) continue;

  checked += 1;
  const head = fs.readFileSync(relPath, 'utf8').slice(0, 2048);
  const hasLicense = head.includes(REQUIRED_LICENSE);
  const hasCopyright = ALLOWED_COPYRIGHTS.some((c) => head.includes(c));

  if (!hasLicense || !hasCopyright) {
    missing.push({
      file: relPath,
      missingLicense: !hasLicense,
      missingCopyright: !hasCopyright,
    });
  }
}

if (missing.length > 0) {
  console.error(`SPDX header check failed for ${missing.length} file(s):`);
  for (const item of missing) {
    const parts = [];
    if (item.missingCopyright) parts.push('SPDX-FileCopyrightText');
    if (item.missingLicense) parts.push('SPDX-License-Identifier');
    console.error(`  - ${item.file}: missing ${parts.join(', ')}`);
  }
  process.exit(1);
}

console.log(`SPDX header check passed: ${checked} first-party source files verified.`);
