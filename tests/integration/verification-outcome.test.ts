// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Integration tests for the record_verification_outcome MCP tool (Phase 1 / F-01 + C-01).
 *
 * Tests the full path: MemoryService → VerificationEventStore → stats output
 *
 * 1. Record a failure → get recordId
 * 2. Call recordVerificationOutcome with passed → verify summary
 * 3. Replay same attemptId → idempotent response
 * 4. Replay with conflicting outcome → conflict_rejected
 * 5. Call list_memory_stats → successfulVerificationsCount=1, failedVerificationsCount=0
 * 6. Call find_fix on same failure → verificationSummary populated
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { MemoryService } from '../../src/core/memoryService.js';

describe('record_verification_outcome — integration', () => {
  let tmpDir: string;
  let memoryDir: string;
  let service: MemoryService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comemor-vevent-int-'));
    memoryDir = path.join(tmpDir, '.agent-memory');
    fs.mkdirSync(memoryDir, { recursive: true });

    service = new MemoryService({
      memoryDir,
      repositoryId: 'integration-test-repo',
    });
  });

  afterEach(() => {
    try {
      service.close();
    } catch {
      // already closed in some tests
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1-6: full end-to-end verification outcome flow', async () => {
    // Step 1: Record a failure
    const failure = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'TypeError: Cannot read property "foo" of undefined\n  at index.ts:42',
      fixCommands: ['npm install', 'npm test'],
      explanation: 'Missing dependency — install first',
      risk: 'low',
      tags: ['typescript'],
    });

    expect(failure.id).toMatch(/^rec_/);
    const recordId = failure.id;

    // ---- Step 2: Record a passed verification outcome ----
    const result1 = await service.recordVerificationOutcome({
      recordId,
      attemptId: 'attempt-001',
      outcome: 'passed',
      method: 'human_confirmed',
      evidenceRef: 'ci-run-12345',
      note: 'User confirmed fix worked on first try',
    });

    expect(result1.status).toBe('recorded');
    expect(result1.eventId).toBeTruthy();
    expect(result1.summary.attemptCount).toBe(1);
    expect(result1.summary.successCount).toBe(1);
    expect(result1.summary.failureCount).toBe(0);
    expect(result1.summary.latestOutcome).toBe('passed');
    expect(result1.summary.latestMethod).toBe('human_confirmed');
    expect(result1.summary.wilsonLowerBound).not.toBeNull();

    // ---- Step 3: Replay same attemptId (idempotent) ----
    const result2 = await service.recordVerificationOutcome({
      recordId,
      attemptId: 'attempt-001', // same attemptId
      outcome: 'passed',
      method: 'human_confirmed',
    });

    expect(result2.status).toBe('duplicate_idempotent');
    // Count must NOT have been incremented
    expect(result2.summary.attemptCount).toBe(1);
    expect(result2.summary.successCount).toBe(1);

    // ---- Step 4: Conflicting replay → rejected ----
    const result3 = await service.recordVerificationOutcome({
      recordId,
      attemptId: 'attempt-001', // same attemptId
      outcome: 'failed', // different outcome → conflict
      method: 'host_reported',
    });

    expect(result3.status).toBe('conflict_rejected');
    // Summary should still reflect only the original passed event
    expect(result3.summary.successCount).toBe(1);
    expect(result3.summary.failureCount).toBe(0);

    // ---- Step 5: list_memory_stats ----
    const stats = service.getStats();
    expect(stats.totalRecords).toBe(1);
    expect(stats.successfulVerificationsCount).toBe(1);
    expect(stats.failedVerificationsCount).toBe(0);
    expect(stats.unverifiedRecordsCount).toBe(0);
    // Deprecated alias must equal successfulVerificationsCount
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    expect(stats.verifiedFixesCount).toBe(stats.successfulVerificationsCount);

    // ---- Step 6: find_fix → verificationSummary populated ----
    const findResult = await service.findFix({
      command: 'npm test',
      output: 'TypeError: Cannot read property "foo" of undefined\n  at index.ts:42',
    });

    expect(findResult.matches.length).toBeGreaterThan(0);
    const match = findResult.matches[0]!;
    expect(match.id).toBe(recordId);
    // verificationSummary should be populated from the event store
    expect(match.verificationSummary).not.toBeNull();
    expect(match.verificationSummary!.successCount).toBe(1);
    expect(match.verificationSummary!.wilsonLowerBound).not.toBeNull();
    // Top-level verificationStatus, wilsonLowerBound, and envelope trust_score must reflect the event store
    expect(match.verificationStatus).toBe('passed');
    expect(match.wilsonLowerBound).toBe(match.verificationSummary!.wilsonLowerBound);
    const expectedProvenanceTrust = Number(
      (
        1.0 *
        (match.provenance.commit ? 1 : 0.85) *
        (match.isQuarantined ? 0.5 : 1) *
        (0.5 + 0.5 * match.verificationSummary!.wilsonLowerBound!)
      ).toFixed(4),
    );
    expect(match.sanitizationEnvelope).toContain(
      `trust_score="${String(expectedProvenanceTrust)}"`,
    );
  });

  it('verify_fix does NOT set verification status to passed (stays policy-only)', async () => {
    const failure = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'Error: ECONNREFUSED at port 3000',
      fixCommands: ['npm run dev'],
      explanation: 'Start the server first',
      risk: 'low',
    });

    // Calling verify_fix with dryRun (policy check only)
    const verifyResult = await service.verifyFix({
      command: 'npm run dev',
      dryRun: true,
    });

    // verify_fix returns policy result only — never 'passed' as a verification outcome
    expect(['dry_run_allowed', 'dry_run_denied', 'pending_approval']).toContain(
      verifyResult.status,
    );

    // The record should still have zero verification events
    const stats = service.getStats();
    expect(stats.successfulVerificationsCount).toBe(0);
    expect(stats.unverifiedRecordsCount).toBe(1);

    // verify_fix does not update the record verification status
    const findResult = await service.findFix({
      command: 'npm test',
      output: 'Error: ECONNREFUSED at port 3000',
    });
    expect(findResult.matches.length).toBeGreaterThan(0);
    const match = findResult.matches[0]!;
    // No events recorded — summary must be null
    expect(match.verificationSummary).toBeNull();
    // Legacy field still 'unknown' (not modified by verify_fix)
    expect(match.verificationStatus).toBe('unknown');
    expect(failure.id).toBeTruthy();
  });

  it('records with only failed events do not count as successfulVerifications', async () => {
    const r1 = await service.recordFailure({
      command: 'cargo build',
      exitCode: 1,
      output: 'error[E0308]: mismatched types at lib.rs:10',
      fixCommands: ['cargo fix --allow-dirty'],
      explanation: 'Type mismatch',
      risk: 'low',
    });

    // Record only a failed outcome
    await service.recordVerificationOutcome({
      recordId: r1.id,
      attemptId: 'fail-only-attempt',
      outcome: 'failed',
      method: 'host_reported',
    });

    const stats = service.getStats();
    expect(stats.successfulVerificationsCount).toBe(0);
    expect(stats.failedVerificationsCount).toBe(1);
    // deprecated alias must NOT count failed-only
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    expect(stats.verifiedFixesCount).toBe(0);
  });

  it('verification events file survives service restart', async () => {
    // Use a dedicated tmpDir so this test owns its own lifecycle
    const restartTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comemor-restart-'));
    const restartMemoryDir = path.join(restartTmpDir, '.agent-memory');
    fs.mkdirSync(restartMemoryDir, { recursive: true });

    // First service instance
    const svc1 = new MemoryService({
      memoryDir: restartMemoryDir,
      repositoryId: 'restart-test-repo',
    });

    try {
      const failure = await svc1.recordFailure({
        command: 'go test ./...',
        exitCode: 1,
        output: 'FAIL: TestBar undefined: bar',
        fixCommands: ['go mod tidy'],
        explanation: 'Missing module dependency',
        risk: 'low',
      });

      await svc1.recordVerificationOutcome({
        recordId: failure.id,
        attemptId: 'persist-attempt',
        outcome: 'passed',
        method: 'human_confirmed',
      });
    } finally {
      svc1.close();
    }

    // Restart with fresh service instance reading same files
    const svc2 = new MemoryService({
      memoryDir: restartMemoryDir,
      repositoryId: 'restart-test-repo',
    });

    try {
      const stats = svc2.getStats();
      // Events should survive restart — the JSONL file is the source of truth
      expect(stats.successfulVerificationsCount).toBe(1);
    } finally {
      svc2.close();
      fs.rmSync(restartTmpDir, { recursive: true, force: true });
    }
  });

  it('verification-events.jsonl is created in memoryDir', () => {
    const eventsPath = path.join(memoryDir, 'verification-events.jsonl');
    expect(fs.existsSync(eventsPath)).toBe(true);
  });

  it('find_fix exact match uses event-store Wilson score for trust scoring (passed, failed, and no-events fallback)', async () => {
    const computeExpectedExactTrust = (
      commit: string | null,
      isQuarantined: boolean,
      wilson: number | null,
    ): number => {
      let trust = 1.0;
      if (!commit) trust *= 0.85;
      if (isQuarantined) trust *= 0.5;
      if (wilson !== null) {
        trust *= 0.5 + 0.5 * wilson;
      }
      return Math.max(0, Math.min(1, Number(trust.toFixed(4))));
    };

    const unverifiedRec = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'SyntaxError: Unexpected token } in unverified-case.ts:12',
      fixCommands: ['npm run lint:fix'],
      explanation: 'Fix syntax error',
      risk: 'low',
    });

    const passedRec = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'SyntaxError: Unexpected token ) in passed-case.ts:18',
      fixCommands: ['npm run lint:fix'],
      explanation: 'Fix syntax error',
      risk: 'low',
    });

    const failedRec = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'SyntaxError: Unexpected token ; in failed-case.ts:24',
      fixCommands: ['npm run lint:fix'],
      explanation: 'Fix syntax error',
      risk: 'low',
    });

    await service.recordVerificationOutcome({
      recordId: passedRec.id,
      attemptId: 'exact-pass-1',
      outcome: 'passed',
      method: 'human_confirmed',
    });

    await service.recordVerificationOutcome({
      recordId: failedRec.id,
      attemptId: 'exact-fail-1',
      outcome: 'failed',
      method: 'host_reported',
    });

    const unverifiedRes = await service.findFix({
      command: 'npm test',
      output: 'SyntaxError: Unexpected token } in unverified-case.ts:12',
    });
    const passedRes = await service.findFix({
      command: 'npm test',
      output: 'SyntaxError: Unexpected token ) in passed-case.ts:18',
    });
    const failedRes = await service.findFix({
      command: 'npm test',
      output: 'SyntaxError: Unexpected token ; in failed-case.ts:24',
    });

    const unverifiedMatch = unverifiedRes.matches[0]!;
    const passedMatch = passedRes.matches[0]!;
    const failedMatch = failedRes.matches[0]!;

    // 1. No verification events: preserves legacy fallback
    expect(unverifiedMatch.id).toBe(unverifiedRec.id);
    expect(unverifiedMatch.verificationSummary).toBeNull();
    expect(unverifiedMatch.verificationStatus).toBe('unknown');
    expect(unverifiedMatch.wilsonLowerBound).toBeNull();
    expect(unverifiedMatch.score).toBe(
      computeExpectedExactTrust(
        unverifiedMatch.provenance.commit,
        unverifiedMatch.isQuarantined,
        null,
      ),
    );

    // 2. Passed verification outcome: reflects event-store Wilson score
    expect(passedMatch.id).toBe(passedRec.id);
    expect(passedMatch.verificationStatus).toBe('passed');
    expect(passedMatch.wilsonLowerBound).toBe(passedMatch.verificationSummary!.wilsonLowerBound);
    expect(passedMatch.wilsonLowerBound!).toBeGreaterThan(0);
    expect(passedMatch.score).toBe(
      computeExpectedExactTrust(
        passedMatch.provenance.commit,
        passedMatch.isQuarantined,
        passedMatch.wilsonLowerBound,
      ),
    );

    // 3. Failed verification outcome: wilsonLowerBound = 0 lowers trust score to 0.5x
    expect(failedMatch.id).toBe(failedRec.id);
    expect(failedMatch.verificationStatus).toBe('failed');
    expect(failedMatch.wilsonLowerBound).toBe(0);
    expect(failedMatch.score).toBe(
      computeExpectedExactTrust(failedMatch.provenance.commit, failedMatch.isQuarantined, 0),
    );

    expect(unverifiedMatch.score).toBeGreaterThan(passedMatch.score);
    expect(passedMatch.score).toBeGreaterThan(failedMatch.score);
  });

  it('find_fix ranks fuzzy candidates by event-store Wilson score and surfaces verificationStatus', async () => {
    const failedRec = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'ReferenceError: widgetConfigAlpha is not defined at app.ts:10',
      fixCommands: ['npm run build'],
      explanation: 'Rebuild stale dist',
      risk: 'low',
    });

    const passedRec = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'ReferenceError: widgetConfigBeta is not defined at app.ts:10',
      fixCommands: ['npm run generate'],
      explanation: 'Regenerate config',
      risk: 'low',
    });

    await service.recordVerificationOutcome({
      recordId: failedRec.id,
      attemptId: 'fuzzy-fail-1',
      outcome: 'failed',
      method: 'host_reported',
    });

    await service.recordVerificationOutcome({
      recordId: passedRec.id,
      attemptId: 'fuzzy-pass-1',
      outcome: 'passed',
      method: 'human_confirmed',
    });

    const findResult = await service.findFix({
      command: 'npm test',
      output: 'ReferenceError: widgetConfigGamma is not defined at app.ts:10',
      threshold: 0.3,
      limit: 5,
    });

    expect(findResult.matches.length).toBe(2);
    const [first, second] = findResult.matches;
    expect(first!.id).toBe(passedRec.id);
    expect(first!.verificationStatus).toBe('passed');
    expect(first!.wilsonLowerBound).toBe(first!.verificationSummary!.wilsonLowerBound);
    expect(first!.wilsonLowerBound!).toBeGreaterThan(0);

    const expectedFirstEnvelopeTrust = Number(
      (
        first!.similarityScore *
        (first!.provenance.commit ? 1 : 0.85) *
        (first!.isQuarantined ? 0.5 : 1) *
        (0.5 + 0.5 * first!.verificationSummary!.wilsonLowerBound!)
      ).toFixed(4),
    );
    expect(first!.sanitizationEnvelope).toContain(
      `trust_score="${String(expectedFirstEnvelopeTrust)}"`,
    );

    expect(second!.id).toBe(failedRec.id);
    expect(second!.verificationStatus).toBe('failed');
    expect(second!.wilsonLowerBound).toBe(0);
    expect(first!.score).toBeGreaterThan(second!.score);
  });

  it('find_fix ranks fuzzy candidates by aggregate Wilson confidence across multiple attempts (8/10 vs 2/10)', async () => {
    const lowConfidenceRec = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'TypeError: serviceAdapterMxyz is not a function at runner.ts:55',
      fixCommands: ['npm run build'],
      explanation: 'Rebuild adapter',
      risk: 'low',
    });

    const highConfidenceRec = await service.recordFailure({
      command: 'npm test',
      exitCode: 1,
      output: 'TypeError: serviceAdapterPqrs is not a function at runner.ts:55',
      fixCommands: ['npm run codegen'],
      explanation: 'Regenerate adapter bindings',
      risk: 'low',
    });

    // 2 passed, 8 failed
    for (let i = 0; i < 10; i++) {
      await service.recordVerificationOutcome({
        recordId: lowConfidenceRec.id,
        attemptId: `low-conf-${String(i)}`,
        outcome: i < 2 ? 'passed' : 'failed',
        method: 'host_reported',
      });
    }

    // 8 passed, 2 failed
    for (let i = 0; i < 10; i++) {
      await service.recordVerificationOutcome({
        recordId: highConfidenceRec.id,
        attemptId: `high-conf-${String(i)}`,
        outcome: i < 8 ? 'passed' : 'failed',
        method: 'host_reported',
      });
    }

    const findResult = await service.findFix({
      command: 'npm test',
      output: 'TypeError: serviceAdapterWuvw is not a function at runner.ts:55',
      threshold: 0.3,
      limit: 5,
    });

    expect(findResult.matches.length).toBe(2);
    const [first, second] = findResult.matches;

    expect(first!.id).toBe(highConfidenceRec.id);
    expect(first!.verificationSummary!.attemptCount).toBe(10);
    expect(first!.verificationSummary!.successCount).toBe(8);
    expect(first!.verificationSummary!.failureCount).toBe(2);
    expect(first!.wilsonLowerBound).toBe(first!.verificationSummary!.wilsonLowerBound);

    expect(second!.id).toBe(lowConfidenceRec.id);
    expect(second!.verificationSummary!.attemptCount).toBe(10);
    expect(second!.verificationSummary!.successCount).toBe(2);
    expect(second!.verificationSummary!.failureCount).toBe(8);
    expect(second!.wilsonLowerBound).toBe(second!.verificationSummary!.wilsonLowerBound);

    expect(first!.similarityScore).toBe(second!.similarityScore);
    expect(first!.wilsonLowerBound!).toBeGreaterThan(second!.wilsonLowerBound!);
    expect(first!.score).toBeGreaterThan(second!.score);

    const expectedEnvelopeTrust = Number(
      (
        first!.similarityScore *
        (first!.provenance.commit ? 1 : 0.85) *
        (first!.isQuarantined ? 0.5 : 1) *
        (0.5 + 0.5 * first!.verificationSummary!.wilsonLowerBound!)
      ).toFixed(4),
    );
    expect(first!.sanitizationEnvelope).toContain(`trust_score="${String(expectedEnvelopeTrust)}"`);
  });
});
