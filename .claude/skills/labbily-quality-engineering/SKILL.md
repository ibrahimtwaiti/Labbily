---
name: labbily-quality-engineering
description: One protocol for any failing, flaky or engine-specific test in Labbily (unit, PostgreSQL, Playwright on chromium/firefox/webkit, axe, visual, Lighthouse), for async/lifecycle code review, and before claiming a fix. Use as soon as a CI job or local run fails, a test is called flaky, a WebKit/Firefox-only failure appears, or code adds timers, debounces, fetches, animations, dialogs or DOM replacement, so the work goes root cause → regression test → one fix → bounded verification instead of repeated isolated debugging cycles.
---

# Labbily quality engineering

AGENTS.md wins over this file. Suites and commands: `labbily-qa`. Root-cause history: `docs/blueprint/v1.0/QUALITY-AUDIT.md`.
This skill decides *how* to debug, test and claim completion.

## 1. Systematic debugging (one pass, no loops)
1. **Read the evidence once.** Failing job → first error, spec line, project. Pull only that:
   `gh api repos/{o}/{r}/actions/jobs/{job}/logs | sed 's/\x1b\[[0-9;]*m//g' | grep -nE "✘|Error|Expected|Received|›" | head -40`
   (log URLs can redirect to a blocked blob host: retry ≤3, then the `browser-report-<project>` artifact holds the trace:
   network, DOM snapshots, console and action timing).
2. **Check the class table (§5) and the audit first.** A known class is fixed the known way, not rediscovered.
3. **Reproduce on the failing project only**, once: `npx playwright test <spec>:<line> --project <p> --trace off`.
   No repro in 3 runs → do not loop; instrument (step 4) or report.
4. **One discriminating probe.** A hypothesis that one measurement can refute (DOM state, `getAnimations()`, `aria-busy`,
   pending timer outcome, network, console), logged from a throwaway `zz-probe.spec.cjs` (deleted before commit).
   A rejection or error *from the probe* is evidence (an `AbortError` from `animation.finished` = the node was replaced).
5. **Classify** product defect / test synchronisation / environment, and fix at the lowest layer that owns it: the product
   first if a user can hit it, `tests/browser/fixture.cjs` for cross-spec browser behaviour, the spec last.
6. **Stop rule:** two refuted hypotheses, or a fix that needs out-of-scope or broad refactoring → report evidence, what was
   ruled out and the proposed next step to the owner. Unexplained one-offs go to RELEASE-READINESS as known observations.

## 2. Test-driven regression prevention
- Write the deterministic regression test **before** the fix and see it fail for the right reason (old code fails n/n),
  e.g. hold a request with `page.route`, emit the event that races, assert the user-visible outcome.
- Prefer a test that forces the race (held response, `page.clock`, `dispatchEvent('change')`) over `--repeat-each` hunting.
- Stabilised fixture defaults must not hide product behaviour: a scenario that *is* about smooth scrolling, animation or
  rapid navigation opts back in (`test.use({smoothScroll:true})`, default `reducedMotion`, in-app link clicks).

## 3. Async lifecycle checklist (review and fixes)
| Concern | Labbily pattern |
|---|---|
| Fetch cancellation | route reads take `routeReads.signal`; `AbortError` is not a user error; leaving a page uses `keepalive` |
| Stale responses | `routeVersion` / per-widget turn counters checked after every `await`; `el.isConnected` before writes |
| Debounce/timers | one timer per owner, cleared on re-arm and teardown; skip re-renders whose input is unchanged |
| DOM replacement | replacing a subtree restarts animations and drops focus: restore focus, do not rebuild open UI |
| Listeners | global listeners bound once (shell) or with `{signal}`; per-render listeners on nodes that are replaced |
| Promises | no floating promise without `.catch` that shows the error; never `catch(()=>{})` a user action silently |
| Dialogs/drawers | `showModal` + focus into the dialog, `close` returns focus to the opener, Escape and scrim close |

## 4. Cross-browser and accessibility verification
- Projects: chromium-desktop, firefox-tablet, webkit-mobile (iPhone 13). Only WebKit is installed locally here; Firefox runs in
  CI. Engine-only failures are usually timing (§5), not engine bugs — prove which with a probe.
- axe scans run on UI **at rest**: `reducedMotion:'reduce'` (the `qa:a11y` suite) or wait for
  `el.getAnimations()` (shadow roots: `host.shadowRoot.getAnimations()`) `.finished`, after the last debounced render.
  A mid-animation scan can pass locally and fail in CI. WCAG 2.2 AA tags; never remove rules or tags.
- Contrast defects are fixed in tokens/colour logic (e.g. `ink()` in `wa-widget.js`), not in the test.
- Keyboard, focus order and RTL journeys stay in `tests/browser`; automated axe is a floor.

## 5. Known root-cause classes (fixed — reuse, do not rediscover)
| Class | Signature | Fix in place |
|---|---|---|
| Smooth scroll under pointer | WebKit click lands on a moved element / toBeVisible after click | fixture `smoothScroll:false` (PR #55) |
| Cancelled fetch on document navigation | WebKit `pageerror` "access control checks" | fixture `goto` waits for `aria-busy` (PR #56) |
| Failed preload reuse | WebKit route chunk never loads, no retry | `async=false` loading, no preload hints (`route-loader.js`) |
| Reload of a `pushState` entry | WebKit `Page crashed` on the next navigation after `page.reload()` | load the URL with `page.goto(page.url())` (QUALITY-AUDIT) |
| Debounced re-render under a scan/click | axe colour-contrast on a re-mounted node; `AbortError` | skip unchanged renders (PR #57) |
| Unconsumed Escape in an embedded surface | Escape in the widget panel also closes the page dialog around it | `preventDefault` + `stopPropagation` while open (`wa-widget.js`) |
| Hover refresh under a resting pointer | a preview/hover state flips back after a click repainted the list | act on `pointerover` only when the pointer moved (`onPointedAt`, `template-engine.js`) |
| Clock boundary | Python test off by one second at a window edge; browser test off by one minute between two consecutive writes | freeze the clock (`test_channel_policy`); compare with the value the UI is defined to show and pin both sides of the boundary (`inbox-conversation-space` "straddle a minute") |
| Global rule leaking into a component | a grid item named for another grid (`grid-area`) adds implicit tracks; a broad `button:not(...)` rule paints a component's buttons | scope named areas to their grid; exclude the component prefix from shared button rules; assert geometry (width, row, position), not only counts (P10-R R2) |
| Session switch race | stale 401 → /login in a second tab | identity-pending window (`b1091f4`) |
| Missing device APIs in Linux WebKit | `navigator.mediaDevices` undefined | stub in the spec (`b1091f4`) |

## 6. Deterministic waits (allowed) vs banned
Allowed: web-first assertions on the outcome (`toHaveText` of the value the last edit produces), `aria-busy` gone,
`getAnimations()…finished`, `expect.poll` on app state, `page.waitForResponse` for a request the step triggers.
Banned: `waitForTimeout`/sleep, `networkidle`, `force:true`, `test.skip/fixme`/quarantine, loosened assertions or removed
axe rules, refreshed baselines to hide a diff, raised timeouts as the fix, swallowing `pageerror`/console errors.

## 7. Tools — invoke the minimum for the issue in hand
| Need | Use |
|---|---|
| Failing Playwright test | inline protocol; `playwright-test-healer` agent only for mechanical locator/sync repairs (patched: 3 attempts, no fixme/waits) |
| New browser coverage | `playwright-test-planner` → `playwright-test-generator` (seed: an existing `.spec.cjs`; convert output to `.cjs` + `fixture.cjs`) |
| Look / interactive debug | `playwright-cli` skill / Playwright MCP |
| Library behaviour | Context7 at the pinned version (`@playwright/test` 1.56.1, `@axe-core/playwright`) |
| Shared-layer design question | `code-architect` agent (read-only), once |
| Diff review | `/code-review`; `silent-failure-hunter` when catch/fallback code changed; auth, tenancy, public routes → `/security-review` |
| Test adequacy of a PR | `pr-test-analyzer` |
| Cleanup after a fix | `code-simplifier` / `/simplify`, then rerun affected tests |
| Phase gate | `/review-pr` + full suites |
| Superpowers plugin (if enabled) | `systematic-debugging` (§1), `test-driven-development` (§2), `verification-before-completion` (§8) |

## 8. Evidence-based completion and budget
- Targeted: the scenario ≤10 repeats per affected project, neighbours in the same spec once. More needs owner approval.
- Then **one** full CI run on the PR, awaited in one background command. No re-runs to fish for green, no 600-test cycles.
- Report: cause (with the evidence line), fix (files), regression test (old code fails n/n), verification (local n/n per
  project, CI run id + result), what is still open. Say "verified" only for what was run.
