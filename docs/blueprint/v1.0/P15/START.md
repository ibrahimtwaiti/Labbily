# P15 — Provider workspace and channel visibility

**Opened 2026-12-18 by owner instruction («هل يمكنك جعل كل التغييرات السابقة في P15»), before P13 owner approval.**
P13 stays open under owner review. Its status, candidate, requirement matrix and evidence are unchanged, and none of this work counts toward a P13 requirement.
This P15 is new. The earlier P15 (inbox rebuild) was reverted in `10ee973` at the owner's request and is not resumed here.

- Branch: `docs/blueprint-v1.0`, the only branch the policy hook allows. No merge and no PR unless the owner asks.
- Base: `10ee973` (tree identical to `1b160ce`).

## Workpacks
| ID | Work | Commits | Status |
|---|---|---|---|
| P15.1 | Channel visibility: the provider shows or hides the direct Meta connection and Zernio channels for all, selected or no companies; simulated connect flow; coloured channel logos and channel rows ([design](../../../superpowers/specs/2026-12-18-channel-visibility-design.md)) | `f6df6e8..b7c07b3` | owner review |
| P15.2 | Provider home: `GET /api/admin/dashboard`, attention strip, KPI sparklines, trend, subscription ring, companies, queue health; provider menu in four groups ([design](../../../superpowers/specs/2026-12-18-provider-dashboard-design.md)) | `dff4d08..aad812d` | owner review |
| P15.3 | Provider inner pages, one at a time: companies (A), operations, plans | `7d6ec71..987ae30` (A); B step 1: see STATE | A: companies list and company page, owner review. B plans: steps 1 catalogue and 2 subscriptions done (owner review); steps 3–4 (add-ons, summary) not started; operations not started |
| P15.4 | Company workspace, in order: channel health (A), home dashboard (B), guided first connection (C) | `7a67726..3e6bd08` (A, B, C) | A: My channels, reconnect alert, notification link; B: Your day strip on Home; C: guided first connection; owner review |

## Note on P13 code
P15.1 changed P13 backend files: `zernio.py`, `zernio_connect.py`, `meta_onboarding.py`, `meta_pages.py`, `service_oauth.py`, `service_api.py` and `provider_console.py`. It added the provider-only `/api/admin/channel-visibility` and a `meta_hidden` refusal on new direct Meta connections. Existing accounts are untouched. The P13 test suites stay green. P13 reviewers should read these changes as P15 changes made on top of P13.

## Constraints
- No production deploy, merge, force push, new costs or live provider calls.
- No secrets, preview links or passwords in Git.
- No refreshing visual baselines to hide a regression, and no weakening tests.
- UI changes use 21st references for structure only, with Labbily tokens. No new dependencies, CSP-safe, AR/EN, RTL, dark theme and reduced motion.

## Phase gates
Done on 2026-12-18; see [GATES.md](GATES.md): CI browser jobs, `qa:visual` against the P15 base, the security review, the design evaluation rows and the final review, with their fixes.
Two owner decisions are open:
- re-authorizing an existing Meta account while Meta is hidden;
- whether visibility should also cover the Meta data connections.

Progress: [progress.json](progress.json)
