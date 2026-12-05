---
name: labbily-quality-engineering
description: One protocol for any failing, flaky or engine-specific test in Labbily (unit, PostgreSQL, Playwright on chromium/firefox/webkit, axe, visual, Lighthouse) and for phase-gate reviews. Use as soon as a CI job or local run fails, a test is called flaky, a WebKit/Firefox-only failure appears, or before claiming a fix, so the work goes root cause → one fix → bounded verification instead of repeated isolated debugging cycles.
---

# Labbily quality engineering

AGENTS.md wins over this file. Suites and their commands: `labbily-qa`. This skill decides *how* to debug and verify.

## Protocol (one pass, no loops)
1. **Read the evidence once.** Failing job log → first error, the spec line, the project. Pull only that:
   `gh api repos/{o}/{r}/actions/jobs/{job}/logs | sed 's/\x1b\[[0-9;]*m//g' | grep -nE "✘|Error|Expected|Received|›" | head -40`
   (log URLs can redirect to a blocked blob host; retry ≤3 times, then use the run's artifacts).
2. **Reproduce on the failing project only**, once: `npx playwright test <spec>:<line> --project <p> --trace off`.
   No local repro after 3 runs → do not loop; instrument instead (step 3) or report.
3. **One discriminating probe.** Write a hypothesis that a single measurement can refute (state of the DOM, animations,
   `aria-busy`, pending timers, network, console) and log it from a throwaway `zz-probe.spec.cjs` (delete before commit).
   A rejected promise or error from the probe is evidence: read it before changing anything.
4. **Classify** — product defect, test synchronisation, or environment — and fix at the lowest shared layer that owns it
   (the product first if users can hit it; `tests/browser/fixture.cjs` for cross-spec browser behaviour; the spec last).
5. **Verify within budget:** the target ≤10 repeats (`--repeat-each`), neighbours in the same spec once, then **one** full CI
   run on the PR. Wait for CI in one background command; do not poll in the foreground or re-run jobs to fish for green.
6. **Stop rule:** two refuted hypotheses on the same failure, or a fix that needs out-of-scope or broad refactoring →
   stop and report evidence, what was ruled out and the proposed next step to the owner. Record unexplained one-offs as
   known observations in `docs/blueprint/v1.0/RELEASE-READINESS.md`, not as new cycles.

## Deterministic waits (allowed) vs banned
| Allowed condition | Example |
|---|---|
| Route rendered | `.app-main[aria-busy]` gone (fixture `page.goto` already waits) |
| Debounced render landed | assert the value the last edit produces (e.g. the new title in the preview) |
| Animations finished | `el.evaluate(h => Promise.all((h.shadowRoot ?? document).getAnimations().map(a => a.finished)))` |
| Web-first assertions | `toBeVisible`, `toHaveText`, `toHaveCount`, `expect.poll` on app state |
Banned: `waitForTimeout`/sleep, `networkidle`, `force: true`, `test.skip/fixme`, loosened assertions, removed axe rules or
tags, refreshed baselines to hide a diff, raised timeouts as the fix.

## Known traps (already fixed — reuse, do not rediscover)
- WebKit keeps `scroll-behavior:smooth` animating through Playwright scrolls → fixture `smoothScroll:false` default (PR #55).
- WebKit reports a cancelled `fetch` as `pageerror` "access control checks" → fixture `goto` waits for the rendering route (PR #56).
- Route chunks: ordered `async=false` loading in `route-loader.js`; do not reintroduce preload hints.
- A debounced preview re-render on `change`/blur replays animations under axe → skip unchanged renders (PR #57).
- A scan during an animation or re-render can pass locally and fail in CI (local probes at opacity 0.3–0.7 passed): wait for rest.

## Tools (use the minimum)
| Need | Use |
|---|---|
| Fix a failing Playwright test | `playwright-test-healer` agent (project-patched: 3 attempts, no fixme/waits) or do it inline |
| Plan/generate new browser coverage | `playwright-test-planner` → `playwright-test-generator` (seed: an existing `.spec.cjs`) |
| Quick look / deep interactive debug | `playwright-cli` skill / Playwright MCP |
| Review a diff | `/code-review`; auth, tenancy, public endpoints, uploads → `/security-review` |
| Phase gate | `/review-pr` (toolkit agents: code-reviewer, silent-failure-hunter, pr-test-analyzer, comment-analyzer) |
| Superpowers plugin, if enabled | `systematic-debugging` for steps 1–4, `verification-before-completion` before reporting |
| a11y / visual / perf claims | `labbily-qa` suites; `accessibility-review` for WCAG reasoning |

## Report (short)
Cause (with the evidence line), fix (files), verification (local n/n per project, CI run id + result), anything left open.
