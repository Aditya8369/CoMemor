# Migration Guide

> **Applies to:** CoMemor `v1.1.2`  
> **Target Record Schema Version:** `1`  
> **MCP Protocol Baseline:** `2024-11-05` / SDK `1.x` (`@modelcontextprotocol/sdk@1.32.2`)

---

## 1. Upgrading to v1.1.2 (from v1.0.x or v1.1.0 / v1.1.1)

No breaking schema migration is required for `.agent-memory/records.jsonl` (`schemaVersion: 1`). Notable behavioral improvements in the `1.1.x` series:

1. **Unified CLI & Auto-Launched Dashboard:** Running `npx comemor` starts both the MCP stdio server and the bundled Memory Console (`http://127.0.0.1:4321`) automatically. Pass `--no-dashboard` (or set `COMEMOR_NO_DASHBOARD=1`) if running in headless CI.
2. **Verification Event Store (`verification-events.jsonl`):** Verification outcomes and Wilson lower-bound confidence are now computed exclusively from deduplicated events recorded via `record_verification_outcome`. Old placeholder dry-run counts do not inflate confidence scores.
3. **Environment Snapshots:** Package manager inference derives from command binary, `package.json` `packageManager`, or lockfiles, falling back to `'unknown'` rather than assuming `'npm'`.
4. **Non-Executing `verify_fix` Contract:** CoMemor never executes remediation commands in-process (`executedByServer: false`); operator decisions in `approvals-resolved.jsonl` are audit records only.

Update `.gitignore` in target repositories to also ignore the dashboard coordinator files:

```gitignore
.agent-memory/index.db*
.agent-memory/logs.jsonl
.agent-memory/approvals-pending.jsonl
.agent-memory/approvals-resolved.jsonl
.agent-memory/dashboard.json
.agent-memory/.dashboard-launch.lockfile
```

---

## 2. Rebuilding the Disposable SQLite Index

`.agent-memory/index.db` is strictly a derived full-text search cache (FTS5). Your canonical history lives in `.agent-memory/records.jsonl` and `.agent-memory/verification-events.jsonl`.

To rebuild from scratch:
```bash
# 1. Ensure CoMemor and dashboard processes are stopped
rm .agent-memory/index.db*
# On Windows PowerShell:
Remove-Item .agent-memory/index.db* -Force

# 2. Restart CoMemor (re-creates tables and re-indexes JSONL automatically)
npx comemor
```

---

## 3. Host Configuration Updates

Update older manual `node .../dist/server.js` IDE configurations to `npx comemor` where practical (see [MCP Host Configuration](../mcp-host-config.md)):

```json
{
  "mcpServers": {
    "comemor": {
      "command": "npx",
      "args": ["comemor"],
      "cwd": "${workspaceFolder}"
    }
  }
}
```

Ensure Node.js **`>= 22.5.0`** is active in the environment used by your MCP host (required for built-in `node:sqlite`).

---

## 4. Normalizer Version Upgrades

Normalizer rules are versioned (`CURRENT_NORMALIZER_VERSION = 1`).
- The `records` SQLite table stores `normalizer_version` per entry.
- Fingerprints use `sha256(normalizerVersion + "\0" + commandFamily + "\0" + normalizedOutput)`.
- Future normalizer bumps preserve existing v1 records while re-indexing cleanly without silent fingerprint collisions.
