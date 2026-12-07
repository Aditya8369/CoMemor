# Operations Guide

## stdout / stderr Behavior

### Invariant
`stdout` carries **JSON-RPC 2.0 framing only**. Writing any non-JSON-RPC bytes to `stdout` will corrupt the MCP session and cause the host to disconnect or crash.

### Where logs and UI go
| Destination | Content | Format |
|---|---|---|
| **`stderr` (default CLI run)** | TTY startup banner + interactive slash-command REPL, or non-TTY single-line status (`CoMemor v1.1.5 ...`) | Human-readable terminal text |
| **`stderr` (`--verbose` / `COMEMOR_VERBOSE=1`)** | Startup banner/summary + structured application logs + child dashboard logs + Node SQLite notice | Pino JSON lines + text |
| **`.agent-memory/logs.jsonl`** | Always captures structured application logs regardless of `--verbose` (used by Dashboard Live Feed) | JSON lines |

### Log schema (each line in `.agent-memory/logs.jsonl`)
```json
{
  "level": 30,
  "time": "2026-12-06T08:00:00.000Z",
  "event": "record_failure_success",
  "id": "rec_a1b2c3d4e5f6",
  "fingerprint": "sha256:abcdef...",
  "msg": "Recorded failure rec_a1b2c3d4e5f6"
}
```

Common `event` values: `service_initialized`, `server_started`, `record_failure_success`, `find_fix_complete`, `verify_fix_start`, `verify_fix_complete`, `verification_outcome_recorded`, `jsonl_corrupted_line`, `server_shutdown`.

---

## Corrupted JSONL Recovery

A corrupted JSONL line (truncated write, disk full, process killed mid-write) causes
`readAll()` to preserve a `{ corruptedLineHash, raw }` placeholder entry, emit a `jsonl_corrupted_line` warning, and record the corrupted count in `.agent-memory/reconciliation.json`.

### Symptoms
- Dashboard Overview shows `corruptedLines > 0` in reconciliation status.
- Logs in `.agent-memory/logs.jsonl` contain `"event":"jsonl_corrupted_line"`.

### Recovery steps

1. **Back up and clean `.agent-memory/records.jsonl`** (remove only truncated/invalid trailing JSON lines):
   ```bash
   cp .agent-memory/records.jsonl .agent-memory/records.jsonl.bak
   node -e "
     const fs = require('fs');
     const lines = fs.readFileSync('.agent-memory/records.jsonl','utf8').split(/\r?\n/).filter(Boolean);
     const good = lines.filter(l => { try { JSON.parse(l); return true; } catch { return false; } });
     fs.writeFileSync('.agent-memory/records.jsonl', good.join('\n') + '\n');
     console.log('Kept', good.length, 'of', lines.length, 'lines');
   "
   ```

2. **Rebuild the SQLite index** (the index is a rebuildable secondary cache — source of truth is JSONL):
   ```bash
   rm .agent-memory/index.db*
   # Restart CoMemor — it rebuilds the index automatically from records.jsonl
   ```

3. **Verify**:
   Call `list_memory_stats` (or inspect Overview in the dashboard) and confirm `corruptedLines` is `0` and the record count matches.

### Prevention
- Always append through CoMemor's `JsonlStorage.append()` (`proper-lockfile` cross-process advisory lock) — never hand-edit `records.jsonl` while processes are running.
- Set `AGENT_MEMORY_DIR` to a journalled local filesystem (ext4, APFS, NTFS).
- Avoid `SIGKILL` (`kill -9`) during active writes.

---

## Dashboard Bridge Isolation & Lifecycle

When launched automatically by `npx comemor` (default on `127.0.0.1:4321`, or next available port if `4321` is occupied) or standalone via `npx comemor-dashboard`, the `dashboard-bridge` process:
- Runs as a separate Node child process (`shell: false`), never sharing `stdin`/`stdout` with the MCP server.
- Opens `.agent-memory/index.db` in **read-only mode** (`readOnly: true`).
- Contains zero `child_process`, `exec`, or `spawn` imports (enforced by `tests/security/dashboard-isolation.test.ts`).
- Binds strictly to `127.0.0.1` — never `0.0.0.0`.
- Reuses an already-running dashboard serving the same `AGENT_MEMORY_DIR` via `.agent-memory/dashboard.json`, `GET /api/health`, and entry JS asset MIME verification (skipping reuse if a stale pre-rebuild bridge fails to serve JavaScript modules).
- Writes only to `.agent-memory/approvals-resolved.jsonl` for operator review decisions.

---

## Graceful Shutdown

CoMemor handles `SIGINT`, `SIGTERM`, POSIX `SIGHUP`, and non-TTY `stdin` EOF (`STDIN_EOF`):
1. Stops any owned dashboard child process via IPC `shutdown` (cleaning up `.agent-memory/dashboard.json`), while leaving shared dashboards alive if opened by another client.
2. Closes the MCP server transport cleanly.
3. Flushes and closes the SQLite connection (`DatabaseSync.close()`).

If the parent process is killed abnormally (`SIGKILL`), the managed child bridge also exits on IPC `disconnect`, and SQLite WAL recovery runs automatically on next startup.
