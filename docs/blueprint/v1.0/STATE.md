# Workspace development state — Blueprint V1.0
Shared state for every agent working on this blueprint. Update this file in place after each workpack. Check it against `git log` before relying on it.

- **Base SHA:** `4a2bf5f` (main, PR #49 merged 2026-12-03). The blueprint docs are `20e6b59..39bf6f5`. On 2026-12-03 every remote branch was already merged into main or behind it; the only exception, `ibrahimtwaiti-patch-1`, holds one unmerged workflow-only commit.
- **Branch:** `docs/blueprint-v1.0`. This is the session's designated push branch; no merge and no PR.
- **Active workpack:** P1 (workspace foundation) is complete and ready for owner review; P2 has not started.
- **Last implementation commit:** P1 closure `c3067f2`, support `596fba7`, ADR-001 `fea409e`, P1b `14bb418`/`52b4642`, P1a `130c78b`. PR #51. This STATE file is in a later docs commit; see `git log`.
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

This table is the P0 snapshot. By the end of P1, every gap in it is closed except Google OAuth (G); see Decisions.

## Decisions and blockers
- **D1 (resolved, owner-approved 2026-12-04):** multi-organization membership, implemented as [ADR-001](adr/ADR-001-multi-organization-membership.md). `identities` holds email and password, and each `users` row is one membership with its own role. Sessions bind to one membership; `POST /api/auth/switch-workspace` reissues the session without extending it, and clients clear caches and reload other tabs. Inviting a registered email gives the same response as a new one; the invitee confirms their own password. Migration 024 (v23) keeps ids, passwords and references. The one residual: direct creation (`POST /api/team` with a password) answers `409 email_requires_invitation`, rate limited to 30 per hour.
- **D2:** Invitation delivery is a one-time copy link shown to the admin. Email delivery would reuse `email_jobs`, which currently needs `user_id` and a configured provider (G). Invited accounts count as administrator-managed and are not email-verified.
- **D3:** Production needs operator migrations 022–026 (schema v25) via `labbily.cli init` before any deployment of this branch; the schema gate requires v25. Owner approval is required. No production migration was run.
- **D4:** `labbily/access_policy.py` is the single scope rule for the ticket list, detail, stream, timeline, contact conversations, assignment, mentions, routing, reports and export. Legacy `/api/conversations`, whose channels cannot be granted, shows non-admin members only their own conversations once any channel in the workspace is restricted. An account becomes restricted when an admin saves grants for it (`grants_restricted`, migration 026). It stays limited to admins even after every granted member leaves, until an admin saves an empty choice.
- **D5:** Mute and quiet hours mark a notification silent but still count it as unread. Notifications dedupe per (user, dedupe_key). Password reset returns a uniform 202, is single use, expires after 30 minutes, revokes sessions, and excludes provider and inactive accounts. It uses the existing `email_jobs` outbox (kind `password_reset`) with no new service.
- **D6:** WS-06: deactivating a member removes their grants, team seats and manager roles, and hands open conversations and open tasks to an optional `transfer_to` successor; a conversation goes to the successor only if they may use its channel, otherwise back to the queue. WS-12: support screenshots are re-encoded to JPEG and stored with the ticket, so no new service is needed. Customers see replies from "Labbily", never an operator account. WS-09: audit `outcome` and `correlation_id` (from `X-Request-ID`) were added; provider-delegated changes are labelled in the workspace log. WS-10: contacts, imports and workflow tag steps use the catalogue spelling; renames follow into workflows; deleting a tag a workflow uses is refused; navy replaced purple, which had no design token.
- **Remaining for P1 (owner decisions):** whether to remove direct member creation and use invitations only, which would close the last way to learn that an email is registered; Google OAuth (G). The audit table is append-only by code convention; the only rewrites are the legal-erasure paths, and there is no database trigger.
- **CI:** PR #51 browser job: `webkit-mobile meta.spec.cjs:10` also fails on main `4a2bf5f` (plus firefox `service.spec`). Locally, `chromium-mobile motion.spec.cjs:11`, a marketing WebGL particle count, fails the same way on `4a2bf5f`. Both predate this branch.
- **G (unchanged from 00-MASTER §5):** payment provider, retention/purge, plans and prices, AI/execution caps, the durable jobs and realtime host, Meta live features.

## Test evidence (P1a, local, synthetic data only)
`python -m unittest discover -s tests`: 285 OK, 20 skipped. The PostgreSQL suite on a disposable local PG16: 20 OK, including concurrent single-use accept and repeatable migration. `node --test tests/test_*.cjs`: 6 OK. `node scripts/i18n/check.cjs`: OK. Playwright on Chromium only (local image has no firefox/webkit for the pinned version): desktop 79/79 OK including `members.spec.cjs` and `marketing.spec.cjs`, and the invite flow passes on mobile Chromium. CI has not run on this branch yet.

## Test evidence (P1b, local, synthetic data only)
`python -m unittest discover -s tests`: 293 OK, 21 skipped. The PostgreSQL suite on a fresh disposable PG16: 21 OK, including concurrent routing at capacity, single-use reset and invite accept. Node 6 OK, i18n OK, `npm run check` OK. Playwright on Chromium desktop: the affected specs (workspace-design, workspace-foundation, members, workspace-controls, navigation, completion, route-assets, service, onboarding) gave 27/27 OK. The full desktop run reached 79/81 before the settings-tile fix; a later full rerun was killed for lack of memory in the container.

## Test evidence (P1 final, local, synthetic data only, at `c3067f2` plus cleanup)
- `python -m unittest discover -s tests`: 311 OK, 22 skipped.
- Fresh disposable PG16: 22 OK. This includes concurrent invitations from two organizations to one identity, routing, reset and accept. A separate script ran the v22→v23 upgrade on existing rows: identities equal the users, `identity_id` is NOT NULL, and duplicate memberships are rejected.
- Node 6 OK; i18n OK; `npm run check` OK.
- Playwright on Chromium, full suite: desktop 83/83; mobile 82/83. The one mobile failure is the pre-existing `motion.spec` above; it fails on main as well.
- The firefox and webkit projects run only in CI.
- No marketing file differs from `4a2bf5f`.

## P1 acceptance status
| Gate | Status | Evidence |
|---|---|---|
| T19 auth/org switch | Pass | invite, expiry, role, deep-link denial; switch purges client state and other tabs reload; old token and CSRF rejected (`test_memberships`, `organizations.spec`) |
| T26 UI | Pass on Chromium; other browsers via CI | RTL/LTR, mobile, keyboard (Escape, focus), loading/empty/error on new views |
| T31 support/settings | Pass | role-scoped tickets (`test_support`, `support.spec`), log filters/outcome/correlation, notifications dedupe/mute/quiet hours, persisted settings |
| T34 marketing guard | Pass | no marketing file changed; `marketing.spec` passes |

## Next
- Owner: review PR #51, approve production migrations 022–026, and decide the remaining items above.
- After acceptance: P2 (inbox/CRM, specs 02 and 07).
- Do not start P2 before the owner accepts P1.
- Last update: 2026-12-04
