# P10.1 — Engineering and architecture audit (baseline at `ee41464`, 2026-12-05)

Method: deterministic counts (`python tools/ai-engineering/arch_metrics.py`, rerun after every change), the project's Lighthouse runner on the isolated fixture (`npm run qa:lighthouse -- p10-baseline`, desktop, simulated throttling, median of 3, this container), and targeted code reads. Counts come from regular expressions: indicators to compare between revisions, not proofs. Decisions: [ADR-002](../adr/ADR-002-frontend-architecture.md), [ADR-003](../adr/ADR-003-workspace-css-architecture.md), [ADR-004](../adr/ADR-004-backend-contracts-and-data-access.md).

## 1. Baseline measurements
### Runtime (Lighthouse 13.7, warm signed-in session)
| Screen | Perf | A11y | LCP ms | CLS | TBT ms | Scripts | JS KB | CSS KB | Requests |
|---|---|---|---|---|---|---|---|---|---|
| home | 97 | 100 | 1168 | 0 | 0 | 11 | 259 | 305 | 39 |
| inbox | 97 | 98 | 1218 | 0 | 2 | 14 | 397 | 305 | 45 |
| contacts | 97 | 98 | 1164 | 0 | 0 | 13 | 286 | 305 | 41 |
| tasks | 97 | 100 | 1177 | 0 | 21 | 12 | 284 | 305 | 40 |
| campaigns | 98 | 100 | 1067 | 0 | 0 | 13 | 285 | 305 | 40 |
| workflows | 98 | 98 | 1069 | 0 | 0 | 15 | 354 | 305 | 42 |
| agents | 98 | 100 | 1069 | 0 | 0 | 13 | 331 | 305 | 40 |
| **channels** | **82** | 98 | 1220 | **0.297** | 0 | 16 | 306 | 305 | 49 |
| reports | 97 | 100 | 1166 | 0 | 0 | 13 | 271 | 305 | 42 |
| settings | 98 | 100 | 1067 | 0 | 0 | 13 | 308 | 305 | 39 |
| billing | 97 | 100 | 1165 | 0 | 0 | 12 | 276 | 305 | 40 |
| support | 98 | 98 | 1069 | 0 | 0 | 12 | 269 | 305 | 39 |
| provider-tenants | 98 | 100 | 1067 | 0 | 0 | 10 | 221 | 305 | 35 |

Against the pre-P8 baseline in AI-TOOLCHAIN.md (same runner and machine type): decoded CSS on every screen grew from 144 KB to 305 KB (×2.1); inbox JS from 282 KB to 397 KB. LCP and TBT stay good. **Channels has a poor CLS (0.297)**, the only failing Web Vital in the lab.

### Static
| Area | Value |
|---|---|
| Frontend files | 40 JS (839 KB), 13 CSS (304 KB) |
| Shell (every page, marketing and workspace alike) | 10 scripts (77 KB gzip), 13 stylesheets (61 KB gzip) including `marketing.css` |
| Route JS (gzip, shell included) | 81 KB (support) to 122 KB (inbox) |
| Rendering | 223 `innerHTML` writes, 421 HTML template literals, 823 manual `esc()` calls, 101 `createElement` |
| Scope and events | 435 top-level names across classic scripts, 166 `addEventListener` vs 10 `removeEventListener`, 9 `AbortController`s |
| Controls | 27 native `<select>` in templates (+155 `select()` helper calls) enhanced by a parallel custom control; 10 native date/time inputs; legacy `modal()` used 55× vs V3 `openDrawer` 4×, `confirmDialog/askConfirm` 18× |
| CSS | 2 511 rules, 3 095 selectors, 756 with ≥4 compounds, 92 id selectors, 18 `!important`, 437 hard-coded colour literals vs 1 725 `var()` uses, 204 custom properties, no `@layer` |
| CSS overlap | 169 selectors defined in more than one file; `.button` in 5 files, `select`/`.card` in 4, `button`/`dialog`/`input` in 3; `workspace-controls.css` alone is 174 KB / 1 391 selectors |
| RTL | 183 logical properties vs 25 physical ones; 18 `[dir=rtl]` overrides |
| Backend | 60 modules, 12.7k lines, 357 routes, 673 SQL statements, 411 transaction blocks, 24 broad `except`, 168 `audit()` calls, 33 migrations |
| Contracts | 53 handlers take `data: dict` (no request schema); 27 Pydantic model references |
| Tests | 44 Python modules (397 tests), 41 browser specs × 3 engines, 4 Node files, 168 axe checks |

## 2. Frontend findings
| # | Finding | Evidence | Severity | Owner workpack |
|---|---|---|---|---|
| F1 | Workspace pages load the marketing-owned global sheets (`styles.css`, `brand.css`, `marketing.css`), which style `button`, `.button`, `.card`, `select`, `dialog` and `input` globally. The workspace counters them in up to five files: the root cause of the cascade growth and of "old vs new component" conflicts | CSS overlap table; 305 vs 144 KB | high (maintainability, visual regressions) | design (ADR-003) |
| F2 | No cascade layers or ownership: specificity decides, so fixes add more specific selectors | 756 deep selectors, 92 ids, 0 `@layer` | high | design (ADR-003) |
| F3 | Channels layout shift 0.297 | Lighthouse | medium (user-visible) | navigation (P10.6 gate "route latency and CLS") |
| F4 | Two dialog systems and two control systems coexist (legacy `modal`/native select vs V3 drawer/dialog/custom combobox mirroring a native select) | counts above | medium | components (P10.5) |
| F5 | String-template rendering relies on manual escaping at each interpolation; one missed `esc()` is an XSS | 823 `esc()` vs 421 HTML templates; CSP is the second line | medium (security by discipline) | components (ADR-002 safe `html` tag) |
| F6 | Classic scripts share one global scope; isolation is by convention (IIFE in `components.js`). No duplicate live name today (the one candidate, `modal`, is IIFE-private) | 435 top-level names | low now, grows with size | ADR-002 module migration |
| F7 | Listener lifecycle mostly relies on DOM replacement (166 add vs 10 remove); route reads are aborted (`routeReads`, 9 controllers) and the quality audit found no accumulation | QUALITY-AUDIT §2 | low | keep; enforce in new modules |
| F8 | `esbuild` is a devDependency but unused; no build step, so no bundling, tree-shaking or module graph | grep | — | ADR-002 |

What works and stays: content-addressed immutable assets, route chunks with ordered loading (#55), scoped read cache with cross-tab invalidation, abortable route reads, bilingual i18n check, logical properties for RTL, and lab performance at 97–98.

## 3. Backend findings
| # | Finding | Evidence | Severity | Owner workpack |
|---|---|---|---|---|
| B1 | Request bodies are untyped (`data: dict`): validation is hand-written per handler and the OpenAPI contract shows `object` | 53 handlers | medium (contract drift, uneven validation) | functional (ADR-004) |
| B2 | Each `transaction()` opens a new PostgreSQL connection (to the Neon pooler); the schema check is cached for a window. Connection setup cost per request on Vercel is unmeasured | `db.transaction`, `check_schema` | unknown until measured | infra-evaluation (ADR-004 measurement plan) |
| B3 | `db.pg_url()` contains the P9 preview pooler hostname (not a credential) | `db.py:75`; STATE "Before merge" | low, release hygiene | infrastructure |
| B4 | Tenant scoping is explicit SQL per query with a central access policy for tickets (`access_policy.py`, D4) and negative tests; there is no row-level security as a second line | 168 of 673 statements name a tenant column directly, the rest scope by joins or owned ids: a regex cannot judge this, the two-tenant tests do | medium (defence in depth) | functional/infrastructure: evaluate PostgreSQL RLS (ADR-004) |
| B5 | 24 broad `except` blocks | count | low; review each for silent failure in the touched modules | per workpack |
| B6 | Module sizes are reasonable for a modular monolith (largest 984 lines); routers per domain exist | largest modules | — | keep |

## 4. Legacy UI audit (sources of conflict)
- Buttons, cards, inputs, selects, dialogs: styled first by the marketing global sheets, then re-styled by `brand.css`, `product-identity.css`, `workspace.css`, `workspace-controls.css` (F1).
- Native selects: kept as the source of truth with a mirrored custom combobox beside them (R4). Correct for forms and tests, but every select renders two controls; the mirror must track option, disabled and value changes.
- Dropdowns/popovers/menus: V3 `openMenu`/`openPopover` exist; menus are still built ad hoc in several screens.
- Dialogs/drawers/sheets: legacy `modal()` (55 uses) vs V3 `openDrawer` and confirm/prompt dialogs.
- Loading and empty states: shared `loading.css` and helpers exist; usage not yet uniform (not counted here).
- Typography and spacing: tokens in `labbily/brand-*.css` (182 colour, 11 type properties), but 437 colour literals remain in CSS.
- Icons: shared semantic registry (P8c).

Rule for every later workpack: rebuild the weak component at its root and delete the old styles only after every dependant moved (tests prove it); no new overriding layer.

## 5. Plan (traceability to later workpacks)
1. design (P10.2–3): ADR-003 — workspace stylesheet set without the marketing sheets, `@layer` order, one token source; before/after visual and axe evidence.
2. components (P10.5): migrate the 55 legacy `modal()` uses and ad-hoc menus to V3 primitives; safe `html` tagged template (ADR-002) for new and migrated rendering.
3. navigation (P10.6): Channels CLS root cause; route latency measurement.
4. infra-evaluation (P10.10): measure B2 on staging-like PostgreSQL; evaluate RLS (B4).
5. functional (P10.9): typed request models for touched endpoints (B1), contract tests.
