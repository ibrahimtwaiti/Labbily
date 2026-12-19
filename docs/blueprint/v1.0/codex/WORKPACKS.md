# Workpacks — incremental delivery and token budget
All phases in scope, but this order is proposed. Reuse existing verified work and mark its IDs instead of rebuilding. Parallelize only independent tasks with coordinated contracts. No production deployment here.

| Pack | Scope / read only | Dependencies | Gate / output |
|---|---|---|---|
| P0 | README + 00-MASTER + existing AGENTS/project knowledge relevant headings | latest repo | compact SHA/inventory/gap map + proposed branch boundaries; no source dump |
| P1 | 01 + 08 relevant sections; WS-01..13 | P0 | shell/auth/tenant/RBAC/design, T19/T26/T31/T34; identify migration blockers |
| P2 | 02 + 07 data/event portions; IN/CRM IDs | P1 | inbox CRM tasks, scoped API/cache/realtime contract, T14/T20/T21/T34 |
| P3 | 03 + 07 API/event; CH IDs | P1/P2 contracts | adapters, policy, sandbox Meta if eligible, T22/T23/T25/T28 |
| P4a | 05 runtime + 07 + contracts/events | P2/P3 policy | durable queue/checkpoints/orchestration; T09–13/T16; prove recovery before builder |
| P4b | 05 UI + 05a node catalog (one category at a time) | P4a | graph registry/editor, deterministic nodes first, then integrations; T01–03/T07/T17/T33 |
| P5 | 04 + 05 interop only + AI node subset | P4a/P4b contracts, P2/P3 | agent/KB/tools, bidirectional, multi-agent guarded, T04–08/T13–16/T28/T32 |
| P6 | 06 + 03 integrations + 07 | P1–P5 stable contracts | campaigns, reporting, billing/usage, support, referral gated, T24/T25/T27/T31 |
| P7 | 09 + 08 + current state | all in-scope work | latest staging candidate, full suite, performance/migrations/rollback, external gate list; owner approval required for merge/deploy |
| P8-SETUP | `docs/development/AI-TOOLCHAIN.md` + CLAUDE.md | P7 candidate | pinned skills/agents/MCP/QA tools, smoke-verified; pre-P8 visual, axe and Lighthouse baselines |
| P8a–P8l | 10 (one sub-pack at a time) + 08 design/performance | P8-SETUP | visual transformation of the authenticated workspace: frontend-design + Playwright for each sub-pack; `qa:visual` (before/after), `qa:a11y`, affected functional suites; `qa:lighthouse` against the pre-P8 baseline at P8l; then the P7 gates rerun on the new candidate; owner approval for merge/deploy |
| P8-R (amendment 1) | 10 §Amendment 1 + p8/REFERENCE-STUDY.md | P8a–P8c | radical structural redesign: P8d-R shell, P8e-R inbox, P8f CRM, P8g automation builder, P8h AI agents, then P8i–P8l; each screen passes the visual acceptance gate, recorded in p8/EVALUATION.md, with screenshots from the `visual-evidence` workflow; new markup and components, with old CSS removed rather than overridden |
| P9 / P9-R | 11 + p9/OWNER-FEEDBACK-MATRIX.md | P8 | staging preview and owner refinement R1–R9 — delivered (STATE.md) |
| P9-Q | `.claude/skills/labbily-quality-engineering` + QUALITY-AUDIT.md | P9-R | root-cause stabilization, coverage A–D, accessibility CI gate — merged (PRs #55–#58) |
| P10 | `P10/MASTER-ORIGINAL.md`, `P10/START-P10.md`, `P10/workpacks.json` | P9-Q | Advanced UI/UX Modernization & Functional Expansion — **in progress** (intake, WP-00, P10.1 done; live state: `ltees.py status`) |
| P11 Revision 3 | [Start](../P11/START-P11.md) · [Intake](../P11/INTAKE.md) | P10-R closed | P11.0–12 on PR #51 only. Written evidence and final owner Q08 review. |

## Avoid token waste
- P0 inventory once at a recorded SHA; after new commit read `git diff --stat` and relevant paths, not whole repo. Cache findings as short state keyed to commit.
- Routine tasks: `git`, `rg`, schema validation, formatter, migration check, pytest/Playwright or project-native commands. Run tests locally/CI; summarize failure excerpts only, keep full logs as CI artifacts. Avoid manually copying schema files into chat. Deterministic scripts generate inventories and check completeness; do not generate repeated natural-language reports.
- One workpack per context; load no more than required modules; select low/medium effort for deterministic implementation where suitable, higher only for complex design/security/concurrency. Use smaller targeted context not lower quality on critical tasks.
- Do not make AI model calls in development fixtures unless explicitly testing provider; stub in tests, sandbox actual with budget. No new costly service or constant poll to simplify code. Work efficiently rather than skip testing.
- At each gate one concise state update: 10–20 lines; include SHA and evidence links. Use failures to decide next focused change. Parallel work: one contract owner, disjoint files, integration check; stop collision not all independent work.
