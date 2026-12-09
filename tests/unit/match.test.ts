// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { describe, it, expect } from 'vitest';
import {
  extractCommandFamily,
  calculateTokenJaccard,
  calculateSimilarity,
  computeRecordAge,
  assessStaleness,
} from '../../src/core/match.js';
import { checkRecordStaleness, getLockfileHashes } from '../../src/core/staleness.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { MemoryRecord } from '../../src/types.js';

describe('extractCommandFamily', () => {
  it('extracts primary binary or tool suite', () => {
    expect(extractCommandFamily('npm test')).toBe('npm');
    expect(extractCommandFamily('npm run build')).toBe('npm');
    expect(extractCommandFamily('npx vitest run')).toBe('npx:vitest');
    expect(extractCommandFamily('pnpm test')).toBe('pnpm:test');
    expect(extractCommandFamily('cargo test --lib')).toBe('cargo');
    expect(extractCommandFamily('pytest tests/unit')).toBe('pytest');
    expect(extractCommandFamily('python -m pytest')).toBe('python:pytest');
    expect(extractCommandFamily('/usr/local/bin/npm test')).toBe('npm');
  });
});

describe('calculateSimilarity', () => {
  it('returns 1.0 for identical strings', () => {
    const error = 'TypeError: Cannot read property of undefined at line 42';
    expect(calculateSimilarity(error, error)).toBe(1.0);
  });

  it('returns high similarity (>0.75) for minor variations of the same error', () => {
    const errA =
      'Error: Cannot find module @modelcontextprotocol/sdk at Function.Module._resolveFilename';
    const errB =
      'Error: Cannot find module @modelcontextprotocol/sdk at Function.Module._resolveFilename in loader.js';
    const score = calculateSimilarity(errA, errB);
    expect(score).toBeGreaterThan(0.75);
    expect(score).toBeLessThanOrEqual(1.0);
  });

  it('returns low similarity (<0.5) for completely different error messages', () => {
    const errA = 'TypeError: Cannot read properties of undefined';
    const errB = 'ConnectionRefusedError: connect ECONNREFUSED 127.0.0.1:5432';
    const score = calculateSimilarity(errA, errB);
    expect(score).toBeLessThan(0.5);
  });
});

describe('computeRecordAge', () => {
  it('formats human readable age', () => {
    const now = new Date('2026-09-10T12:00:00.000Z');
    const created10mAgo = new Date('2026-09-10T11:50:00.000Z').toISOString();
    const created2hAgo = new Date('2026-09-10T10:00:00.000Z').toISOString();
    const created5dAgo = new Date('2026-09-05T12:00:00.000Z').toISOString();

    expect(computeRecordAge(created10mAgo, now)).toBe('10m ago');
    expect(computeRecordAge(created2hAgo, now)).toBe('2h ago');
    expect(computeRecordAge(created5dAgo, now)).toBe('5d ago');
  });
});

describe('assessStaleness', () => {
  const baseRecord: MemoryRecord = {
    schemaVersion: 1,
    id: 'rec_1',
    createdAt: new Date().toISOString(),
    repositoryId: 'test',
    command: 'npm test',
    exitCode: 1,
    rawOutputRedacted: '',
    normalizedOutput: '',
    fingerprint: 'sha256:123',
    normalizerVersion: 1,
    fix: { commands: [], explanation: '', risk: 'low' },
    environment: { os: 'win32', node: 'v22', packageManager: 'npm', lockfileHashes: {} },
    verification: { status: 'passed', verifiedAt: null, method: 'dry_run', wilsonLowerBound: 0.9 },
    provenance: { author: 'dev', commit: null },
    supersedes: null,
    tags: [],
    poisoningFlag: null,
  };

  it('flags normalizer version drift', () => {
    const record = { ...baseRecord, normalizerVersion: 1 };
    const evaluation = assessStaleness(record, 2);
    expect(evaluation.isStale).toBe(true);
    expect(evaluation.staleReasons[0]).toContain('Normalizer version 1 superseded');
  });

  it('flags failed verification status', () => {
    const record: MemoryRecord = {
      ...baseRecord,
      verification: { ...baseRecord.verification, status: 'failed' },
    };
    const evaluation = assessStaleness(record, 1);
    expect(evaluation.isStale).toBe(true);
    expect(evaluation.staleReasons).toContain('Latest verification failed for this fix');
  });

  it('returns clean freshness for up-to-date verified record', () => {
    const evaluation = assessStaleness(baseRecord, 1);
    expect(evaluation.isStale).toBe(false);
    expect(evaluation.staleReasons.length).toBe(0);
  });

  it('does not inflate similarity for distinct single-character or zero-token strings', () => {
    expect(calculateTokenJaccard('x', 'y')).toBe(0.0);
    expect(calculateSimilarity('x', 'y')).toBe(0.0);
    expect(calculateTokenJaccard('', '')).toBe(1.0);
    expect(calculateTokenJaccard('x', 'x')).toBe(1.0);
  });

  it('returns unknown age and flags staleness for invalid createdAt or reference date', () => {
    const invalidNow = new Date('not-a-valid-date');
    expect(computeRecordAge('not-a-timestamp')).toBe('unknown');
    expect(computeRecordAge(baseRecord.createdAt, invalidNow)).toBe('unknown');

    const invalidRecord = { ...baseRecord, createdAt: 'not-a-timestamp' };
    const evalMatch = assessStaleness(invalidRecord, 1);
    expect(evalMatch.isStale).toBe(true);
    expect(evalMatch.staleReasons).toContain('Record has invalid createdAt timestamp');

    const evalInvalidNow = assessStaleness(baseRecord, 1, invalidNow);
    expect(evalInvalidNow.isStale).toBe(true);
    expect(evalInvalidNow.staleReasons).toContain('Invalid reference date for TTL freshness check');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'staleness-invalid-ts-'));
    try {
      const evalStale = checkRecordStaleness(invalidRecord, tmpDir, 1);
      expect(evalStale.isStale).toBe(true);
      expect(evalStale.staleReasons).toContain('Record has invalid createdAt timestamp');

      const evalStaleNow = checkRecordStaleness(baseRecord, tmpDir, 1, invalidNow);
      expect(evalStaleNow.isStale).toBe(true);
      expect(evalStaleNow.staleReasons).toContain('Invalid reference date for TTL freshness check');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('evaluates deterministic 90-day TTL and lockfile hash drift in checkRecordStaleness', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'staleness-ttl-lock-'));
    try {
      const lockPath = path.join(tmpDir, 'package-lock.json');
      fs.writeFileSync(lockPath, '{"lockfileVersion":3,"name":"a"}', 'utf8');
      const hashes = getLockfileHashes(tmpDir);

      const now = new Date('2026-12-01T00:00:00.000Z');
      const created89d = new Date(now.getTime() - 89 * 24 * 60 * 60 * 1000).toISOString();
      const created91d = new Date(now.getTime() - 91 * 24 * 60 * 60 * 1000).toISOString();

      const freshRecord: MemoryRecord = {
        ...baseRecord,
        createdAt: created89d,
        environment: { ...baseRecord.environment, lockfileHashes: hashes },
      };
      expect(checkRecordStaleness(freshRecord, tmpDir, 1, now).isStale).toBe(false);

      const expiredRecord: MemoryRecord = { ...freshRecord, createdAt: created91d };
      const ttlRes = checkRecordStaleness(expiredRecord, tmpDir, 1, now);
      expect(ttlRes.isStale).toBe(true);
      expect(ttlRes.staleReasons).toContain('Record exceeds 90-day TTL freshness threshold');

      // Mutate lockfile -> drift detected
      fs.writeFileSync(lockPath, '{"lockfileVersion":3,"name":"b"}', 'utf8');
      const driftRes = checkRecordStaleness(freshRecord, tmpDir, 1, now);
      expect(driftRes.isStale).toBe(true);
      expect(driftRes.staleReasons).toContain(
        'Lockfile package-lock.json has changed since record was created',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
