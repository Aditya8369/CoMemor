# CoMemor — Memory Console Dashboard Specification

> **Applies to:** CoMemor `v1.1.4`  
> **Architecture:** Process-isolated Fastify bridge + React/Vite frontend

---

## 1. Two-Tier Tooling Model

- **Tier 1 — MCP Inspector (`npx @modelcontextprotocol/inspector`):** Official protocol debugger for raw JSON-RPC schema and tool call verification during development.
- **Tier 2 — CoMemor Memory Console (`http://127.0.0.1:4321`):** Product-specific observability dashboard showing stored failure/fix history, retrieval match explanations, verification outcome timelines, staleness signals, secret redaction/quarantine audits, operator review queue, and benchmark results.

---

## 2. Hard Architectural Constraint

**The dashboard never shares a process, `stdin`/`stdout`, or in-memory state with the MCP stdio server.** Keeping them in separate Node processes guarantees UI or HTTP logs can never corrupt `stdout` JSON-RPC framing and allows either process to fail independently.

```text
MCP host / AI IDE
   │ JSON-RPC over stdio (stdout = protocol only)
   ▼
CoMemor MCP Server (`dist/server.js`)
   ├── appends: .agent-memory/records.jsonl, verification-events.jsonl
   ├── indexes: .agent-memory/index.db (node:sqlite)
   ├── writes:  .agent-memory/logs.jsonl & approvals-pending.jsonl
   └── auto-launches (unless --no-dashboard):

dashboard-bridge (`dashboard/bridge/dist/bundle.cjs`, strictly 127.0.0.1)
   ├── reads:   .agent-memory/index.db (readOnly: true), records.jsonl, verification-events.jsonl
   ├── tails:   .agent-memory/logs.jsonl (SSE stream for live feed)
   ├── serves:  pre-built React UI (`dashboard/frontend/dist`) + REST/SSE API
   └── writes:  .agent-memory/approvals-resolved.jsonl ONLY for human review audit entries
```

**No command execution path exists in either the MCP server or the dashboard.** Recording a decision in the Approval Queue appends an audit entry to `.agent-memory/approvals-resolved.jsonl`; command execution always stays with the host IDE or human developer.

---

## 3. Screens

1. **Overview:** Repository stats (`list_memory_stats` parity), Wilson score confidence distribution, reconciliation health (`reconciliation.json`), stale counts, and poisoning flags.
2. **Live Activity Feed:** Real-time SSE stream of `.agent-memory/logs.jsonl` tool events.
3. **Record Browser & Detail:** Searchable table with full provenance (commit SHA, branch, environment snapshot, verification event timeline, staleness reasons, redacted output, `supersedes` links).
4. **Retrieval Explainability:** Diagnostic inspection of FTS5 candidate matching factors, trust scores, and threshold boundaries.
5. **Approval Queue:** Review of proposals logged by `verify_fix` (`dryRun: false`) with risk level, risk reasons, and operator Approve/Deny audit recording.
6. **Security & Redaction Audit:** Redaction layer summary, heuristic poisoning detectors, and inspection of quarantined records.
7. **Benchmark & Evaluation Results:** Comparison visualizations from `.agent-memory/benchmarks-latest.json`.

---

## 4. Tech Stack & Bridge API

- **Frontend:** React 19, React Router, Vite, Recharts, TanStack Virtual, Lucide icons (`dashboard/frontend`).
- **Bridge:** Fastify HTTP server on `127.0.0.1` (`4321` default, auto-fallback `--auto-port` when launched by CLI), opening `index.db` via built-in `node:sqlite` in `readOnly: true` mode, serving `dashboard/frontend/dist` dynamically (`wildcard: true`, `Cache-Control: no-store` on `index.html`, `404` on missing static assets):
  - `GET /api/health`
  - `GET /api/stats`
  - `GET /api/records` & `GET /api/records/:id`
  - `GET /api/pending-approvals` & `GET /api/approvals`
  - `POST /api/approvals/:id/decision`
  - `GET /api/security-audit`
  - `GET /api/explainability`
  - `GET /api/events` (SSE)
  - `GET /api/benchmarks/latest`
