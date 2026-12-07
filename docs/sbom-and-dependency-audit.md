# SBOM & Dependency Audit Note

> **Document Status:** Current — Version `1.1.5`  
> **MCP Protocol Baseline:** `2024-11-05` / SDK `1.x` ([ADR-007](adr/ADR-007-mcp-spec-version.md))  
> **Node.js Requirement:** `>= 22.5.0`

---

## 1. Executive Summary

This document tracks the Software Bill of Materials (SBOM), runtime dependency posture, and supply-chain boundaries for the `CoMemor` workspace packages:
1. **`comemor` (`v1.1.5`)** — MCP server over stdio + unified CLI launcher
2. **`agent-memory-dashboard-bridge` (`v1.1.5`)** — Read-only Fastify bridge on `127.0.0.1:4321` (bundled into `dashboard/bridge/dist/bundle.cjs`)
3. **`agent-memory-dashboard-frontend` (`v1.1.5`)** — Pre-built React + Vite Memory Console (`dashboard/frontend/dist/`)

Production dependency audits (`npm audit --omit=dev`) report **0 known vulnerabilities** across all three packages (`comemor`, `dashboard/bridge`, and `dashboard/frontend`).

---

## 2. Dependency Inventory

### 2.1 Core Server (`comemor` — `package.json`)

| Package | Version | Type | License | Purpose & Security Review |
| :--- | :--- | :--- | :--- | :--- |
| `@modelcontextprotocol/sdk` | `1.32.2` | Production | MIT | Official MCP TypeScript SDK implementing stdio JSON-RPC 2.0 framing (`1.x` / `2024-11-05`). |
| `pino` | `9.7.0` | Production | MIT | Structured JSON logging routed to `.agent-memory/logs.jsonl` (and `stderr` under `--verbose`). Never writes to `stdout`. |
| `proper-lockfile` | `4.1.2` | Production | MIT | Cross-platform advisory file locking for JSONL writes and dashboard launch coordination. |
| `uuid` | `11.1.1` | Production | MIT | Generates RFC 4122 UUIDv4 identifiers for records, events, and audit proposals. |
| `zod` | `4.6.7` | Production | MIT | Strict schema and bounds enforcement for MCP tool inputs and persisted records. |
| `node:sqlite` | Built-in | Node Core | Node.js | Native `DatabaseSync` FTS5 engine in Node `>= 22.5.0` (zero C++ `node-gyp` build toolchain risk). |

### 2.2 Dashboard Bridge (`dashboard/bridge/package.json`)

| Package | Version | Type | License | Purpose & Security Review |
| :--- | :--- | :--- | :--- | :--- |
| `fastify` | `5.12.8` | Production | MIT | Local HTTP + SSE bridge bound strictly to `127.0.0.1`. |
| `@fastify/cors` | `11.4.3` | Production | MIT | Restricts cross-origin requests strictly to loopback origins (`127.0.0.1` / `localhost`). |
| `@fastify/static` | `11.0.0` | Production | MIT | Serves pre-built static frontend assets from `dashboard/frontend/dist`. |
| `node:sqlite` | Built-in | Node Core | Node.js | Opened with `readOnly: true`; hard-rejects write SQL statements. |

### 2.3 Dashboard Frontend (`dashboard/frontend/package.json`)

| Package | Version | Type | License | Purpose & Security Review |
| :--- | :--- | :--- | :--- | :--- |
| `react` / `react-dom` | `19.3.1` | Production | MIT | UI component runtime. |
| `react-router-dom` | `7.18.7` | Production | MIT | Client-side view routing inside the console SPA. |
| `@tanstack/react-virtual` | `3.14.32` | Production | MIT | Virtualized list rendering for large record/feed tables. |
| `lucide-react` | `1.88.0` | Production | ISC | Monochrome UI icons. |
| `recharts` | `2.15.3` | Production | MIT | Evaluation benchmark charts. |
| `tailwindcss` | `3.4.17` | Build | MIT | Utility CSS styling. |
| `vite` | `6.4.6` | Build | MIT | Production static bundle compiler. |

---

## 3. Supply-Chain & Architectural Security Invariants

1. **Stdio Protocol Channel Separation:**
   - ESLint rule `no-console: "error"` is enforced across `src/**/*.ts`.
   - `process.stdout.write` is reserved exclusively for `@modelcontextprotocol/sdk` JSON-RPC framing.
   - `src/core/warningFilter.ts` suppresses only Node's `ExperimentalWarning: SQLite` notice unless `--verbose` is active.
2. **Dashboard Process Isolation:**
   - The bridge never shares `stdin`/`stdout` with the MCP server and contains zero `child_process`, `exec`, or `spawn` imports (`tests/security/dashboard-isolation.test.ts`).
   - SQLite is opened in `readOnly: true` mode; the only write path is appending operator review decisions to `.agent-memory/approvals-resolved.jsonl`.
3. **No Server-Side Command Execution:**
   - `src/policy/commandPolicy.ts` performs static policy checks and risk analysis only (`tests/security/execution-boundary.test.ts`).
4. **No Telemetry or External Egress:**
   - Neither the MCP server nor the local dashboard bridge makes outbound network calls.
