# Workspace development state — Blueprint V1.0
Shared state for every agent working on this blueprint. Update this file in place after each workpack. Check it against `git log` before relying on it.

- **Base SHA:** `4a2bf5f` (main, PR #49 merged 2026-12-03). The blueprint docs are `20e6b59..39bf6f5`. On 2026-12-03 every remote branch was already merged into main or behind it; the only exception, `ibrahimtwaiti-patch-1`, holds one unmerged workflow-only commit.
- **Branch:** `docs/blueprint-v1.0`. This is the session's designated push branch; no merge and no PR.
- **Active workpack:** P1 (workspace foundation). P1a and P1b are done; the end-of-P1 review is next.
- **Last implementation commit:** P1b `14bb418` (UI) on `52b4642` (policy core); P1a `130c78b`. PR #51. This STATE file is in a later docs commit; see `git log`.
- **Marketing exclusions (do not edit):** `labbily/static/{marketing.js,marketing.css,marketing-flow.js,styles.css,index.html,brand.*,policies.js}`, `labbily/catalog*.py`, `legal.py`, and the public routes in `main.shell` (`/`, `/services*`, `/platform`, `/how-it-works`, `/about`, `/faq`, `/pricing`, `/privacy`, `/terms`, `/request`). Auth pages (`/login`, `/signup`, `/verify-email`, `/accept-invite`) are in scope.

## P0 inventory (at 4a2bf5f)
Stack: FastAPI modular monolith (`labbily/*.py`, about 7.5k LOC) with a static SPA (route-loader chunks, content-addressed assets, scoped read cache, cross-tab invalidation). Data is SQLite locally and Neon PostgreSQL hosted. Migrations 001–021 are applied by `labbily.cli init`. The schema gate in `db.check_schema` holds the required versions.
Baseline tests: unittest 277 OK (19 PostgreSQL tests skipped). CI also runs a PostgreSQL job, node tests, an i18n check and Playwright (chromium, firefox and webkit).

| ID | Existing | Gap |
|---|---|---|
| WS-01 shell | Role menus, soft navigation, route chunks, loader, locale and theme | No workspace switcher (depends on WS-05) |
| WS-02 auth | Login, scrypt, rate limits, signup and verify email, CSRF, SameSite=strict | No password reset flow; no OAuth Google (G) |
| WS-03/04 onboarding | `workspace-setup` draft and checklist (020) | Checklist driven by real events not yet audited |
| WS-05 orgs | Organization settings, timezone | **Blocker D1:** `users.tenant_id` is single-tenant and email is globally unique, so there is no membership model or org switch |
| WS-06 members | `/api/team` CRUD, last-admin guard, session revoke on change, seat capacity | P1a added invitations. Ownership transfer is still missing |
| WS-07 teams | `workspace_teams` and members | No manager scope, availability or round-robin / least-loaded routing |
| WS-08 channel grants | None per member or team | Missing |
| WS-09 activity | `audit` table, admin list | P1a added filters, pagination and redaction. `outcome`/`correlation_id` columns are deferred (positional `INSERT INTO audit VALUES` in about 10 places) |
| WS-10 replies/tags | `service_replies`, contact tags (text) | Tag management entity, categories |
| WS-11 notifications | `notifications`, mention prefs, quiet hours | P1a added read/unread. Missing: dedupe, mute, more event types, a UI bell |
| WS-12 support | None | Missing |
| WS-13 provider admin | Provider console, plans, limits, agent policy, brand | Change-audit coverage needs a review |

## Decisions and blockers
- **D1 (owner/ADR, blocks WS-05 and the WS-01 switcher):** Introduce `workspace_memberships(user_id, tenant_id, role, active)` and keep `users.tenant_id` as the default org during transition. Every `u['tenant_id']` read would become a session-selected active membership. This is a cross-cutting auth change, so it needs an ADR and a migration plan before code. Until then an invitation never links an existing account (it returns 409), which also lets a tenant admin probe whether an email is registered (rate limited to 30/h).
- **D2:** Invitation delivery is a one-time copy link shown to the admin. Email delivery would reuse `email_jobs`, which currently needs `user_id` and a configured provider (G). Invited accounts count as administrator-managed and are not email-verified.
- **D3:** Migration 022 is additive. Production needs the operator migration (`labbily.cli init`) before deployment, because the schema gate requires v21. Owner approval is required (no production migration was run).
- **D4 (P1b policy):** `labbily/access_policy.py` is the single scope rule for ticket list, detail, timeline, contact conversations, assignment, mentions and routing. A channel account with no grants stays open to all inbox roles (existing workspaces keep working). Once grants exist, only admins and the granted users or teams can reach it. A supervisor who manages a team sees that team's tickets, its members' tickets and their own; a supervisor who manages no team keeps the tenant-wide view.
- **D5:** Mute and quiet hours mark a notification silent but still count it as unread. Notifications dedupe per (user, dedupe_key). Password reset returns a uniform 202, is single use, expires after 30 minutes, revokes sessions, and excludes provider and inactive accounts. It uses the existing `email_jobs` outbox (kind `password_reset`) with no new service.
- **D6:** Migration 023 (schema v22) is additive. Production needs operator migrations 022 and 023 with owner approval before deployment.
- **Known gaps:** legacy `/api/conversations` and report aggregates are not channel-scoped. Renaming a tag does not rewrite workflow step values. Purple tags have no colour token (a dashed border is used). Audit outcome and correlation columns are deferred. WS-12 support tickets and the WS-04 and WS-13 review are not done.
- **CI:** PR #51 browser job fails at `webkit-mobile meta.spec.cjs:10`. The same failure is on main `4a2bf5f` (plus firefox `service.spec`), so it predates this branch and is unrelated.
- **G (unchanged from 00-MASTER §5):** payment provider, retention/purge, plans and prices, AI/execution caps, the durable jobs and realtime host, Meta live features.

## Test evidence (P1a, local, synthetic data only)
`python -m unittest discover -s tests`: 285 OK, 20 skipped. The PostgreSQL suite on a disposable local PG16: 20 OK, including concurrent single-use accept and repeatable migration. `node --test tests/test_*.cjs`: 6 OK. `node scripts/i18n/check.cjs`: OK. Playwright on Chromium only (local image has no firefox/webkit for the pinned version): desktop 79/79 OK including `members.spec.cjs` and `marketing.spec.cjs`, and the invite flow passes on mobile Chromium. CI has not run on this branch yet.

## Test evidence (P1b, local, synthetic data only)
`python -m unittest discover -s tests`: 293 OK, 21 skipped. The PostgreSQL suite on a fresh disposable PG16: 21 OK, including concurrent routing at capacity, single-use reset and invite accept. Node 6 OK, i18n OK, `npm run check` OK. Playwright on Chromium desktop: the affected specs (workspace-design, workspace-foundation, members, workspace-controls, navigation, completion, route-assets, service, onboarding) gave 27/27 OK. The full desktop run reached 79/81 before the settings-tile fix; a later full rerun was killed for lack of memory in the container.

## P1 acceptance status
T19 is partial: invite, expiry, role and deep-link denial were tested; the org-switch cache purge is blocked by D1. T26 is partial: RTL/LTR, mobile and the empty state were covered by the browser test on the new views. T31 is partial: role-scoped log and notifications are done, support tickets are not. T34 passes: no marketing files changed and the marketing spec passes.

## Next
End of P1: a full review and the full test run (all browsers in CI), WS-12 support tickets, and the WS-04/WS-13 checklist audit. The D1 ADR needs an owner decision. Do not start P2 until P1 gates pass or the owner accepts documented exceptions.
- Last update: 2026-12-04
