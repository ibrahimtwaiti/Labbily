# Labbily LTEES — local development tools

A lightweight Python 3.12+ standard-library foundation for P10; not part of the SaaS runtime. No new dependencies, cloud resources or workflow triggers are introduced. The existing AGENTS.md, CLAUDE.md, quality skill, QA scripts and CI remain authoritative. This is a starter implementation, not a claim that WP-00 or any P10 workpack has passed.

## Start in an isolated development checkout

From the repository root, verify the actual branch and HEAD, PR #58/#51, current project rules and canonical docs/blueprint/v1.0/STATE.md. The development handover path named in P10 was not found on the verified base; locate the real handover with git ls-files and reconcile the discrepancy. Never substitute a stale snapshot for live Git. Work directly on the owner-designated docs/blueprint-v1.0 branch for P10 only. Do not create a P10 task branch or work on main. Coordinate one writer at a time; fetch and fast-forward only, never reset or force-push over newer work.

```sh
python -m unittest discover -s tests -p test_ltees.py -v
python tools/ai-engineering/ltees.py validate
python tools/ai-engineering/ltees.py inventory
python tools/ai-engineering/ltees.py next
python tools/ai-engineering/ltees.py context --include skills
python tools/ai-engineering/session_manager.py
```

The last command is dry-run. Open the task's code using targeted searches and actual dependency analysis. The source is preserved in docs/blueprint/v1.0/P10/MASTER-ORIGINAL.md. workpacks.json maps every source line, including shared policies and optional sections; plugin-routing.json lists candidate capabilities, not verified installations. Use CLAUDE.md and AI-TOOLCHAIN.md for precise routing. Consult P10.12 and the existing quality audit for relevant acceptance tests. No global re-audit at each task.

## Commands

- validate: verify total specification coverage and dependency ordering.
- next: show the next dependency-ready task; does not mark completion.
- context: print common policy plus the active task section. Add --include skills or --include quality when needed.
- matrix: emit line-level traceability JSON with all statuses initially unverified. Store outside the repository or in ignored QA reports; do not feed the whole matrix to every session.
- inventory: list project skill/agent names and presence of configs; actual runtime plugin accessibility, MCP permissions, versions and hooks still require explicit verification.
- affected --base SHA: classify changed files into suggested suites. This is advisory, not a complete dependency analysis or substitute for the current CI.
- usage PATH: extract available counters from a compatible Claude JSON result. Unknown fields are not assumed to be zero.
- checkpoint TASK EVIDENCE_PATH: record the completed task, committed SHA and gate evidence references in docs/blueprint/v1.0/P10/progress.json. Validate ancestry and unchanged specification at every resume.

## Checkpoint protocol

Run real targeted tests and required phase gates, review the diff, and commit the implementation and canonical STATE.md first. Create the evidence JSON outside the checkout. Use the exact gate strings returned by next. Each value must point to real, reviewable sanitized evidence (test command, count/result, CI run ID, ADR path or comparable artifact). Do not include credentials, customer data, private preview links or raw logs in Git. Example schema (placeholders; not actual evidence):

```json
{
  "task": "<active task id>",
  "sha": "<actual full committed HEAD>",
  "status": "passed",
  "blockers": [],
  "gates": {
    "<exact first gate>": "<real evidence reference>",
    "<exact other gate>": "<real evidence reference>"
  }
}
```

```sh
python tools/ai-engineering/ltees.py checkpoint TASK /path/outside/repo/evidence.json
git add docs/blueprint/v1.0/P10/progress.json
git commit -m "P10: record verified workpack checkpoint"
python tools/ai-engineering/ltees.py next
```

Checkpoint validation checks structure, SHA, ancestry and gate attestation, not the truth of a test claim. Independent review and existing CI remain necessary. Do not mark partial or blocked work as passed. Commit progress separately to avoid a self-referencing SHA. If the plan changes, reconcile the fingerprint and previous evidence explicitly; do not delete progress to evade a gate.

## Fresh session runner (experimental, opt-in)

session_manager.py provides a bounded sequential adapter for an installed Claude Code CLI. It checks the installed help, refuses common live-service/API credentials, starts one new non-interactive session per task, parses available usage counters, and stops on missing checkpoints, dirty worktrees or errors. Default mode is dry-run. It neither installs a model nor enables new paid API use. Never use permission bypass. It has not been exercised against the owner's Claude runtime yet.

Only after validating the environment and explicitly confirming independent sandbox/credential/network restrictions:

```sh
python tools/ai-engineering/session_manager.py --execute --isolated-environment-confirmed --max-sessions 1
```

Increase the bounded session count only after a successful pilot and review of real evidence. The runner does not push, merge or deploy; it instructs the agent not to perform these actions. Those instructions and the credential preflight are not a security sandbox. Enforce external permissions, clean isolated databases and blocked production resources independently. If Claude Code cloud cannot launch a CLI child process or lacks authenticated headless support, use next/context/checkpoint in fresh cloud sessions instead. No workaround through paid APIs, credentials or quotas.

## Remaining WP-00 acceptance

Before declaring WP-00 complete: verify live plugin inventory and permissions, run and extend unit/integration tests (including failure, stale checkpoint and clean-resume scenarios), prove the runner in the real environment, refine test selection against project dependencies, implement structured test reporting using existing QA reporters, validate an actual independent quality gate, measure comparable tasks with/without the toolkit and account for cache read/write separately. Do not claim a token saving percentage before measuring it. Add project-specific indexing or automation only when the pilot demonstrates a need. Update AI-TOOLCHAIN.md, STATE.md and relevant ADRs with facts. Do not change application architecture or identity merely to save agent tokens.

All work remains development-only. No production modification, main merge, paid services or real customer data. Staging changes require the P10 safety gates and any necessary explicit owner approval under existing project rules.
