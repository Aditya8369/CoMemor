# CoMemor Licensing & Contributor Governance Setup Report

**Date:** 2026-12-09  
**Repository:** `PrasannaSaiS/CoMemor` (`GPL-3.0-only`)  
**Scope:** Root (`comemor`), `dashboard/bridge` (`agent-memory-dashboard-bridge`), and `dashboard/frontend` (`agent-memory-dashboard-frontend`)

---

## 1. Completed Tasks & Commits

| Task | Description | Key Files | Commit |
| :--- | :--- | :--- | :--- |
| 1 | CLA bot workflow (`contributor-assistant/github-action@v2.6.1`, SHA-pinned, `pull_request_target` without checkout, `cla-signatures` branch, `CLA_SIGNATURES_TOKEN`) | `.github/workflows/cla.yml` | `f3391c0` |
| 2 | `CLA.md` with version/effective date, plain-English summary (non-binding), and verbatim Harmony Individual CLA v1.0 | `CLA.md` | `7f7c84e` |
| 3 | `CONTRIBUTING.md` Section 5 (CLA rules, verbatim pledge, employee/student notice, 3-item FAQ) and PR checklist template | `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md` | `6d318fe` |
| 4 | Inline SPDX headers (`GPL-3.0-only`, `2026 Prasanna Sai S`), `REUSE.toml`, `LICENSES/`, `scripts/check-spdx.mjs`, and `.github/workflows/spdx-check.yml` | `REUSE.toml`, `LICENSES/*`, `scripts/check-spdx.mjs`, `.github/workflows/spdx-check.yml`, 131 annotated source files | `c56cce2` |
| 5 | Production dependency license-check workflow, `scripts/check-licenses.mjs`, and `docs/license-exceptions.md` | `.github/workflows/license-check.yml`, `scripts/check-licenses.mjs`, `docs/license-exceptions.md`, `.gitignore` | `42b1a9a` |
| 6 | Verification report, legal review questions, and manual setup checklist | `docs/licensing-setup-report.md` | _(this commit)_ |

---

## 2. Verification Commands & Real Output Summaries

### Workflow YAML & PR Safety Verification
- Parsed `.github/workflows/cla.yml`, `.github/workflows/spdx-check.yml`, and `.github/workflows/license-check.yml` with `js-yaml`:
  - `.github/workflows/cla.yml`: valid YAML (`keys: [name, on, permissions, jobs]`), `Has checkout: false` (no `actions/checkout` or PR code execution under `pull_request_target`).
  - `.github/workflows/spdx-check.yml`: valid YAML (`jobs: [ 'spdx' ]`).
  - `.github/workflows/license-check.yml`: valid YAML (`jobs: [ 'license-check' ]`).

### SPDX & REUSE Compliance + Idempotency
- Installed `reuse` `6.3.0` (`python -m pip install --user reuse`) and downloaded `LICENSES/GPL-3.0-only.txt` and `LICENSES/CC-BY-3.0.txt`.
- Annotated all tracked first-party source files (`.ts`, `.tsx`, `.js`, `.mjs`, `.css`, `.html`, `.yml`), excluding `node_modules/`, build outputs (`dist/`, `dashboard/bridge/dist/`, `dashboard/frontend/dist/`, `dist-benchmark/`, `coverage/`), lockfiles, `web/googlea2b88911026fc0f3.html`, and non-code files covered via `REUSE.toml`.
- Re-ran `python -m reuse annotate ... --skip-existing` a second time after staging:
  - Output: `IDEMPOTENCY CHECK: git diff --stat is empty` (exit code `0`).
- Ran `python -m reuse lint` and `node scripts/check-spdx.mjs`:
  - `python -m reuse lint`: `0` bad/deprecated/missing/unused licenses, `0` invalid SPDX expressions, `Files with copyright information: 200 / 200`, `Files with license information: 200 / 200`, REUSE v3.3 compliant.
  - `node scripts/check-spdx.mjs`: `SPDX header check passed: 135 first-party source files verified.`

### Full Test Suite, Lint, Format, and Build
- `npm run check`:
  - `tsc -p tsconfig.test.json --noEmit`: passed (exit code `0`)
  - `eslint src tests --ext .ts`: passed (exit code `0`)
  - `prettier --check "src/**/*.ts" "tests/**/*.ts"`: passed (`All matched files use Prettier code style!`)
  - `vitest run`: `Test Files  38 passed (38)`, `Tests  398 passed (398)` (exit code `0`)
- `npm --prefix dashboard/bridge run typecheck && lint && format:check && build`: passed (exit code `0`)
- `npm --prefix dashboard/frontend run typecheck && lint && format:check && build`: passed (`dist/index.html`, CSS, and JS built; exit code `0`)
- `npm run build:all`: passed (`dist/`, `dashboard/bridge/dist/bundle.cjs` `2.3mb`, `dashboard/frontend/dist/`; exit code `0`)

### Production Dependency License Audit
- Ran `npx --yes license-checker-rseidelsohn@5.0.1 --production --onlyAllow "..." --summary` across all 3 packages:
  - **Root (`comemor`):** 111 production packages (`MIT: 97, ISC: 10, BSD-3-Clause: 2, GPL-3.0-only: 1, BSD-2-Clause: 1`) — exit `0`
  - **`dashboard/bridge`:** 72 production packages (`MIT: 56, BlueOak-1.0.0: 6, ISC: 5, BSD-3-Clause: 4, GPL-3.0-only: 1`) — exit `0`
  - **`dashboard/frontend`:** 53 production packages (`MIT: 37, ISC: 12, BSD-3-Clause: 2, GPL-3.0-only: 1, MIT AND ISC: 1`) — exit `0`
- Ran `node scripts/check-licenses.mjs --out THIRD_PARTY_LICENSES.txt`:
  - Exit code `0`, `0` disallowed packages, wrote `THIRD_PARTY_LICENSES.txt` (246 lines).
  - **Package with compound SPDX expression noted for transparency (no exception added; passes because both terms are allowlisted):**
    - `[dashboard/frontend] victory-vendor@36.9.2` — `MIT AND ISC` (transitive dependency of `recharts@2.15.3`, `https://github.com/FormidableLabs/victory`).

---

## 3. Open Questions for Your Lawyer

Reviewing the Harmony Individual CLA v1.0 template (`CLA.md`) against your requirements surfaced the following legal items (no edits were made to the verbatim template text):

1. **Pre-effective-date (retroactive) contributions:** Section 1 defines `"Effective Date"` as *"the date You execute this Agreement or the date You first Submit a Contribution to Us, whichever is earlier"*, but `"Effective Date"` is never referenced in Sections 2.1 or 2.2, and there is no express retroactive grant covering contributions submitted before the contributor signs. Ask counsel whether an explicit retroactive clause should be added in a future v1.1 revision.
2. **University / student / academic IP representation:** Section 3(c) covers third-party grants *"including Your employer"*, and requires employer approval or signing *"the Entity version of this document"*, but does **not** explicitly mention universities, research institutions, or student IP policies.
3. **Missing Entity CLA:** Section 3(c) references *"the Entity version of this document"*, which does not exist in this repository. Ask counsel whether an Entity CLA should be added for corporate or academic contributors.
4. **Electronic PR-comment execution & blank `"Us"` signature block (Indian law):** Section 6.1 selects the laws of India, and the bottom of the template includes blank signature blocks (`You (Individual)` and `Us / Name / Title / Address`). Ask counsel to confirm that commenting `I have read the CLA Document and I hereby sign the CLA` on GitHub satisfies binding execution under India's Information Technology Act, 2000 / Indian Contract Act, 1872, and whether `"Us"` needs any formal signature or if the opening identification (`CoMemor (maintained by Prasanna Sai S, and his successors and assigns)`) suffices.
5. **URL mismatch in `CLA_TEXT`:** `CLA_TEXT` links to `https://github.com/CoMemor/CoMemor/blob/main/CONTRIBUTING.md`, whereas the live repository is `https://github.com/PrasannaSaiS/CoMemor`. Confirm whether updating that URL requires a new CLA version (`1.1`) and re-signing.
6. **Outbound relicensing condition (Section 2.3):** Confirm that Section 2.3's condition — requiring you to *also* continue licensing any included contribution under the Submission Date license (`GPL-3.0-only`) when you relicense commercially/proprietarily — aligns with your commercial plans and the pledge in `CONTRIBUTING.md`.

---

## 4. Manual Steps Required on GitHub

1. **Create the `cla-signatures` branch (do not store signatures on `main`):**
   ```bash
   git checkout --orphan cla-signatures
   git rm -rf .
   mkdir -p signatures
   printf '{\n  "signedContributors": []\n}\n' > signatures/cla.json
   git add signatures/cla.json
   git commit -m "chore(cla): initialize cla-signatures storage branch"
   git push -u origin cla-signatures
   git checkout main
   ```
   Ensure `cla-signatures` allows pushes from `CLA_SIGNATURES_TOKEN` (not blocked by a "require PR before merging" rule).

2. **Create repository secret `CLA_SIGNATURES_TOKEN` & schedule rotation:**
   - In **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens**, create a token scoped **only** to `PrasannaSaiS/CoMemor` with:
     - **Actions:** Read and write
     - **Contents:** Read and write
     - **Pull requests:** Read and write
     - **Commit statuses:** Read and write
   - Add it under **Repository Settings → Secrets and variables → Actions → New repository secret** as `CLA_SIGNATURES_TOKEN`.
   - Record the token's expiry date and set a rotation reminder (update `CLA_SIGNATURES_TOKEN` in Actions secrets and revoke the old token on rotation).

3. **Enable branch protection / ruleset on `main`:**
   - Under **Repository Settings → Rules / Branches**, protect `main`:
     - Enable **Require a pull request before merging**.
     - Enable **Require status checks to pass before merging**, and mark these checks as required:
       - `CLA Assistant`
       - `Verify SPDX Headers & REUSE Compliance`
       - `Production Dependency License Audit`
       - `Test Node 22.x on ubuntu-latest`, `Test Node 22.x on windows-latest`, `Test Node 24.x on ubuntu-latest`, `Test Node 24.x on windows-latest`
       - `Dashboard Subpackages`

4. **Monitor upstream CLA action runtime:**
   - `contributor-assistant/github-action` (`v2.6.1`) is archived/read-only upstream and declares `runs.using: "node20"`. Monitor GitHub Actions Node 20 runner deprecation notices and plan a migration to an actively maintained fork or GitHub App if GitHub retires Node 20 action runners.
