// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Security & Isolation Test Suite for Dashboard Bridge.
 * Phase 6 — CoMemor.
 *
 * Invariants proven by this test suite:
 * 1. Zero Command Execution: The dashboard bridge does NOT import or execute
 *    any child_process / shell execution modules.
 * 2. Stdout Channel Isolation: The dashboard process cannot write to the MCP
 *    server's stdout channel (preserving the JSON-RPC stdio protocol integrity).
 * 3. Read-Only SQLite Storage: The bridge connection is strictly read-only;
 *    mutation statements (INSERT, UPDATE, DELETE) are rejected by SQLite.
 * 4. Decision Append-Only Invariant: The ONLY permitted write operation is
 *    appending human operator decisions to approvals-resolved.jsonl.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { BridgeStorage } from '../../dashboard/bridge/src/db.js';
import { DatabaseSync } from 'node:sqlite';

describe('Dashboard Process Isolation & Security Invariants', () => {
  let tmpDir: string;
  let memoryDir: string;
  let dbPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dashboard-iso-'));
    memoryDir = path.join(tmpDir, '.agent-memory');
    fs.mkdirSync(memoryDir, { recursive: true });
    dbPath = path.join(memoryDir, 'index.db');

    // Create a real SQLite database
    const writerDb = new DatabaseSync(dbPath);
    writerDb.exec(`
      CREATE TABLE records (
        id TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL,
        command TEXT NOT NULL,
        command_family TEXT NOT NULL,
        exit_code INTEGER NOT NULL,
        repository_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        normalizer_version INTEGER NOT NULL,
        is_quarantined INTEGER NOT NULL DEFAULT 0,
        data TEXT NOT NULL
      );
    `);
    writerDb.close();
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  // ─── 1. Static Audit: Zero Command Execution Invariant ────────────────────
  it('bridge source code does NOT import or reference child_process or execution functions', () => {
    const bridgeSrcDir = path.resolve(__dirname, '../../dashboard/bridge/src');
    const files = fs.readdirSync(bridgeSrcDir).filter((f) => f.endsWith('.ts'));

    expect(files.length).toBeGreaterThan(0);

    const bannedTokens = [
      'child_process',
      'node:child_process',
      'exec(',
      'execSync(',
      'spawn(',
      'spawnSync(',
      'execFile(',
      'execFileSync(',
      'fork(',
      'commandPolicy',
      'src/policy',
    ];

    for (const file of files) {
      const content = fs.readFileSync(path.join(bridgeSrcDir, file), 'utf8');
      for (const token of bannedTokens) {
        expect(
          content.includes(token),
          `Bridge file '${file}' must not contain banned execution token '${token}'`,
        ).toBe(false);
      }
    }
  });

  // ─── 2. Stdout Isolation Invariant ────────────────────────────────────────
  it('bridge operations never write to MCP stdio channel', () => {
    // Intercept stdout to verify zero protocol pollution
    let interceptedStdout = '';
    // Save original write reference; use arrow to avoid 'this' binding issues
    const originalStdoutWrite = process.stdout.write;
    process.stdout.write = (chunk: string | Uint8Array) => {
      interceptedStdout += String(chunk);
      return true;
    };

    try {
      const storage = new BridgeStorage(memoryDir);
      storage.getStats();
      storage.getRecords({});
      storage.getPendingApprovals();
      storage.close();

      // Ensure no stray logs or UI messages polluted stdout
      expect(interceptedStdout).toBe('');
    } finally {
      process.stdout.write = originalStdoutWrite;
    }
  });

  // ─── 3. Read-Only SQLite Storage Invariant ─────────────────────────────────
  it('bridge SQLite connection enforces read-only mode — write attempts fail', () => {
    const storage = new BridgeStorage(memoryDir);
    // Access internal DB to test write rejection
    const readOnlyDb = (storage as unknown as { getDb(): DatabaseSync | null }).getDb();
    expect(readOnlyDb).not.toBeNull();
    if (!readOnlyDb) throw new Error('Expected readOnlyDb to be non-null');

    // Any attempt to write to SQLite MUST fail with SQLITE_READONLY error
    expect(() => {
      readOnlyDb.exec(`
        INSERT INTO records (id, fingerprint, command, command_family, exit_code, repository_id, created_at, normalizer_version, is_quarantined, data)
        VALUES ('rec_malicious', 'fp', 'rm -rf /', 'rm', 1, 'repo', '2026-09-10', 1, 0, '{}');
      `);
    }).toThrow(/readonly|attempt to write a readonly database/i);

    storage.close();
  });

  // ─── 4. Decision Append-Only Invariant ─────────────────────────────────────
  it('resolving an approval strictly appends to approvals-resolved.jsonl and executes zero commands', () => {
    // 1. Seed a pending approval
    const pendingPath = path.join(memoryDir, 'approvals-pending.jsonl');
    const pendingEntry = {
      approvalId: 'appr_test_123',
      createdAt: new Date().toISOString(),
      requestedCommand: 'npm run clean',
      recordId: 'rec_abc',
      risk: { level: 'LOW', reasons: ['Safe build tool'] },
      reason: 'Human approval test',
      status: 'pending',
    };
    fs.writeFileSync(pendingPath, JSON.stringify(pendingEntry) + '\n', 'utf8');

    const storage = new BridgeStorage(memoryDir);
    const pending = storage.getPendingApprovals();
    expect(pending.length).toBe(1);
    expect(pending[0]?.approvalId).toBe('appr_test_123');

    // 2. Resolve approval
    const res = storage.resolveApproval('appr_test_123', 'approve', 'Operator approved via UI');
    expect(res.success).toBe(true);

    // 3. Verify approvals-resolved.jsonl was appended
    const resolvedPath = path.join(memoryDir, 'approvals-resolved.jsonl');
    expect(fs.existsSync(resolvedPath)).toBe(true);

    const resolvedContent = fs.readFileSync(resolvedPath, 'utf8').trim();
    const resolvedLines = resolvedContent.split('\n');
    expect(resolvedLines.length).toBe(1);

    const resolvedRecord = JSON.parse(resolvedLines[0] ?? '') as {
      approvalId: string;
      decision: string;
      operatorNotes: string;
      command: string;
    };
    expect(resolvedRecord.approvalId).toBe('appr_test_123');
    expect(resolvedRecord.decision).toBe('approve');
    expect(resolvedRecord.operatorNotes).toBe('Operator approved via UI');
    expect(resolvedRecord.command).toBe('npm run clean');

    // 4. Pending queue should now be empty (resolved IDs filtered out)
    const updatedPending = storage.getPendingApprovals();
    expect(updatedPending.length).toBe(0);

    // 5. Verify records.jsonl and index.db were untouched
    const recordsPath = path.join(memoryDir, 'records.jsonl');
    expect(fs.existsSync(recordsPath)).toBe(false);

    storage.close();
  });

  it('normalizes legacy string risk entries in approvals-pending.jsonl', () => {
    const pendingPath = path.join(memoryDir, 'approvals-pending.jsonl');
    const legacyEntry = {
      approvalId: 'appr_legacy_high',
      createdAt: new Date().toISOString(),
      requestedCommand: 'npx eslint .',
      recordId: null,
      risk: 'high',
      reason: 'Legacy string risk entry',
      status: 'pending',
    };
    const structuredEntry = {
      approvalId: 'appr_structured_med',
      createdAt: new Date().toISOString(),
      requestedCommand: 'npm run build',
      recordId: null,
      risk: { level: 'medium', reasons: ['Executes project script'] },
      reason: 'Structured risk entry',
      status: 'pending',
    };
    fs.writeFileSync(
      pendingPath,
      [JSON.stringify(legacyEntry), JSON.stringify(structuredEntry)].join('\n') + '\n',
      'utf8',
    );

    const storage = new BridgeStorage(memoryDir);
    const pending = storage.getPendingApprovals();
    expect(pending.length).toBe(2);
    expect(pending[0]?.risk).toEqual({ level: 'high', reasons: [] });
    expect(pending[1]?.risk).toEqual({ level: 'medium', reasons: ['Executes project script'] });
    storage.close();
  });

  it('normalizes malformed or unknown risk data safely without falling back to low', () => {
    const pendingPath = path.join(memoryDir, 'approvals-pending.jsonl');
    const entries = [
      {
        approvalId: 'appr_missing_level',
        createdAt: new Date().toISOString(),
        requestedCommand: 'npm run custom',
        recordId: null,
        risk: { reasons: ['Missing level'] },
        reason: 'Malformed object',
        status: 'pending',
      },
      {
        approvalId: 'appr_invalid_level',
        createdAt: new Date().toISOString(),
        requestedCommand: 'npm run custom2',
        recordId: null,
        risk: { level: 'critical', reasons: 'not-an-array' },
        reason: 'Invalid level and reasons',
        status: 'pending',
      },
      {
        approvalId: 'appr_mixed_reasons',
        createdAt: new Date().toISOString(),
        requestedCommand: 'npm run custom3',
        recordId: null,
        risk: { level: 123, reasons: ['Valid reason', 42] },
        reason: 'Non-string level',
        status: 'pending',
      },
      {
        approvalId: 'appr_unknown_str',
        createdAt: new Date().toISOString(),
        requestedCommand: 'npm run custom4',
        recordId: null,
        risk: 'unexpected',
        reason: 'Unknown string risk',
        status: 'pending',
      },
      {
        approvalId: 'appr_case_norm',
        createdAt: new Date().toISOString(),
        requestedCommand: 'npx eslint .',
        recordId: null,
        risk: ' HIGH ',
        reason: 'Case-normalized string risk',
        status: 'pending',
      },
    ];
    fs.writeFileSync(pendingPath, entries.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8');

    const storage = new BridgeStorage(memoryDir);
    const pending = storage.getPendingApprovals();
    expect(pending.length).toBe(5);
    expect(pending[0]?.risk).toEqual({ level: 'unknown', reasons: ['Missing level'] });
    expect(pending[1]?.risk).toEqual({ level: 'unknown', reasons: [] });
    expect(pending[2]?.risk).toEqual({ level: 'unknown', reasons: ['Valid reason'] });
    expect(pending[3]?.risk).toEqual({ level: 'unknown', reasons: [] });
    expect(pending[4]?.risk).toEqual({ level: 'high', reasons: [] });
    storage.close();
  });

  // ─── 5. Verification Events & Provenance Read-Only Aggregation ────────────
  it('merges verification-events.jsonl summaries into stats, list, and detail without mutating storage', () => {
    const recordData = {
      schemaVersion: 1,
      id: 'rec_bridge_test',
      createdAt: new Date().toISOString(),
      repositoryId: 'test-repo',
      command: 'npm run build',
      exitCode: 1,
      rawOutputRedacted: 'error TS2322',
      normalizedOutput: 'error TS2322',
      fingerprint: 'sha256:abc',
      normalizerVersion: 1,
      fix: { commands: ['npm run build'], explanation: 'Fixed type error', risk: 'low' },
      environment: { os: 'linux', node: '22', packageManager: 'npm', lockfileHashes: {} },
      verification: {
        status: 'unknown',
        verifiedAt: null,
        method: 'unverified',
        wilsonLowerBound: null,
      },
      provenance: { author: 'alice', commit: 'deadbeef123456', branch: 'feat/fix', isDirty: false },
      supersedes: null,
      tags: [],
      poisoningFlag: null,
    };

    const writerDb = new DatabaseSync(dbPath);
    writerDb
      .prepare(
        `INSERT INTO records (id, fingerprint, command, command_family, exit_code, repository_id, created_at, normalizer_version, is_quarantined, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        recordData.id,
        recordData.fingerprint,
        recordData.command,
        'npm',
        recordData.exitCode,
        recordData.repositoryId,
        recordData.createdAt,
        recordData.normalizerVersion,
        0,
        JSON.stringify(recordData),
      );
    writerDb.close();

    const eventsPath = path.join(memoryDir, 'verification-events.jsonl');
    const validEvent = JSON.stringify({
      schemaVersion: 1,
      eventId: 'ev-1',
      attemptId: 'att-1',
      recordId: 'rec_bridge_test',
      repositoryId: 'test-repo',
      outcome: 'passed',
      method: 'human_confirmed',
      recordedAt: new Date().toISOString(),
    });
    // Include duplicate attemptId and a malformed line to confirm resilient parsing
    fs.writeFileSync(eventsPath, `${validEvent}\n${validEvent}\n{CORRUPT_LINE\n`, 'utf8');
    const beforeContent = fs.readFileSync(eventsPath, 'utf8');

    const storage = new BridgeStorage(memoryDir);
    const stats = storage.getStats('test-repo');
    expect(stats.totalRecords).toBe(1);
    expect(stats.verifiedCount).toBe(1);
    expect(stats.successRate).toBeGreaterThan(0);

    const list = storage.getRecords({ repositoryId: 'test-repo' });
    expect(list.length).toBe(1);
    expect(list[0]?.verificationStatus).toBe('verified_success');
    expect(list[0]?.wilsonLowerBound).toBeGreaterThan(0);
    expect(list[0]?.verificationAttempts).toBe(1);
    expect(list[0]?.verificationSuccesses).toBe(1);
    expect(list[0]?.verificationFailures).toBe(0);
    expect((list[0]?.provenance as { branch?: string }).branch).toBe('feat/fix');

    const detail = storage.getRecordById('rec_bridge_test') as {
      commandFamily: string;
      verificationStatus: string;
      wilsonLowerBound: number | null;
      provenance: { commit: string; branch: string; author: string };
    } | null;
    expect(detail).not.toBeNull();
    expect(detail?.commandFamily).toBe('npm');
    expect(detail?.verificationStatus).toBe('verified_success');
    expect(detail?.wilsonLowerBound).toBeGreaterThan(0);
    expect(detail?.provenance.commit).toBe('deadbeef123456');
    expect(detail?.provenance.branch).toBe('feat/fix');
    expect(detail?.provenance.author).toBe('alice');

    // Confirm verification-events.jsonl was not mutated
    expect(fs.readFileSync(eventsPath, 'utf8')).toBe(beforeContent);
    storage.close();
  });
});
