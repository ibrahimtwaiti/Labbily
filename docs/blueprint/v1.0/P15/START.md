# P15 — Workspace rebuild with 21st references

**Started 2026-12-18, before P13 owner approval, by owner decision of 2026-12-18.** P13 stays open and under owner review; its status in STATE.md is unchanged.

- Branch: `p15/workspace-21st`, created from `docs/blueprint-v1.0` at `1b160ce`. Nothing from P15 is pushed to `docs/blueprint-v1.0`, so the P13 Preview and its candidate `5cd6cdc` stay as they are. **Changed by owner instruction on 2026-12-18 («ادفعها على docs/blueprint-v1.0»):** P15 commits are pushed to `docs/blueprint-v1.0`, because the P10 policy hook allows pushes only to that branch. The P13 candidate `5cd6cdc` stays in history. P13's status is unchanged.
- Kind of work: structural redesign under P8 amendment 1 ([spec 10](../specs/10-visual-transformation.md)), not cosmetic.
- No merge and no PR unless the owner asks.

## Screen order
1. Inbox: list, conversation, details, composer, follow-up state (P15.1).
2. Channels: directory, connection, usage and cost (P15.2).
3. Workflows and smart follow-ups (P15.3).
4. Dashboard and reports (P15.4).
5. Contacts and settings (P15.5).

Owner notes from the P13 review come first if any are recorded. None were recorded on 2026-12-18. P13 feedback is handled by the P13 session unless the owner says otherwise.

## 21st usage
- One `find` per screen, section or component, with plain words.
- One `show` gallery per kind. Wait for the owner's pick.
- Fetch the code with `find({id})` and take only structure, layout, interaction and states.
- Rebuild in plain JS in `labbily/static` with `components.js`, `ui-components.js` and the Signal tokens. No React, Tailwind or shadcn. No 21st fonts or colours. No external scripts (CSP `script-src 'self'`).
- Run 21st `check` after every UI change.
- No 21st `create` without the owner's prior approval.
- Link every result used in [EVALUATION](../p8/EVALUATION.md).

**Owner instruction 2026-12-18:** «اعتمد معرض 21st في التطوير». Every screen starts from a 21st gallery. The owner picks there, and development is built on that pick.

## Fixed constraints
- **P13:** no change to its logic or to the simulation gate in `labbily/simulation.py`. No edits to P13 backend files (`zernio*`, `followup*`, `simulation.py`), their tests, or `docs/blueprint/v1.0/P13`. If a UI change needs them, it becomes a deferred item, or stays in UI files in `labbily/static` without changing behaviour, contracts or the texts P13 tests check.
- **Other files:** no edits to P14 files, the marketing site, `tools/ai-engineering/policy_guard.py`, `RELEASE-READINESS.md` or `tests/test_ltees.py`, because the P12 fingerprint pins them.
- **Forbidden:**
  - production deploy, merge, force push, new costs
  - live provider calls
  - secrets, preview links or passwords in Git
  - refreshing baselines to hide a regression
  - weakening any test
- **Performance and accessibility:**
  - no CLS
  - visible focus
  - 44px targets on mobile
  - `prefers-reduced-motion` respected
  - owner-approved inbox density kept (list 248px, details 264px, rows 78–80px)

## Cycle
Implement, run affected tests, 21st check, design-critique, commit, push to `p15/workspace-21st`, update STATE.md, next workpack. Stop for the owner at the end of each major screen with before and after screenshots.

Plan: [plan.md](plan.md) · Progress: [progress.json](progress.json)
