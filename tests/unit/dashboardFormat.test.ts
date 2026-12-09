// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { describe, it, expect } from 'vitest';
import {
  formatGitBranch,
  formatWilsonConfidence,
} from '../../dashboard/frontend/src/lib/format.js';

describe('dashboard format helpers: Git branch & Wilson confidence', () => {
  describe('formatGitBranch', () => {
    it('surfaces standard branch names from provenance.branch or gitBranch fallback', () => {
      expect(formatGitBranch({ branch: 'feat/auth-fix' })).toEqual({
        label: 'feat/auth-fix',
        rawBranch: 'feat/auth-fix',
        isDetached: false,
        isMissing: false,
      });

      expect(formatGitBranch({ gitBranch: 'main' })).toEqual({
        label: 'main',
        rawBranch: 'main',
        isDetached: false,
        isMissing: false,
      });

      expect(formatGitBranch({ branch: '', gitBranch: 'main' })).toEqual({
        label: 'main',
        rawBranch: 'main',
        isDetached: false,
        isMissing: false,
      });

      expect(formatGitBranch({ branch: '   ', gitBranch: 'main' })).toEqual({
        label: 'main',
        rawBranch: 'main',
        isDetached: false,
        isMissing: false,
      });
    });

    it('surfaces detached HEAD explicitly', () => {
      expect(formatGitBranch({ branch: 'HEAD' })).toEqual({
        label: 'HEAD (detached)',
        rawBranch: 'HEAD',
        isDetached: true,
        isMissing: false,
      });
    });

    it('gracefully handles missing, empty, or non-git provenance', () => {
      expect(formatGitBranch(undefined)).toEqual({
        label: 'No branch',
        rawBranch: null,
        isDetached: false,
        isMissing: true,
      });
      expect(formatGitBranch(null)).toEqual({
        label: 'No branch',
        rawBranch: null,
        isDetached: false,
        isMissing: true,
      });
      expect(formatGitBranch({ branch: '   ' })).toEqual({
        label: 'No branch',
        rawBranch: null,
        isDetached: false,
        isMissing: true,
      });
    });
  });

  describe('formatWilsonConfidence', () => {
    it('explains zero-outcome state without fabricating 0%', () => {
      expect(formatWilsonConfidence(null, 0, 0)).toEqual({
        percent: '—',
        context: 'No outcomes yet',
        hasData: false,
        isSparse: false,
      });
      expect(formatWilsonConfidence(undefined)).toEqual({
        percent: '—',
        context: 'No outcomes yet',
        hasData: false,
        isSparse: false,
      });
    });

    it('flags sparse sample sizes (< 5 attempts) alongside the Wilson score', () => {
      expect(formatWilsonConfidence(0.2065, 1, 1)).toEqual({
        percent: '20.6%',
        context: '1/1 (sparse)',
        hasData: true,
        isSparse: true,
      });
    });

    it('displays pass ratio for >= 5 attempts', () => {
      expect(formatWilsonConfidence(0.4902, 10, 8)).toEqual({
        percent: '49.0%',
        context: '8/10 passed',
        hasData: true,
        isSparse: false,
      });
    });
  });
});
