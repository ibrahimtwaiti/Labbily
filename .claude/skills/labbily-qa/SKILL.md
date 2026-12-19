---
name: labbily-qa
description: Labbily visual, accessibility and performance QA. Use when changing workspace UI (P8 and later), before and after a redesign, or when a change claims a performance or accessibility effect. Runs the project's axe-core, visual regression and Lighthouse suites on the isolated browser fixture.
---

# Labbily QA suites

All suites run on `scripts/browser_server.py` (synthetic data, its own database). Never point them at production.
In the cloud container set `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium`. Reports go to `qa-reports/` (ignored by Git).

| Goal | Command | Notes |
|---|---|---|
| Accessibility | `npm run qa:a11y` | axe-core WCAG 2.2 AA tags, ar/en × light/dark × desktop/tablet/mobile. Fails on serious/critical. Add `-- -g "inbox"` to narrow |
| Visual baseline | `npm run qa:visual:baseline -- <ref>` | renders the reference revision in a temporary worktree |
| Visual compare | `npm run qa:visual` | diffs in `qa-reports/html`. Refresh baselines only for an intended, documented change |
| Lab performance | `npm run qa:lighthouse -- <label> <screen ...>` | median of `LH_RUNS` (3); compare labels from the same machine only |

Screens and sign-in live in `tests/qa/screens.cjs`; add a screen there when a new workspace route ships.
Automated axe results are a floor: keep keyboard, focus and screen-reader journeys in `tests/browser`.
Lab numbers are not Vercel CPU, Neon compute or field Web Vitals; say which one a claim uses.
