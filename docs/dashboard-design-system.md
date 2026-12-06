# CoMemor — Memory Console Design System
**Specification Version:** 1.1.4  
**Target Surface:** Memory Console (Observability & Audit Dashboard for `CoMemor`)  
**Design Philosophy:** Monochrome precision console, calm engineering telemetry, explicit heuristic & trust boundaries.

---

## 1. Executive Summary & Design Rationale

The Agent Memory Console is a mission-critical safety and observability tool for an AI agent error-fix memory system. When operators and researchers view this dashboard, the visual language must communicate:
1. **Absolute Integrity:** Data, cryptographic hashes, and statistical bounds (e.g. Wilson score 95% CI) are unambiguous, unclipped, and legible.
2. **Defensible Safety:** Security and drift states (poisoning quarantine, lockfile staleness, high-risk execution dry-runs) demand immediate, intuitive recognition without alarming or cartoonish tropes.
3. **Information Density with Breathing Room:** Observability tools must convey dense telemetry without feeling cramped or noisy. Spacing rhythm, typography, and contrast do the heavy lifting rather than decorative containers.

---

## 2. Typography System & Typeface Pairing

We deliberately pair **Plus Jakarta Sans** (a geometric, highly legible modern grotesque with generous x-height and clean geometric forms for interface structure, headings, and labels) with **JetBrains Mono** (an engineered monospace font featuring optimized tabular figures, distinguished glyphs for `0`/`O` and `1`/`l`, and crisp code rendering).

### Type Scale Hierarchy

| Token Name | Font Family | Size | Weight | Line Height | Letter Spacing | Purpose / Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `--font-display` | Plus Jakarta Sans | `1.5rem` (24px) | 700 (Bold) | 1.25 | `-0.025em` | Main Screen Titles |
| `--font-title-lg` | Plus Jakarta Sans | `1.125rem` (18px) | 600 (SemiBold) | 1.35 | `-0.015em` | Panel Headers, Modal Titles |
| `--font-title-sm` | Plus Jakarta Sans | `0.9375rem` (15px) | 600 (SemiBold) | 1.4 | `-0.01em` | Card Subheadings, Section Leads |
| `--font-body` | Plus Jakarta Sans | `0.875rem` (14px) | 400 (Regular) | 1.5 | `0` | Standard Body Copy, Rationale Text |
| `--font-body-medium`| Plus Jakarta Sans | `0.875rem` (14px) | 500 (Medium) | 1.5 | `0` | Interactive Labels, Table Body |
| `--font-label` | Plus Jakarta Sans | `0.75rem` (12px) | 600 (SemiBold) | 1.35 | `+0.04em` | All-Caps KPI Labels, Badges, Table Headers |
| `--font-caption` | Plus Jakarta Sans | `0.6875rem` (11px) | 500 (Medium) | 1.4 | `+0.01em` | Metadata Subtext, Timestamps, Footers |
| `--font-mono-lg` | JetBrains Mono | `1.125rem` (18px) | 600 (SemiBold) | 1.35 | `-0.01em` | Active Diagnostic Queries, Hero Values |
| `--font-mono-base` | JetBrains Mono | `0.8125rem` (13px) | 500 (Medium) | 1.45 | `0` | Command Snippets, Code Blocks |
| `--font-mono-sm` | JetBrains Mono | `0.75rem` (12px) | 400 (Regular) | 1.4 | `0` | SHA-256 Fingerprints, UUIDs, Latency Chips |

---

## 3. Color System & Semantic Severity Architecture

The color system is engineered specifically around minimalist monochrome hierarchy, clarity, and trust. Every color token is calibrated in both Dark Mode (Obsidian) and Light Mode (Zinc/Pearl) to maintain strong legibility across dense telemetry tables, status pills, and drawers.

### 3.1 Structural & Neutral Tokens

| Token | Dark Mode Value | Light Mode Value | Functional Usage |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0a0a0b` | `#f7f7f8` | Global application viewport background |
| `--bg-surface` | `#131315` | `#ffffff` | Primary panel & container background |
| `--bg-subtle` | `#1a1a1d` | `#f0f0f2` | Secondary nested sections, controls |
| `--bg-card-hover` | `#1f1f23` | `#f4f4f6` | Hovered interactive table row / card |
| `--bg-code` | `#08080a` | `#16181c` | Code, command, and JSONL blocks |
| `--border-subtle` | `#232326` | `#e4e4e7` | Standard container and divider borders |
| `--border-strong` | `#3a3a40` | `#a1a1aa` | Active borders, input borders, hover outlines |
| `--border-focus` | `#71717a` | `#18181b` | Focused input / keyboard accessibility ring |
| `--text-primary` | `#f2f3f5` | `#16181c` | Primary headings, values, key information |
| `--text-secondary`| `#90949c` | `#52575f` | Explanations, descriptive copy, active labels |
| `--text-muted` | `#666a73` | `#7d8390` | Captions, metadata, inactive labels, placeholders |

### 3.2 Semantic Severity & Accent Tokens

| Semantic Role | Token | Dark Mode | Light Mode | System Meaning & Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **Verified / Safe** | `--status-success` | `#389369` | `#237750` | Caller-verified or operator-reviewed fixes, passing Wilson confidence bounds, healthy SSE pipeline. |
| **Verified BG** | `--status-success-bg`| `rgba(56, 147, 105, 0.12)` | `rgba(35, 119, 80, 0.08)` | Soft tinted container for verified elements. |
| **Verified Border** | `--status-success-bd`| `rgba(56, 147, 105, 0.32)` | `rgba(35, 119, 80, 0.25)` | Subtle perimeter delimiter. |
| **Stale / Warning** | `--status-warning` | `#aa7b2a` | `#8d6114` | Lockfile hash mismatches, age TTL drift, medium risk approvals. |
| **Stale BG** | `--status-warning-bg`| `rgba(170, 123, 42, 0.12)` | `rgba(141, 97, 20, 0.08)` | Warning notification background. |
| **Stale Border** | `--status-warning-bd`| `rgba(170, 123, 42, 0.32)` | `rgba(141, 97, 20, 0.25)` | Warning border perimeter. |
| **Quarantine / Hazard**| `--status-danger` | `#d65b65` | `#c82a38` | Persisted-retrieval poisoning alerts, high-risk commands, failed filters. |
| **Quarantine BG** | `--status-danger-bg` | `rgba(214, 91, 101, 0.12)` | `rgba(200, 42, 56, 0.08)` | High-visibility isolation background. |
| **Quarantine Border**| `--status-danger-bd` | `rgba(214, 91, 101, 0.32)` | `rgba(200, 42, 56, 0.25)` | High-risk callout perimeter. |
| **Primary Accent** | `--accent` / `--accent-fill` | `#f4f4f5` / `#ffffff` | `#18181b` | Active navigation tabs, primary monochrome badges, focus accents. |

---

## 4. Spacing Scale & Layout Grid

All margins, paddings, and gaps adhere strictly to an **8px base grid** with a `4px` sub-grid for compact metadata. Ad hoc or arbitrary pixel values are prohibited.

| Token | Pixels | Rem Equivalent | Primary Applications |
| :--- | :--- | :--- | :--- |
| `--space-1` | `4px` | `0.25rem` | Badge padding, micro gaps between icon and text |
| `--space-2` | `8px` | `0.5rem` | Button vertical padding, small gaps, metadata chip spacing |
| `--space-3` | `12px` | `0.75rem` | Input padding, compact card internal padding, table cell padding |
| `--space-4` | `16px` | `1rem` | Standard card and container internal padding, grid gap (small) |
| `--space-5` | `20px` | `1.25rem` | Panel header spacing, metric card padding |
| `--space-6` | `24px` | `1.5rem` | Section vertical margins, standard grid gap |
| `--space-8` | `32px` | `2rem` | Screen header margin, major section separation |
| `--space-12` | `48px` | `3rem` | Large empty-state padding, page footer spacing |

### Responsive Layout Breakpoints
- **Mobile (`<= 480px` / `390px target`):** Single column layouts, horizontal scrolling navigation with subtle indicators, stacked table cards.
- **Tablet (`481px - 1024px` / `768px target`):** 2-column KPI grids, responsive side-drawers taking 85vw width.
- **Desktop (`>= 1025px` / `1440px target`):** Max container width `1440px` centered, multi-column metric grids, full side-drawers (640px).

---

## 5. Elevation, Borders & Motion Rules

### 5.1 Elevation Philosophy
Rather than relying on heavy, fuzzy drop shadows that look muddy in dark mode, the design system utilizes **Border-First Architecture** combined with subtle ambient depth:
- **Base Surfaces (`--bg-canvas`):** Level 0.
- **Panels & Cards (`--bg-surface`):** Level 1. 1px border (`--border-subtle`) + subtle shadow `0 2px 8px rgba(0,0,0,0.2)`.
- **Hovered Elements:** Level 2. Border elevates to `--border-strong`, subtle translation `-1px`, shadow `0 6px 16px rgba(0,0,0,0.3)`.
- **Drawers & Modals:** Level 3. Border left `--border-subtle`, shadow `-12px 0 36px rgba(0,0,0,0.5)`, backdrop blur `12px`.

### 5.2 Motion & Transition Standards
Live SSE event feeds require purposeful, calm animations that preserve readability even at 50 events/minute:
- **Fast Interactive:** `120ms cubic-bezier(0.2, 0, 0, 1)` for buttons, links, tab switches.
- **Surface Elevation:** `200ms cubic-bezier(0.16, 1, 0.3, 1)` for card hovers and drawer slides.
- **Live Stream Entry (`@keyframes feedItemEnter`):**
  ```css
  @keyframes feedItemEnter {
    from {
      opacity: 0;
      transform: translateY(-8px) scale(0.99);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  ```
  Items animate in over `250ms`, drawing the eye smoothly without causing layout jank or vibration.

---

## 6. Interactive Component States

Every interactive element specifies five distinct states:

### 6.1 Buttons (`.btn-primary`, `.btn-success`, `.btn-danger`, `.btn-outline`)
- **Default:** Solid high-contrast surface or border, crisp typography, `cursor: pointer`.
- **Hover:** Brightness `1.08`, subtle translateY(`-1px`), subtle ambient shadow increase.
- **Focus (`:focus-visible`):** Mandatory `2px solid var(--border-focus)` with `2px` offset (`outline-offset: 2px`). Accessible via keyboard `Tab`.
- **Active:** Scaled down `0.98`, brightness `0.95`.
- **Disabled:** Opacity `0.45`, `cursor: not-allowed`, pointer-events disabled, zero transform.

### 6.2 Form Inputs & Dropdowns (`.input`)
- **Default:** Solid background (`--bg-subtle`), `1px solid var(--border-subtle)`, text `--text-primary`.
- **Hover:** Border shifts to `--border-strong`.
- **Focus (`:focus-visible`):** Border shifts to `--border-focus` with subtle neutral focus ring (`--glow-beacon` / monochrome outline).
- **Disabled:** Opacity `0.5`, background `--bg-canvas`.

### 6.3 Table Rows (`tr`)
- **Default:** Transparent background with bottom border `--border-subtle`.
- **Hover:** Background smoothly transitions to `--bg-card-hover`, row cursor changes to `pointer`.
- **Focus (`:focus-within`):** Row border highlighted with `--border-focus`.

---

## 7. Screen-Specific Archetypes & Visual Jobs

1. **Overview:** Status-at-a-glance. Prioritize high-consequence metrics (Stale Count, Poisoning Flags, Wilson Lower Bound) with prominent visual weight over secondary counts.
2. **Live Activity Feed:** High-throughput streaming. Color-coded tool event badges (`record_failure`, `find_fix`, `verify_fix`, `quarantine_alert`), clear event timestamps, pause auto-scroll control, and non-distracting arrival animations.
3. **Record Browser & Detail:** Data-dense table with scannable IDs, Wilson confidence bars, and status pills. The Detail view renders the `supersedes` chain as an **actual multi-node visual timeline** with directional connectors and lockfile diff context.
4. **Retrieval Explainability:** Primary safety demonstration screen. Legible mini-data visualizations: Score vs. Acceptance Threshold bars with vertical threshold indicator lines, exact/fuzzy badges, and multi-factor penalty chips.
5. **Approval Queue:** Audit control surface with clear risk-level indicators (`HIGH`, `MEDIUM`, `LOW`), concrete `riskReasons`, readable proposed command viewer, and operator audit notes input (audit-only; CoMemor never executes commands).
6. **Security & Redaction Audit:** Layered redaction transparency (regex patterns + Shannon entropy $H \ge 4.5$), heuristic detection matrix, and quarantined record review.
7. **Benchmark & Evaluation Results:** Scientific dissertation quality. Restrained, harmonious comparison bars for baselines (B0 through B3), latency SLA performance tables (< 20ms target), and safety ablation cards.
