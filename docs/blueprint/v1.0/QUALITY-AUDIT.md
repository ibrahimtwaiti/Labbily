# Quality audit — shared root causes (2026-12-05)

Scope: CI history of `Labbily checks` from 2026-12-02 to 2026-12-05 (46 failed runs, 78 failed jobs, logs read once; counts below are failed runs per test and engine) and a
targeted, risk-based read of the shared front-end layers. Method and rules: `.claude/skills/labbily-quality-engineering`.
Status at writing: every class below is fixed on `docs/blueprint-v1.0` (`e6210a4`); its last failure predates the fix.

## 1. CI failures grouped by verified root cause
| # | Root cause | Kind | Failing tests (engine, count) | Fixed by | Regression test |
|---|---|---|---|---|---|
| 1 | Smooth document scrolling keeps moving the page between press and release | test infra (WebKit + Playwright) | component-gallery ar/en (wk 4), agents :2/:34/:64/:78 (wk 6), focused-workspace (wk 3), workflow-graph (wk 3), workspace-operations (wk 2) | `14e27ab` fixture `smoothScroll:false` | gallery/agents specs on WebKit |
| 2 | Document navigation while a route still renders cancels its reads; WebKit reports it as a `pageerror` | test infra | service.spec :3 (wk 7) | `9521e2d` fixture `goto` waits for `aria-busy` | `route-lifecycle.spec.cjs` (2 tests) |
| 3 | Failed `<link rel=preload>` reused by a script fires neither load nor error | **product** (WebKit) | route-assets :3/:57 (wk 5, ff 3, cr 1), provider-console (wk 3) | route loader `async=false`, no preload hints | route-assets calendar-chunk failure |
| 4 | Debounced preview re-render on blur replaces the open panel during an axe scan | **product** + test sync | wa-widget :14 (wk 1) | `6d32b74` skip unchanged renders | wa-widget :14 waits for `animation.finished` (old code: AbortError) |
| 5 | Session switch: a second tab's in-flight read got 401 and fell back to /login | **product** | organizations (cr 2, ff 1) | `b1091f4` identity-pending window | organizations.spec holds a stale read |
| 6 | Reduced-motion change event swallowed after a `.matches` read (Chromium) | **product** | motion :135 (cr 1) | `b1091f4` second MediaQueryList | motion.spec (old code 4/4 fail) |
| 7 | Draft save on `pagehide` used a plain fetch that WebKit refuses | **product** | drafts lost on WebKit (found while fixing 8) | `b1091f4` `keepalive` | draft-before-leave test |
| 8 | Test design: reload cut off a pending read; Linux WebKit has no `mediaDevices` | test | inbox-composer :23/:65/:113 (wk 4, 4, 3) | `b1091f4` | same specs |
| 9 | Clock read twice across a second boundary (86399 → 86400 s) | test | test_channel_policy (2) | `afeaa42` frozen clock | the test itself |
| 10 | Tablet layout (P8e) not reflected in tests; one browser job over its 18-min budget | test + CI | inbox-crm :12 (ff 9), service V2 :3 (ff 8) | `27052d4` | per-project jobs |
| 11 | R4 test-design faults (contrast token pair, calendar) | test | contacts-contrast, workspace-design, collection-feedback, meta (all engines, 1–6) | `0a1e014`, `133ba65` (attributed from commit notes, not re-verified) | same specs |
| — | Unexplained: focused-workspace :97 ar timed out once in 30 local WebKit runs | observation | — | not classified | RELEASE-READINESS |

Product defects: 3, 4, 5, 6, 7 (five). Test or CI infrastructure: 1, 2, 8, 9, 10, 11. Scheduled production workflows on
`main` (health, queue health, retention, backup) also failed in this window; they are production operations and are out of
scope here (owner action).

## 2. Shared-layer review (targeted reads)
| Area | Finding | Risk |
|---|---|---|
| Route loading, navigation, fetch cancellation, stale responses | `routeReads.signal`, `routeVersion`, `aria-busy`; search/paging use abort + turn counters + `isConnected` (customers.js, service.js) | low |
| Timers and debounce | 7 debounced writers; only the WhatsApp preview rebuilt live UI (fixed). agents.js autosave shows errors in its status line | low |
| Global listeners | bound once per shell or guarded (`dataset.commandKey`); no per-render accumulation found | low |
| Dialogs and drawers | `dialog.v3-drawer` and `.v3-sheet` animate in (0.2 s); the `qa:a11y` suite scans with reduced motion | low |
| Animation lifecycle | entrance animations on menus, drawers, graph drawer; reduced-motion respected in CSS | low |
| Time-dependent tests | browser: `page.clock` where time matters; Python: real clock only with ≥30-day margins | low |
| Traces | `trace:'retain-on-failure'`, screenshots on failure, `retries:0`, report + `test-results` uploaded per project: network, DOM snapshots, console and action timing are captured | ok |

## 3. Missing coverage (no defect proven)
1. **Smooth scrolling is never exercised** now that the fixture defaults to instant scrolling: no spec opts back in.
2. **Animated state is never scanned on purpose**: axe runs at rest (correct), but no test asserts that an entrance animation
   ends visible and focusable in each engine.
3. **The full axe matrix (`qa:a11y`) is not a CI gate**: only `wa-widget` runs axe in `Labbily checks`; `visual-evidence`
   collects screenshots and never fails.
4. **Rapid in-app navigation during a render** is covered for one route (`route-lifecycle`); the shared `goto` wait means
   document navigations mid-render are covered only by that spec.

## 4. Proposed fixes (need owner approval; none is a broad refactor)
| # | Change | Files | Risk | Cost |
|---|---|---|---|---|
| A | One spec opting into `smoothScroll:true`: anchor and `scrollIntoView` targets end in view (wait on `scrollend`) | new `tests/browser/scroll-behaviour.spec.cjs` | low | ~10 s per engine |
| B | Entrance-animation test: open drawer/sheet/widget panel, await `getAnimations().finished`, assert opacity 1 and focus inside | new spec | low | ~15 s per engine |
| C | Add `qa:a11y` (Chromium, ar/en × light/dark, desktop + mobile) as a CI job on `labbily/static/**` changes | `.github/workflows/ci.yml` | low (may surface real violations) | CI minutes: owner decision |
| D | Rapid-navigation spec over 3 heavy routes (inbox, agents, workflows): click away mid-render, assert no `pageerror`/`unhandledrejection` | extend `route-lifecycle.spec.cjs` | low | ~20 s per engine |

## 5. Tools used and configured
`labbily-quality-engineering` skill (new), Playwright Test Agents planner/generator/healer (`@playwright/test` 1.56.1, healer
patched), existing review agents (code-reviewer, code-architect, silent-failure-hunter, pr-test-analyzer, code-simplifier),
Playwright MCP, axe-core, Lighthouse, Context7, `labbily-qa`. Superpowers: offered as a plugin from the Anthropic directory
(upstream `obra/superpowers`); enabling it is the owner's choice.
