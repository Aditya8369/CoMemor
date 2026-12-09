// SPDX-FileCopyrightText: 2026 Prasanna Sai S
//
// SPDX-License-Identifier: GPL-3.0-only

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FullMemoryRecord } from '../types.js';

/**
 * Shared "open a record in the detail drawer" behaviour used by Records, Diagnostics and Security.
 * Fetching stays in App (GET /api/records/:id); this hook only owns the UI state around it.
 */
export function useRecordInspector(
  onFetchDetail: (id: string) => Promise<FullMemoryRecord | null>,
) {
  const [record, setRecord] = useState<FullMemoryRecord | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchRef = useRef(onFetchDetail);
  useEffect(() => {
    fetchRef.current = onFetchDetail;
  }, [onFetchDetail]);

  const inspect = useCallback(async (id: string) => {
    setOpeningId(id);
    setError(null);
    try {
      const full = await fetchRef.current(id);
      if (full) setRecord(full);
      else
        setError(`Could not load record ${id}. Check that the bridge is running, then try again.`);
    } finally {
      setOpeningId(null);
    }
  }, []);

  const close = useCallback(() => setRecord(null), []);
  const clearError = useCallback(() => setError(null), []);

  return { record, openingId, error, inspect, close, clearError };
}
