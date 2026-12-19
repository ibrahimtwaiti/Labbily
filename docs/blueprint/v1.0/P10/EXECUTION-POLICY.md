# P10 execution policy

Read AGENTS.md and CLAUDE.md first. The full owner-supplied P10 specification is MASTER-ORIGINAL.md. Nothing in the toolkit overrides existing security, quality, tenancy or financial controls.

- Work directly on docs/blueprint-v1.0 under the owner's P10-specific authorization. No separate branch or PR per workpack. Coordinate one writer, resolve live refs before resuming, use fast-forward only, and stop on divergence; never reset or force push newer work.
- Keep the canonical Blueprint STATE.md and the P10 progress checkpoint aligned with committed implementation and actual test evidence.
- Keep the original specification immutable except for explicit, documented owner-approved reconciliation; the plan covers all lines. Read active slices; expand relevant sections when engineering dependencies require it.
- Use existing QA, accessibility, security and review tools. A passing structural checkpoint is not a passing test suite.
- Inventory available plugins at runtime; reuse existing tools, verify licensing, hooks, permissions and actual accessibility. Never auto-install, run all reviewers or send source/customer data to external services unnecessarily.
- Choose the model and reasoning level for engineering quality. Do not automatically switch to a paid API or assume all model aliases are available.
- Fresh sessions should be started at safe checkpoints; do not rotate indiscriminately or repeatedly replay the same task. Reuse cache where supported; measure actual consumption.
- No production actions, main merge, real data, live Meta/AI/payment operations or additional charges. The runner is not a security boundary; use isolated credentials, permissions and environment.
- If a workpack fails a gate, is blocked or requires external approval, preserve evidence and stop that workpack. Do not fake completion. Update the task graph only with a documented rationale and preserved coverage.
- Record new tools and important architecture decisions in AI-TOOLCHAIN.md and ADRs, with objective measurements and rollback options.
