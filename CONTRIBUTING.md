# Contributing to CoMemor

Thank you for your interest in contributing to `CoMemor`! This project provides a repository-scoped, git-synced error-fix memory MCP server adhering to the Model Context Protocol specification.

---

## 1. Prerequisites & Environment Setup

* **Node.js:** Version `>= 22.5.0` is strictly required. The architecture utilizes native `node:sqlite DatabaseSync`, which is available in Node 22.5+.
* **Package Manager:** `npm` (v10+ recommended).
* **Git:** Required for provenance tracking.

```bash
# Clone the repository
git clone https://github.com/PrasannaSaiS/CoMemor.git
cd CoMemor

# Install dependencies
npm install

# Verify build
npm run build
```

---

## 2. Critical Architectural Invariant: Stdio Isolation

> [!IMPORTANT]
> **Zero stdout pollution.**
> The MCP protocol relies on `process.stdout` exclusively for JSON-RPC message framing.
> - **NEVER** use `console.log()` anywhere in server source code.
> - **NEVER** write informational or debug messages to `stdout`.
> - All application logging must be routed through the Pino logger configured in `src/core/logger.ts`, which directs output to `process.stderr` and `.agent-memory/logs.jsonl`.

Any PR that introduces `console.log` or writes raw strings to `stdout` will be rejected by CI.

---

## 3. Development Workflow & Verification Commands

Before opening a pull request, run the unified verification script:

```bash
# Runs typecheck, lint, format check, and all test suites
npm run check
```

Individual commands:
* **Typecheck:** `npm run typecheck`
* **Linting:** `npm run lint` (or `npm run lint:fix`)
* **Formatting:** `npm run format:check` (or `npm run format`)
* **Unit Tests:** `npm run test:unit`
* **Integration Tests:** `npm run test:integration`
* **Security & Poisoning Tests:** `npm run test:security`
* **Full Test Suite:** `npm test`
* **Test Coverage:** `npm run test:coverage`

---

## 4. Pull Request Guidelines

1. **Test Coverage:** Every new feature, bug fix, or security rule must include corresponding unit or integration tests.
2. **Never Weaken Assertions:** Do not weaken test assertions or remove test cases to make CI pass. If a test fails, resolve the root cause.
3. **Commit Messages:** Follow [Conventional Commits](https://www.conventionalcommits.org/) (e.g. `feat:`, `fix:`, `docs:`, `security:`, `test:`).
4. **Documentation:** If modifying schemas, tools, or policy engines, update the corresponding documentation in `docs/` and `CHANGELOG.md`.

---

## 5. Contributor License Agreement

All outside contributors must sign the [CoMemor Individual Contributor License Agreement (CLA)](CLA.md) before any pull request can be merged. (The repository owner `PrasannaSaiS` and automated maintenance bots `dependabot[bot]` and `github-actions[bot]` are allowlisted.)

* **How to sign:** When you open a pull request, our CLA bot posts a prompt. Review [CLA.md](CLA.md) and comment the exact phrase below on the pull request:
  ```text
  I have read the CLA Document and I hereby sign the CLA
  ```
  If you already signed and the check needs to be re-run, comment `recheck`.
* **One time per version:** Signing is required **once per CLA version** (currently Version `1.0`). Subsequent pull requests under the same version are recognized automatically.
* **Merge requirement:** Unsigned pull requests fail the required CLA status check and **cannot be merged**.
* **Employer & university IP policies:** If you are employed or a student/researcher, check your employer's or university's intellectual property policy before contributing, and obtain any required employer approval before submitting code.

See the [CLA FAQ](#cla-faq) below for common questions.

### Our pledge

"The core of CoMemor will remain available under an OSI-approved open-source license. Contributions to the core will not be moved into proprietary-only components without the contributor's consent."

### CLA FAQ

**Why does a CLA exist?**  
A CLA gives the project maintainer clear copyright and patent permissions from every contributor so CoMemor can safely accept outside code, defend the project's license, and exercise commercial or dual-licensing rights alongside the open-source distribution guaranteed by our pledge.

**Do I keep my copyright?**  
Yes. Strictly per Section 2.1(a) of [CLA.md](CLA.md), you retain ownership of the copyright in your contribution and keep the same rights to use or license your contribution that you would have had without entering into the agreement. You grant Prasanna Sai S (and his successors and assigns) a perpetual, worldwide, non-exclusive, transferable, royalty-free, irrevocable copyright and patent license with the right to sublicense and relicense (including under commercial or proprietary terms), conditioned on CoMemor also continuing to license your contribution under the open-source license in use on the submission date (`GPL-3.0-only`).

**What happens if I do not sign?**  
Your pull request will fail the CLA status check and cannot be merged. If you submit feedback or discussion not intended as a contribution, mark it conspicuously in writing as `"Not a Contribution"` as described in Section 1 of [CLA.md](CLA.md).
