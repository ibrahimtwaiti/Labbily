# Claude Code — working rules for Labbily
`AGENTS.md` is the shared engineering contract for every agent. Claude Code loads it as project instructions next to this file (verified 2026-12-04), so it is not imported here; if a client does not load it, read it first. This file only adds Claude Code tool use. If they ever disagree, AGENTS.md wins; fix the conflict here.

## Resume
1. Read `docs/blueprint/v1.0/DEVELOPMENT-HANDOVER.md` (orientation) and `docs/blueprint/v1.0/STATE.md`, and check them against `git log` on the working branch; dated notes are evidence, not live truth.
2. For P11 Revision 3 use only `docs/blueprint-v1.0` and existing PR #51. Follow the P11 intake in STATE.md and the verified package's `P11/START-P11.md`. Use LTEES `next` and `context` after checking the active phase. Preserve prior checkpoints, keep #51 open and stop for owner acceptance at Q08. P11 is closed. The 2026-12-13 start directive extends this branch exception to P12 development. Follow P12/START.md and EXECUTION-POLICY.md. Stop at P12_OWNER_REVIEW_READY or a precise blocker.
3. Run the cycle: implement → affected tests → review → commit → push → update STATE.md → next workpack. Continue without asking when the work is inside the approved scope; stop only for the gates in AGENTS.md (owner decision, new cost, production action, critical security risk, real blocker).

## Tools (details, versions and verification: `docs/development/AI-TOOLCHAIN.md`)
| Task | Use |
|---|---|
| Any UI, design system, iconography, motion, states | `frontend-design` skill, then Playwright (MCP to look, Test to prove) |
| Page redesign (P8 amendment 1: structural, not cosmetic) | + new markup and components with old CSS removed; the visual gate in spec 10 (before, reference, after, journey steps); `npm run qa:visual`, `npm run qa:a11y`; a row in `p8/EVALUATION.md` |
| Backend / API / DB change | affected unit tests, PostgreSQL job when SQL changes, `/code-review` on the diff |
| Auth, tenancy, keys, webhooks, public endpoints, AI tools, uploads, billing | `/security-review` + negative tests (two tenants, roles) |
| External library or API detail | Context7 MCP (match the version in package.json / requirements.txt) |
| MCP server or tool integration | `mcp-builder` skill, only when a plain API or existing function will not do |
| Cleanup after a workpack | `/simplify`, then rerun affected tests |
| Failing, flaky or engine-specific test; timers, debounce, fetch, animation or DOM-replacement code; any fix claim | `labbily-quality-engineering` skill: check its known classes and `docs/blueprint/v1.0/QUALITY-AUDIT.md` first, one probe, regression test before the fix, ≤10 repeats, one CI run, stop after two refuted hypotheses |
| Performance claim | `npm run qa:lighthouse -- <label> <screens>` on both revisions, same machine and runs |
| End of a phase | `/review-pr` (PR review toolkit agents) + full gate suites |

Use only what the task needs. Prefer Playwright Test and scripts over repeated interactive MCP steps; for a quick look use `playwright-cli` (skill `playwright-cli`, pinned `@playwright/cli@0.1.25`, see AI-TOOLCHAIN) and keep Playwright MCP for deeper interactive debugging.

### Skill routing (P9-R and later; invoke the minimum set for the part in hand)
| Work | Skills / agents |
|---|---|
| Shared UI, cards, components (`labbily-ui-engineering`) | `frontend-design` to build, `design-critique` on the screenshot, `design-system` when adding or changing a shared component |
| Copy, dates, RTL/LTR (`labbily-rtl-localization`) | + `ux-copy` for alerts, empty states and buttons |
| Accessibility claims | `accessibility-review` (WCAG 2.2 AA) + `npm run qa:a11y` |
| Tasks (`labbily-task-engineering`), widget (`labbily-widget-engineering`), automation (`labbily-workflow-engineering`) | + `labbily-saas-security` for endpoints, uploads, public routes, mentions; `code-architect` / `code-explorer` agents only for a hard architecture question |
| Workpack cleanup | `/simplify` or the `code-simplifier` agent |
| Planning a long workpack | `labbily-token-efficiency` |
P9-R map: R1 feedback → frontend-design, ux-copy, rtl. R2 cards → frontend-design, design-critique, ui, rtl. R3 nav/brand → frontend-design, design-system, ui. R4 components → design-system, frontend-design, accessibility-review, ui, rtl. R5 tasks → task, saas-security, frontend-design. R6 automation → workflow, rtl, frontend-design. R7 widget → widget, saas-security, frontend-design, design-critique. R8 consolidation → design-system, design-critique, accessibility-review, ui, simplifier. R9 → labbily-qa, Playwright Test, visual, axe, Lighthouse, /security-review, /review-pr.

## Token economy
Targeted reads (grep, line ranges), review the git diff rather than the repo, no re-analysis of finished workpacks or raw reference files, affected tests while working and full suites at phase gates, short reports, large logs and screenshots in `qa-reports/` (ignored) or CI artifacts. Subagents only for phase-end reviews or genuinely parallel work.

## Safety
Never: production DB or Vercel changes, production migrations, merge to main, deploy, force push, secrets or customer data in Git or test artifacts, marketing-site edits, refreshing visual baselines to hide a regression, weakening a test to pass. Read `.env*` files only as `.env.example`.
