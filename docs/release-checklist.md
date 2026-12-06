# Release Checklist — CoMemor v1.1.3

> **Release Target:** `v1.1.3`  
> **Date:** 2026-12-06

---

## 1. Build, Lint & Test Gates

- [ ] **Unified Build (`npm run build:all`):** Root TypeScript (`dist/`), bundled dashboard bridge (`dashboard/bridge/dist/bundle.cjs`), and dashboard frontend (`dashboard/frontend/dist/`).
- [ ] **Root Verification (`npm run check`):** Typecheck (`tsc -p tsconfig.test.json --noEmit`), ESLint (`src` + `tests`), Prettier format check, and full Vitest suite (unit, integration, security, E2E).
- [ ] **Dashboard Bridge Checks:** `npm --prefix dashboard/bridge run typecheck`, `lint`, `format:check`.
- [ ] **Dashboard Frontend Checks:** `npm --prefix dashboard/frontend run typecheck`, `lint`, `format:check`, `build`.
- [ ] **Dependency Security Audit:** `npm audit --omit=dev` (root, `dashboard/bridge`, `dashboard/frontend`) shows zero critical/high production vulnerabilities.
- [ ] **Packaging Verification:** `npm pack --dry-run` confirms compiled server (`dist/server.js`), CLI modules (`dist/cli/*`), bundled dashboard bridge (`dashboard/bridge/dist/bundle.cjs`), and pre-built frontend assets (`dashboard/frontend/dist/*`) are included, and `.agent-memory/` / `tests/` / scratch files are excluded.

---

## 2. Security & Protocol Invariants

- [ ] **Stdio Channel Isolation:** `stdout` emits JSON-RPC 2.0 frames only; zero banners, logs, or Node `ExperimentalWarning: SQLite` notices on normal startup.
- [ ] **Non-Executing Contract:** `verify_fix` never executes commands (`executedByServer: false`, `requiresHostConfirmation: true`); `src/policy/commandPolicy.ts` has zero `child_process` imports (`tests/security/execution-boundary.test.ts`).
- [ ] **Dashboard Isolation:** Bridge binds strictly to `127.0.0.1`, opens SQLite `readOnly: true`, has zero process-spawning imports (`tests/security/dashboard-isolation.test.ts`), and writes only to `.agent-memory/approvals-resolved.jsonl`.
- [ ] **Secret Redaction & Poisoning Quarantine:** Adversarial corpus, redaction recall, and XML sanitization envelope suites pass.

---

## 3. Release Execution

1. Confirm working tree contains only intentional changes and all version strings match `1.1.3`.
2. Run `npm run build:all`, subpackage checks, and `npm run check`.
3. Commit and push to `main`.
4. Tag (`git tag -s v1.1.3 -m "Release v1.1.3"`) and publish to npm (`npm publish`) after verification passes cleanly.
