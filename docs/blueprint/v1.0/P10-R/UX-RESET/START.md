# OWNER DIRECTIVE — P10-R UX RESET
Status: design rejection; technical P10-R work is retained. Branch: `docs/blueprint-v1.0`, PR #51.
Baseline reported: deployed `b0525c1`, report/checkpoint `2af80a2`; fetch and verify current remote once.

## Read order (mandatory)
1. This file.
2. `DESIGN-CONTRACT.md` and `PILOT.md`.
3. Only the relevant existing AGENTS.md, CLAUDE.md, STATE, LTEES and policy entry points. Do not reread the previous P10-R specification: its conflicting design decisions are superseded here.
4. Do NOT read `ROLLOUT.md` or implement its work until the owner explicitly approves the pilot.

## Execute pilot only
Implement two real routes: Organization / General and Template Library, with one coherent new workspace shell and shared component system scoped to pilot routes. Preserve existing P10/P10-R functional work, especially Lead Forms, widget and tenant isolation. Do not rebuild the backend except for proven missing requirements. Use the exact contract; freedom is in engineering, not in changing the specified layout or interaction. Color-only changes are a failure. No third pilot page, broad rollout, P11, main merge or production change.

Use existing LTEES, targeted inspection, focused tests and concise evidence. No competitor browsing, screenshots/video ingestion, visual comparisons, image-generation tasks, unnecessary agents, repeated whole-repo scans or repeated full suites. Run mandatory checks for a safe Preview; do not skip required gates. Respect current tool permissions, hooks, SSO, staging isolation, no new paid resources. The prior governed non-production authorization remains within its documented scope; do not make policy expansion a separate task or bypass a restriction. Use existing staging only, with validated additive migrations if necessary.

Deploy one protected pilot Preview at the exact CI-green SHA, after required authorization if any. Report URL, SHA, actual tests, missing functions and blockers, and set a dedicated `PILOT_AWAITING_OWNER_APPROVAL` checkpoint (not accepted). If deployment is blocked, report the exact blocker and stop. If authenticated checks cannot be performed, report them pending. Do not infer design approval from CI or automate it. STOP after this pilot; await owner approval in a separate instruction. No background polling loops or repeated status narration.

The owner will approve the two actual screens or give a single consolidated correction. Only explicit pilot approval authorizes reading and executing `ROLLOUT.md`.
