# P10.0 intake — 2026-12-05

Verified live, not copied from earlier notes.

## Git and PRs
- `docs/blueprint-v1.0` local = remote = `ccb1f99cce8d1a2fe301a8488793e3158180a062` (PR #60 integration commit). Clean tree.
- PR #51 (`docs/blueprint-v1.0` → `main`): open, not merged. Kept open.
- PR #58 (quality engineering: skill, Test Agents, coverage A–D, accessibility CI gate): merged into `docs/blueprint-v1.0`. Its root-cause classes are in `QUALITY-AUDIT.md`.
- PR #55, #56, #57 (route loader `async=false`, settle-before-goto fixture, widget a11y race): merged into `docs/blueprint-v1.0`. Their guarantees stay in force.
- PR #60 (LTEES foundation + `MASTER-ORIGINAL.md`): merged into `docs/blueprint-v1.0`.
- CI on `ccb1f99` at intake: `scope`, `acceptance`, `postgres` passed; `browser` ×3, `accessibility`, `evidence` still running.

## Files named by the specification
| Named path | Actual |
|---|---|
| `docs/blueprint/v1.0/DEVELOPMENT-HANDOVER.md` | **Does not exist.** The live handover is `docs/blueprint/v1.0/STATE.md` (P9-R section and "Next"); `docs/project-knowledge/WORK_HANDOVER.md` is the older 28–29 Nov record that `AGENTS.md` points to. No content is missing: STATE.md carries every decision since P0 |
| `00-MASTER.md`, `codex/WORKPACKS.md`, `QUALITY-AUDIT.md`, `RELEASE-READINESS.md`, `STATE.md` | present under `docs/blueprint/v1.0/` |
| `AGENTS.md`, `CLAUDE.md`, `docs/development/AI-TOOLCHAIN.md` | present |

Resume point inherited from P9-R: owner gate (merge #51, deployment, production migrations 022–033 — D3). P10 is development work on the branch and does not cross that gate.

## Runtime tool inventory (this cloud session, Claude Code 2.1.337)
Checked in the running client (skill list, MCP connection report, `~/.claude/plugins/synced/*/.claude-plugin/plugin.json`), not inferred from files in Git.

| Requested capability | Runtime status | Use in P10 |
|---|---|---|
| Engineering plugin 1.2.0 | 10 skills available (`engineering:architecture`, `system-design`, `code-review`, `testing-strategy`, `tech-debt`, `debug`, `documentation`, …). Its MCP connectors (GitHub, Asana, Atlassian, Linear, PagerDuty) **fail to connect** (agent proxy refuses the hosts); Datadog needs OAuth | ADRs, system design, test strategy. GitHub via `gh api` instead |
| Design plugin 1.2.0 | 7 skills (critique, design-system, handoff, ux-copy, accessibility-review, research). Intercom MCP fails (proxy) | design/components workpacks; project copies in `.claude/skills/` stay the routed versions |
| Frontend Design | project skill `.claude/skills/frontend-design` | all UI |
| Superpowers 7.0.2 (MIT) | 15 skills; one `SessionStart` hook that injects `using-superpowers` (no network, no install) | TDD, systematic debugging, verification-before-completion |
| Product Management | **not installed** in this account (no `product-management:*` skills, `ListPlugins` empty) | not used; product framing from the spec and STATE.md |
| Data | **no Data plugin**; only the `dataviz` skill | charts in reports only |
| Vercel | MCP connector connected (read and write tools) | read-only evaluation; every write tool is blocked by the P10 policy guard |
| Neon | MCP connector connected **in write mode** (destructive tools exposed) | read-only evaluation; destructive/compute/migration tools blocked by the policy guard |
| PostgreSQL | local PG via CI job; `postgres` CI job green | data/migration tests |
| Cloudflare | Workers Bindings MCP, **deprecated by Cloudflare**; no account resources in use | evaluation only, no resources created |
| Playwright Test Agents | `.claude/agents/playwright-test-*`, `.mcp.json` `playwright-test` (Playwright 1.56.1) | coverage generation/repair |
| Labbily Quality Engineering | project skill | failures, flakes, async code |
| Marketing plugin 1.2.0 | installed but out of scope (marketing site is excluded) | not used |

Licences: Superpowers ships an MIT `LICENSE`; the synced Engineering/Design/Marketing plugins ship no licence file in the client cache (Anthropic first-party, account-provided); vendored project skills keep the licences recorded in AI-TOOLCHAIN.md.
