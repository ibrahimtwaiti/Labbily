# Claude Code — working rules for Labbily
`AGENTS.md` is the shared engineering contract for every agent. Claude Code loads it as project instructions next to this file (verified 2026-12-04), so it is not imported here; if a client does not load it, read it first. This file only adds Claude Code tool use. If they ever disagree, AGENTS.md wins; fix the conflict here.

## Resume
1. Read `docs/blueprint/v1.0/STATE.md` and check it against `git log` on the working branch; dated notes are evidence, not live truth.
2. Take the next workpack from `docs/blueprint/v1.0/codex/WORKPACKS.md`; read only the specs it names.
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
| Performance claim | `npm run qa:lighthouse -- <label> <screens>` on both revisions, same machine and runs |
| End of a phase | `/review-pr` (PR review toolkit agents) + full gate suites |

Use only what the task needs. Prefer Playwright Test and scripts over repeated interactive MCP steps.

## Token economy
Targeted reads (grep, line ranges), review the git diff rather than the repo, no re-analysis of finished workpacks or raw reference files, affected tests while working and full suites at phase gates, short reports, large logs and screenshots in `qa-reports/` (ignored) or CI artifacts. Subagents only for phase-end reviews or genuinely parallel work.

## Safety
Never: production DB or Vercel changes, production migrations, merge to main, deploy, force push, secrets or customer data in Git or test artifacts, marketing-site edits, refreshing visual baselines to hide a regression, weakening a test to pass. Read `.env*` files only as `.env.example`.
