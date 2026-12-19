# Quality audit — shared root causes (2026-12-05)

Scope: CI history of `Labbily checks` from 2026-12-02 to 2026-12-05 (46 failed runs, 78 failed jobs, logs read once; counts below are failed runs per test and engine) and a
targeted, risk-based read of the shared front-end layers. Method and rules: `.claude/skills/labbily-quality-engineering`.
Status: every class below is fixed on `docs/blueprint-v1.0` (audit at `e6210a4`; coverage A–D and defect 12 merged with PR #58 as `b54651e`).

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
| 12 | Escape inside the WhatsApp widget panel also closed the page dialog around it (the builder drawer, or a customer's own modal) | **product** | found by the new entrance-animation spec B (old code fails 2/2 on Chromium) | wa-widget.js consumes Escape while the panel is open | `entrance-animation.spec.cjs` |
| 13 | Messages written in the same second came back in random order: the thread sorts by `(created_at, id)`, `created_at` has one-second resolution and message ids were random `uuid4` | **product** | inbox-conversation-space :82 (cr 1, gate `cc12c66`); P10.4 jump-to-latest probe | `labbily.db.message_id()` (nanosecond prefix, same 32-hex shape) at all nine message inserts; no migration, older same-second pairs keep their stored order | `tests/test_message_order.py` (old code 3/3 fail, fix 10/10), the browser test 10/10 |
| 14 | A late webhook repeats an earlier day further down the thread; both separators were keyed `day:<date>` and each live re-render left an orphan separator (14 rows, 10 keys after three updates) | **product** | found by the P10.4 ordering evaluation (`P10/MESSAGE-ORDERING.md`) | separator key = date + occurrence (`service.js`) | inbox-conversation-space "a late message…" (old code 3/3 fail, fix 10/10) |
| 15 | Hover refresh under a resting pointer took the template preview from keyboard focus: a click repaints the list, then the engine fires `pointerover` on the new node at the same coordinates (WebKit 50+ ms later), which the peek handler read as pointing at the chosen template | **product** | template-library :12 line 37 (ff 1 in gate `20261208T234129`, wk 1 in gate `20261209T141417`; probe under load wk 2/10) | `onPointedAt` in `template-engine.js`: a `pointerover` at the last pointer position is ignored (inbox sender and settings library) | template-library "a pointer resting on the chosen template…" (old code 3/3 engines fail; fix 15/15 spec, :12 wk 10/10, probe wk 10/10) |
| 16 | Minute boundary in a browser test: the inbox row shows the conversation's latest activity (`updated_at`, stamped with the newest message's second), but the test compared it with the first of two consecutive notes; when the notes straddled a minute the row was one minute later | test | inbox-conversation-space :100 (wk 1, CI on `c1453bf`) | the row is compared with the latest note; each bubble is checked on its own; the API invariant `updated_at` = newest note's `created_at` is asserted | new test pins the notes at :59 and :01 of a minute (old assertion 3/3 engines fail with the CI signature; fix 60/60 over three engines, spec 33/33) |
| 17 | Template library collapsed to one 2–52 px column of action-coloured cards, preview below them (owner feedback 1, P10-R R0). Two global rules leaked into a component: the sender's `.tpl-stage {grid-area:stage}` created implicit grid tracks in the library, and the workspace primary-button and hover rules out-ranked `.tpl-card-main {background:none}`. Earlier tests asserted counts and page overflow, not card width or colour | Product (CSS selector scope) | `grid-area` scoped to `.tpl-sender`; `[class*=tpl-]` excluded from the shared button rules like `v3-`; explicit card hover. `template-library-layout.spec` asserts card width ≥ 240 px, inline previews, rows and the panel's position at 390/768/1440/1920 in ar/en, plus axe in light and dark. With the old rule restored it fails 2/2 (cards 2 px wide) | `P10-R R2` |
| 18 | Playwright's WebKit build (libstdc++ assertions) aborts the page when a document that was reloaded from a `history.pushState` entry is left (`std::optional` assertion; any SPA route; probe 2026-12-09) | test infra (WebKit engine) | lead-forms :19 (wk, 3/3 locally) | resume checks load the step URL with `page.goto(page.url())` instead of `page.reload()` | lead-forms.spec (`pushState` + two reloads crashes 2/2; `goto` + two reloads passes) |
| 19 | Whole-suite budget, not a test: the WebKit job stopped at Playwright's 18-min `globalTimeout` with 178 passed, 0 failed, 17 not run (`ef5d3a3`). Same tests ran 1.2–1.5× slower on every engine across CI runs and local containers; an A/B on one machine (`d728e13` vs `a4ce707`, 9 specs × 2) measured 52.8/52.6 s vs 52.3/51.5 s, so no code slowdown. The suite grew by ~35 tests in P10-R | CI capacity | none failed (wk, 17 not run) | `globalTimeout` 25 min, job limit 30 min; the 30 s per-test timeout is unchanged | the next full CI run |
| 20 | Whole-suite budget again, not a test: the WebKit job stopped at the 25-min `globalTimeout` with 240 passed, 0 failed, 33 not run (`4d4be5f`, run 48712093406). The passed tests' own durations sum to 1,463 s (98% of the budget); R10 added ~60 s (component-system, component-consistency) and the same tests took ~20 min on the R07–R08 run, so runner variance makes up the rest | CI capacity | none failed (wk, 33 not run) | `globalTimeout` 32 min, job limit 38 min; per-test timeout unchanged at 30 s. If it grows again, shard the WebKit project rather than raise the budget | the next full CI run |
| 21 | Workspace `<details>` menus were positioned by CSS inside their pane's stacking context, so a menu wider than its pane went under the 44 px rail (R12.3; quick filters 280 px in a 248–264 px pane) | **product** | found by the owner; r123-overlays probe: `.ws-nav-link` hit the quick menu at 1280/1440 (cr, ar and en) | R12.3 shared floating layer (`ui-components.js`: top layer, flip, rail-aware clamp) | r123-overlays (old code fails desktop and laptop quick-filter cases) |
| 22 | Placement measured mid-animation: the `ws-pop` entrance scale made `getBoundingClientRect` report 262–267 px for a 272 px panel | **product** (found while building 21) | r123-overlays width (cr) | measure with `animation:none`, restart after promotion | r123-overlays waits for `getAnimations().finished` |
| 23 | Firefox keeps an animation `running` at `currentTime 0` on a panel inside a still-closed nested `<details>` (not rendered), so waiting for every subtree animation never ends | test sync (Firefox) | r123-overlays nested dialog (ff, every run) | wait only for animations whose target `checkVisibility()` | same spec |
| — | Linux WebKit (iPhone emulation) sometimes delivers pointerdown/mousedown/pointerup/mouseup but no `click` for the first click after two switch toggles and Escape in the inbox quick filters; hit-test correct, nothing in the top layer | observation (engine) | zz-probe 2/10 on R12.3 code **and** 2/10 on base `7e03178` | not classified (stop rule: two refuted hypotheses — panel not promoted, node replaced) | r123-overlays keeps the menus in a separate test from the toggles; RELEASE-READINESS |
| — | Unexplained: focused-workspace :97 ar timed out once in 30 local WebKit runs | observation | — | not classified | RELEASE-READINESS |

Product defects: 3, 4, 5, 6, 7, 12, 13, 14 (eight). Test or CI infrastructure: 1, 2, 8, 9, 10, 11. Scheduled production workflows
on `main` (health, queue health, retention, backup) also failed in this window; they are recorded separately in
`OPERATIONS-OBSERVATIONS.md` for an operational audit (owner action).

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

## 4. Coverage added (approved 2026-12-05; no broad refactor)
| # | Change | Files | What it proves |
|---|---|---|---|
| A | Real smooth scrolling (`smoothScroll:true`) | `tests/browser/smooth-scroll.spec.cjs` | smooth is on; a keyboard route change from the end of a long page lands at the top with focus on `#main`; reduced motion switches it off |
| B | Entrance-animation lifecycle | `tests/browser/entrance-animation.spec.cjs` | drawer, phone sheet and widget panel animate with motion and not with reduced motion, end opaque and in place, take focus, and Escape returns it (found defect 12) |
| C | Full `qa:a11y` as a conditional CI job `accessibility` | `.github/workflows/ci.yml` (`scope` emits `interface`) | WCAG 2.2 AA on every screen when `labbily/static/`, `tests/qa/`, server-rendered markup/copy, tokens, the QA config, packages or the workflow change; skipped otherwise |
| D | Rapid navigation Inbox → Agents → Workflows → Reports | `tests/browser/route-lifecycle.spec.cjs` | each superseded read is aborted, late answers paint nothing, no unhandled rejection or page error (removing `routeReads.abort()` fails it) |

## 5. Tools used and configured
`labbily-quality-engineering` skill (new), Playwright Test Agents planner/generator/healer (`@playwright/test` 1.56.1, healer
patched), existing review agents (code-reviewer, code-architect, silent-failure-hunter, pr-test-analyzer, code-simplifier),
Playwright MCP, axe-core, Lighthouse, Context7, `labbily-qa`. Superpowers: offered as a plugin from the Anthropic directory
(upstream `obra/superpowers`); enabling it is the owner's choice.

- 2026-12-11 (R12.2): `r122-attachments` paste test failed on firefox-tablet only ("element(s) not found" for the tray row).
  Probe: a script-made `ClipboardEvent('paste',{clipboardData})` reaches the handler with `clipboardData.files.length 0`
  in Firefox (1 before dispatch); Chromium and WebKit keep the file, and a real user paste keeps it. Class: test
  synchronisation (synthetic event). Fix: the test attaches the same DataTransfer to a plain `paste` Event on every
  engine; assertions unchanged. Old test fails 1/1 on Firefox, new passes 5/5 there and on Chromium and WebKit.
- 2026-12-11 (R12.2): queue test on firefox-tablet received audio with `up-2` and image with `up-1`. The fake numbers uploads
  by grant order. Both files hash and request grants concurrently, so the order is not defined, while the messages went
  out in the correct tray order. Class: test synchronisation (an id-order assumption). Fix: each message must carry the
  upload granted for its own file (matched by MIME type). Order and content assertions are unchanged. The test passes
  8/8 on Firefox and once on Chromium and WebKit.
- 2026-12-11 (R12.2): `test_workspace_csp_allows_only_the_configured_bucket_origin` failed in acceptance once.
  The CSP had no R2 origin. `upload_origin()` cached with an `at=0` sentinel and refreshed only when
  `time.monotonic()-at > 60`. Monotonic time counts from boot, so a machine up for under a minute (a fresh CI runner, or
  a cold serverless instance) returned the empty origin, and the workspace CSP would block uploads. Class: **product
  defect** (clock boundary). Regression test: monotonic patched to 5 s. It fails 1/1 on the old code and passes 3/3 on
  the fix (`at=None` until the first read).
