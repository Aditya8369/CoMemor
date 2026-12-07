# Architecture — CoMemor

**Version:** 1.1.5  
**Date:** 2026-12-07  
**Spec target:** SDK 1.x / `2024-11-05` baseline (2026-07-28 migration tracked in [ADR-007](../adr/ADR-007-mcp-spec-version.md))  
**Status:** Authoritative — update via ADR before changing structural decisions

---

## 1. System Context (C4 Level 1)

```mermaid
C4Context
  title System Context — CoMemor

  Person(dev, "Developer / Operator", "Uses an AI coding agent (Cursor, Claude Desktop, etc.) to diagnose and fix build/test failures in a local repository.")

  System(agent, "AI Coding Agent (MCP Host)", "Drives the development workflow. Calls MCP tools to record failures and retrieve fixes.")

  System_Boundary(memSys, "CoMemor System") {
    System(mcpServer, "MCP Server", "Stdio JSON-RPC server. Records failures, retrieves fixes, assesses command safety policies (non-executing). Auto-launches dashboard on startup unless --no-dashboard is set.")
    System(dashboard, "Memory Console (Dashboard)", "Separate local Node process (127.0.0.1). Observability UI for stored records, audit approvals queue, security audit, and benchmark results.")
  }

  System_Ext(git, "Git / VCS", "Tracks records.jsonl as team knowledge. JSONL diffs are human-readable.")
  System_Ext(ci, "CI System", "Runs tests, lint, typecheck, and benchmark smoke test. May call validate-memory script.")

  Rel(dev, agent, "Issues prompts, reviews proposed fixes, grants host execution approval")
  Rel(agent, mcpServer, "JSON-RPC over stdio — record_failure, find_fix, verify_fix, record_verification_outcome, list_memory_stats")
  Rel(dev, dashboard, "Browses records, inspects retrieval scores, records operator review decisions")
  Rel(mcpServer, git, "records.jsonl committed; SQLite index gitignored")
  Rel(ci, mcpServer, "Builds, tests, and optionally runs validate-memory")
  Rel(dashboard, mcpServer, "Reads .agent-memory files (read-only), writes approvals-resolved.jsonl on human decision")
```

---

## 2. Container Diagram (C4 Level 2)

```mermaid
C4Container
  title Container Diagram — CoMemor

  Person(dev, "Developer / Operator")
  System_Ext(agent, "MCP Host / AI Agent")

  System_Boundary(server, "MCP Server Process (stdio)") {
    Container(mcpAdapter, "MCP Adapter", "TypeScript / @modelcontextprotocol/sdk", "Handles JSON-RPC framing, tool dispatch, resource serving. Stdout = protocol only.")
    Container(appService, "Application Service", "TypeScript", "Orchestrates normalizer, retriever, verifier, staleness service, provenance.")
    Container(normalizer, "Normalizer", "TypeScript / Node crypto", "Versioned pipeline: unicode-normalize → redact → replace volatile tokens → fingerprint.")
    Container(retriever, "Retriever", "TypeScript / node:sqlite FTS5", "Exact SHA-256 lookup first; bounded fuzzy (token similarity) fallback with score/threshold.")
    Container(verifier, "Policy Verifier", "TypeScript", "Static allowlist, workspace containment, riskReasons, and audit proposal logging. Never executes commands.")
    Container(repoAdapter, "Repository Adapter", "TypeScript / node:sqlite / fs", "Atomic JSONL + FTS5 transactions; disposable node:sqlite index.")
    Container(logger, "Structured Logger", "pino (stderr + logs.jsonl)", "Structured logs → .agent-memory/logs.jsonl (plus stderr with --verbose). Never touches stdout.")
  }

  System_Boundary(dash, "Dashboard Process (separate Node process, 127.0.0.1:4321)") {
    Container(bridge, "Dashboard Bridge", "TypeScript / Fastify", "Read-only HTTP + SSE API. Tails logs.jsonl. Writes approvals-resolved.jsonl audit decisions only.")
    Container(frontend, "Memory Console UI", "React / Vite / Recharts", "7 screens: overview, live feed, record browser, retrieval explainability, approval queue, security audit, benchmarks.")
  }

  ContainerDb(jsonl, "records.jsonl", "Append-only JSONL", "Source of truth. Git-tracked. Human-readable diff.")
  ContainerDb(sqlite, "SQLite index (*.db)", "node:sqlite", "Disposable. Gitignored. Rebuilt from JSONL on startup or schema mismatch.")
  ContainerDb(logsJsonl, ".agent-memory/logs.jsonl", "Newline-delimited JSON", "Structured log stream. Gitignored. Tailed by bridge for live activity feed.")
  ContainerDb(approvals, "approvals-resolved.jsonl", "Append-only JSONL", "Operator audit decisions written by bridge. Execution always remains with the host agent.")

  Rel(agent, mcpAdapter, "JSON-RPC over stdio (stdout only)")
  Rel(mcpAdapter, appService, "Validated, typed tool calls")
  Rel(appService, normalizer, "Raw error output")
  Rel(appService, retriever, "Fingerprint + normalized text query")
  Rel(appService, verifier, "verify_fix policy assessment")
  Rel(appService, repoAdapter, "Read/write records & events")
  Rel(appService, logger, "Structured log events")
  Rel(repoAdapter, jsonl, "Atomic append")
  Rel(repoAdapter, sqlite, "Index read/write (via node:sqlite)")
  Rel(logger, logsJsonl, "Append JSON log lines")
  Rel(verifier, approvals, "Optional read of operator audit decisions")

  Rel(dev, frontend, "Browser — localhost only")
  Rel(frontend, bridge, "HTTP REST + SSE")
  Rel(bridge, sqlite, "Read-only SELECT queries")
  Rel(bridge, logsJsonl, "Tail for live feed")
  Rel(bridge, approvals, "Append on human decision")
```

---

## 3. Component Diagram — MCP Adapter & Application Service (C4 Level 3)

```mermaid
C4Component
  title Component: MCP Adapter + Application Service

  Container_Boundary(adapter, "MCP Adapter") {
    Component(toolRouter, "Tool Router", "SDK StdioTransport", "Receives JSON-RPC requests; validates method names; dispatches to handlers.")
    Component(recordFailureHandler, "record_failure Handler", "Zod schema validation", "Validates input; invokes ApplicationService.recordFailure().")
    Component(findFixHandler, "find_fix Handler", "Zod schema validation", "Validates input; invokes ApplicationService.findFix(); wraps results in untrusted-data envelope.")
    Component(verifyFixHandler, "verify_fix Handler", "Zod schema validation", "Validates input; assesses static command safety; never executes commands.")
    Component(outcomeHandler, "record_verification_outcome Handler", "Zod schema validation", "Validates caller-asserted outcomes with 5-minute idempotency window.")
    Component(statsHandler, "list_memory_stats Handler", "Zod schema validation", "Validates input; invokes ApplicationService.getStats(). Never exposes raw secrets.")
    Component(resourceHandler, "Resource Handler", "memory://records/{id}", "Serves human-readable record provenance. Read-only.")
    Component(promptHandler, "Prompt Handler", "diagnose→query→inspect→propose→verify→record", "Exposes the safe-workflow prompt. Business logic stays in tools.")
  }

  Container_Boundary(appSvc, "Application Service") {
    Component(normPipeline, "Normalization Pipeline", "normalize.ts", "Unicode normalization → line-endings → size-cap → redact → token-replace → normalize → SHA-256.")
    Component(redactor, "Redactor", "redact.ts — pattern + entropy", "Regex patterns (keys, tokens, DSNs) AND Shannon-entropy scoring. Never pattern-only.")
    Component(fingerprinter, "Fingerprinter", "fingerprint.ts — node:crypto", "sha256(normalizerVersion + NUL + commandClass + NUL + normalizedError). Deterministic.")
    Component(retrieverComp, "Retriever", "diagnostics.ts + storage/index.ts", "1. Exact SHA-256 lookup. 2. Signal extraction + FTS5 BM25 candidate retrieval. 3. Bounded Jaccard/trigram scoring + RetrievalExplanation.")
    Component(stalenessChecker, "Staleness Checker", "staleness.ts", "Compares current lockfile hashes + runtime version + normalizerVersion. Stale → downgrade + exclude by default.")
    Component(poisoningGuard, "Poisoning Guard", "poisonDetector.ts", "7 heuristic detectors + homoglyph/zero-width normalization + XML sanitization envelope (`<untrusted_historical_memory>`).")
    Component(verifierComp, "Policy Engine", "commandPolicy.ts", "Static allowlist, metacharacter blocking, workspace containment, context-aware riskReasons. Never executes commands.")
    Component(provenanceSvc, "Provenance & Confidence", "memoryService.ts + verificationEvents.ts", "Captures git commit/branch, environment snapshot, and Wilson lower bound over verification-events.jsonl.")
  }

  Rel(toolRouter, recordFailureHandler, "dispatch")
  Rel(toolRouter, findFixHandler, "dispatch")
  Rel(toolRouter, verifyFixHandler, "dispatch")
  Rel(toolRouter, outcomeHandler, "dispatch")
  Rel(toolRouter, statsHandler, "dispatch")
  Rel(recordFailureHandler, normPipeline, "raw error text")
  Rel(normPipeline, redactor, "pre-normalization redaction")
  Rel(normPipeline, fingerprinter, "canonical form")
  Rel(findFixHandler, retrieverComp, "query")
  Rel(retrieverComp, stalenessChecker, "check each candidate")
  Rel(findFixHandler, poisoningGuard, "wrap retrieved records")
  Rel(verifyFixHandler, verifierComp, "assess policy")
  Rel(recordFailureHandler, provenanceSvc, "attach provenance & env")
  Rel(outcomeHandler, provenanceSvc, "append verification event")
```

---

## 4. Data Flow — record_failure

```mermaid
sequenceDiagram
  participant Agent as MCP Host/Agent
  participant Adapter as MCP Adapter
  participant App as Application Service
  participant Norm as Normalizer
  participant Repo as Repository Adapter
  participant Logger as Structured Logger

  Agent->>+Adapter: JSON-RPC record_failure {command, exitCode, stderr, fix, ...}
  Adapter->>Adapter: Zod schema validation (reject on failure → JSON-RPC error)
  Adapter->>+App: recordFailure(validatedInput)
  App->>+Norm: normalize(rawOutput)
  Norm->>Norm: 1. unicode-normalize, line-endings, size-cap
  Norm->>Norm: 2. redact (pattern + entropy) ← BEFORE any persistence
  Norm->>Norm: 3. replace volatile tokens (timestamps, UUIDs, paths, PIDs...)
  Norm->>Norm: 4. fingerprint: sha256(version + NUL + commandClass + NUL + normalized)
  Norm-->>-App: {normalizedOutput, fingerprint, rawOutputRedacted}
  App->>App: capture environment (os, node, lockfile hashes)
  App->>App: capture provenance (git commit, author)
  App->>+Repo: appendRecord(record) — atomic temp→rename
  Repo->>Repo: write to .agent-memory/records.jsonl
  Repo->>Repo: upsert SQLite index
  Repo-->>-App: {recordId}
  App->>Logger: log {event:"record_failure", recordId, fingerprint} → stderr + logs.jsonl
  App-->>-Adapter: {recordId, fingerprint}
  Adapter-->>-Agent: JSON-RPC response {recordId, fingerprint}
```

---

## 5. Data Flow — find_fix

```mermaid
sequenceDiagram
  participant Agent as MCP Host/Agent
  participant Adapter as MCP Adapter
  participant App as Application Service
  participant Retriever as Retriever
  participant Staleness as Staleness Checker
  participant Poison as Poisoning Guard

  Agent->>+Adapter: JSON-RPC find_fix {stderr, command?, limit?, allowStale?}
  Adapter->>Adapter: Zod validation
  Adapter->>+App: findFix(query)
  App->>+Retriever: query(fingerprint, normalizedText)
  Retriever->>Retriever: 1. Exact SHA-256 lookup in SQLite
  Retriever->>Retriever: 2. If no exact: filter by repo + commandFamily + exitCode
  Retriever->>Retriever: 3. Bounded fuzzy scoring (Jaccard token sim, threshold enforced)
  Retriever-->>-App: candidates[] with {score, threshold, matchType}
  App->>+Staleness: checkStale(candidate, currentEnv)
  Staleness->>Staleness: compare lockfile hashes, normalizerVersion, TTL, verificationStatus
  Staleness-->>-App: {isStale, reasons[]}
  App->>App: exclude stale unless allowStale=true; downgrade rank
  App->>+Poison: wrapUntrusted(candidate.fix.explanation, candidate.rawOutputRedacted)
  Poison->>Poison: check poisoning flag; wrap in delimiters
  Poison-->>-App: wrappedRecord
  App->>App: assemble result with advisory warning
  App-->>-Adapter: ranked candidates with scores, stale reasons, provenance, warning
  Adapter-->>-Agent: JSON-RPC response
  Note over Agent: Agent MUST treat results as advice, not authorization
```

---

## 6. Policy Assessment & Audit Flow — verify_fix

```mermaid
sequenceDiagram
  participant Dev as Developer (browser)
  participant UI as Memory Console UI
  participant Bridge as Dashboard Bridge
  participant PendingFile as approvals-pending.jsonl
  participant ResolvedFile as approvals-resolved.jsonl
  participant App as Application Service
  participant Policy as CommandPolicyEngine

  Agent->>App: verify_fix {command, dryRun: true}
  App->>Policy: assessCommand(command)
  Policy->>Policy: check binary allowlist, shell metacharacters, path containment, riskReasons
  Policy-->>App: {status:"dry_run_allowed"|"dry_run_denied", riskLevel, riskReasons, executedByServer:false}
  App-->>Agent: {proposal, requiresHostConfirmation:true, executedByServer:false}

  Agent->>App: verify_fix {command, dryRun: false}
  App->>PendingFile: append pending proposal (non-destructive commands only)
  App-->>Agent: {status:"pending_approval", approvalId, executedByServer:false}

  Dev->>UI: opens Approval Queue
  UI->>Bridge: GET /api/pending-approvals
  Bridge-->>UI: [{approvalId, command, riskLevel, riskReasons, ...}]
  Dev->>UI: clicks Approve / Reject (audit decision only)
  UI->>Bridge: POST /api/approvals/:id/decision {decision, note}
  Bridge->>ResolvedFile: append {approvalId, command, decision, timestamp}
  Note over Dev,Agent: CoMemor never executes commands — host IDE decides whether to run approved proposal
```

---

## 7. Key Design Decisions (summary — see ADRs for rationale)

| Decision | Choice | ADR |
|---|---|---|
| Transport | stdio JSON-RPC | ADR-001 |
| Source of truth | Append-only JSONL | ADR-002 |
| Index | node:sqlite (built-in, no native build) | ADR-003 |
| Normalization versioning | Integer version embedded in fingerprint | ADR-004 |
| Redaction strategy | Pattern + entropy (layered) | ADR-005 |
| Command execution | Disabled in server; host executes under own confirmation | ADR-006 |
| MCP spec version | SDK 1.x / 2024-11-05 baseline (2026-07-28 tracked) | ADR-007 |
| Dashboard separation | Separate bundled process on 127.0.0.1, no shared stdio | ADR-008 |
| Retrieval poisoning | Sanitization envelope + 7 heuristic detectors | ADR-009 |
| Verification confidence | Append-only `verification-events.jsonl` + Wilson lower bound | ADR-010 |

---

## 8. Failure Mode Analysis

| Failure | Detection | Recovery |
|---|---|---|
| Malformed JSONL line | Parser preserves `{corruptedLineHash, raw}` + records count in `reconciliation.json` | Repair invalid lines per Operations Guide; rebuild SQLite index |
| Interrupted JSONL write | Atomic temp→rename; incomplete temp file left | On startup: discard incomplete temp files cleanly |
| SQLite index corrupt/missing | Startup reconciliation check | Delete `*.db*`, restart — index rebuilt atomically from JSONL |
| Concurrent writers | `proper-lockfile` advisory lock + serialized write queue | Cross-process locking tested on POSIX and Windows |
| stdout contamination | ESLint `no-console` rule; warning filter + E2E stdout framing tests | Only JSON-RPC 2.0 frames permitted on `stdout` |
| Secret in record | Pre-persistence regex + entropy redaction; adversarial tests | Automated redaction runs across all persisted fields |
| Poisoned record retrieved | 7 detectors quarantine record; XML delimiters warn host agent | Visible in Security Audit view; downgraded/excluded from default retrieval |
