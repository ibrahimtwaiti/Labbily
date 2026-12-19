# ADR-002 — Frontend architecture: evolve in place, no framework rewrite

- **Status:** Accepted for development under the P10 engineering authority (2026-12-05). Reversible per step.
- **Deciders:** P10 engineering lead; owner informed through STATE.md. No new cost, service or production change.
- **Evidence:** [P10.1 audit](../P10/ARCHITECTURE-AUDIT.md) at `ee41464`.

## Context
The workspace is a static SPA of classic scripts (40 files, 839 KB) with a shell (77 KB gzip JS) plus on-demand route chunks (route totals 81–122 KB gzip), content-addressed immutable assets, abortable route reads and a scoped read cache. Lab performance is good (Lighthouse 97–98, LCP 1.07–1.22 s, TBT ≤ 21 ms) except one layout shift (Channels CLS 0.297, a layout bug, not a framework property). The real costs are maintainability and safety: one global scope (435 top-level names, isolation by IIFE convention), string-template rendering with 823 manual `esc()` calls, two parallel dialog/control systems, and no build step. The quality guarantees to keep: 41 browser specs on three engines, 168 axe checks, Arabic RTL and English LTR, strict CSP (`script-src 'self'`), Python-only production runtime on Vercel.

## Options
| Dimension | A. Next.js (React, SSR) | B. React/Vue/Svelte SPA built with Vite | C. Evolve in place: ES modules + esbuild, safe templating, V3 primitives |
|---|---|---|---|
| Measured performance gain | none expected: LCP/TBT already good; adds hydration JS | none expected; adds a runtime (Svelte smallest) | neutral to positive (bundling, dead code removal) |
| Migration cost | rewrite of ~40 screens + auth/session bridge; Node runtime beside Python | rewrite of ~40 screens; same API | incremental, file by file |
| Infrastructure | new Node function runtime on Vercel (new cost/ops surface, owner approval) | build step only | build step only (esbuild already a devDependency) |
| Risk to tests/a11y/RTL | every spec and axe baseline re-proven at once | same | per-module, existing specs keep passing |
| Two stacks during migration | yes (auth, navigation, i18n) | yes | no |
| Team/agent familiarity | high in general, zero in this codebase | same | high (current code) |
| Reversibility | low | low | high (each step one commit) |

## Decision
Option C. A framework is not rejected forever; it is not justified by evidence now.
1. **Modules and build.** Move workspace scripts to ES modules bundled by esbuild into content-addressed chunks, keeping `ApplicationAssets`, the chunk map and `routeScripts` contract. One module per route plus shared modules; explicit imports replace globals. Classic scripts and modules coexist during migration (`type="module"` chunks are deferred and CSP-compatible).
2. **Safe rendering.** A tiny auto-escaping `html` tagged template (escape by default, explicit `raw()` for trusted markup) for new and migrated code, with a lint-style test that fails on new `innerHTML` interpolations without it. No virtual DOM.
3. **One component system.** Migrate legacy `modal()` (55 uses) and ad-hoc menus to the V3 primitives; delete the legacy path when its last caller moves (P10.5).
4. **Lifecycle rule** for new modules: every listener, timer, stream and fetch has an owner and teardown (AbortSignal), as AGENTS.md requires.

## Consequences
- Easier: dependency graph (also feeds LTEES selection), dead code removal, XSS safety by construction, smaller routes.
- Harder: a build step in dev and CI (`npm run build` before the browser suite); source maps for debugging.
- Revisit (measured triggers): a screen needs client state too complex for modules + DOM (e.g. collaborative editing); or route JS > 200 KB gzip after bundling; or two consecutive workpacks are slowed by rendering bugs a component framework would remove. Then evaluate Svelte or Preact islands per screen first (no SSR runtime).

## Migration and rollback
- Order: build pipeline behind the existing chunk map (no behaviour change, byte-for-byte tests) → shared helpers (`esc`, `api`, i18n) as modules → one route at a time, smallest first, inbox last.
- Each step: affected specs + axe on that route + Lighthouse of that route on both revisions.
- Rollback: revert the step's commit; the chunk map makes old and new chunks interchangeable. No data or schema involvement.
