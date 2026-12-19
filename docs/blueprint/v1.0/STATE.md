# Workspace development state — Blueprint V1.0
Shared state for every agent working on this blueprint. Update this file in place after each workpack. Check it against `git log` before relying on it.

## P15_OWNER_REVIEW · 2026-12-18 · provider workspace and channel visibility

Opened by owner instruction on 2026-12-18. P13's status below is unchanged, and none of this work counts toward P13 requirements. [Start, workpacks and the note on P13 code](P15/START.md) · [Progress](P15/progress.json).
- P15.1 Channel visibility (`f6df6e8..b7c07b3`).
- P15.2 Provider home (`dff4d08..aad812d`).
- P15.3 A Companies page (`7d6ec71..987ae30`): provider-only `/api/admin/companies` and `/api/admin/companies/{id}`, the list and the company page with tabs. [Design](../../superpowers/specs/2026-12-18-provider-companies-design.md).
- P15.3 B Plans, step 1 catalogue (2026-12-19): "Plans and subscriptions" page with tabs, monthly/yearly switch, plan cards (one "Most popular"), archive/restore, and a plan editor with live preview and an optional move of current subscribers (only companies within the new limits). Migration `050_plan_catalogue.sql` (version 49, additive), `POST /api/admin/commerce/plans/{id}/active`. Sandbox only. [Design](../../superpowers/specs/2026-12-19-provider-plan-catalogue-design.md). 
- P15.3 B Plans, step 2 subscriptions (2026-12-19): the Subscriptions tab lists every company with plan, sandbox price and billing cycle, status, and usage meters (messages this month, seats, channels; amber from 80%, red at the limit), an "Older version" badge when the company's frozen plan copy differs from the current plan, filters (all, trial, paused, near limits, no plan), search and a plan filter. "Change plan" opens a dialog with plan choices, a limit comparison, monthly/yearly cycle (yearly only when the plan has a yearly price) and status; it is blocked when seats, channels or Meta accounts exceed the new plan, while messages only stop at the limit. Migration `051_subscription_terms.sql` (version 50, additive table), `GET /api/admin/commerce/subscriptions`, `billing_cycle` on the assignment (422 `yearly_price_missing`). Sandbox only. [Design](../../superpowers/specs/2026-12-19-provider-subscriptions-design.md). Next: step 3 add-ons, 4 summary.
- P15.4 A Channel health (`7a67726..4fe1b4f`): tenant-scoped `GET /api/v2/channel-health` (working, quiet, broken, pending; Zernio included; counts and times only) and simulation-only `POST /api/v2/channel-health/{id}/test`; "My channels" replaces the fan when accounts exist; a dismissable reconnect alert on Home and Inbox for admins; the existing channel notification opens the broken card. [Design](../../superpowers/specs/2026-12-18-company-channel-health-design.md). Checked: tests/test_channel_health.py 6, Playwright 78 (channel-health, channel-cards, navigation, dashboard, inbox-layout, route-*, service, workspace-foundation, r123-overlays); qa:a11y 192/192. Open: CI, qa:visual, security review of the new endpoints.
- P15.4 B Your day (`60cf219..9ac7b37`): `GET /api/v2/home/today` (own waiting conversations by the inbox's mine + not-replied rule, own tasks today/overdue, unread notifications, team availability; counts only) and a strip above the unchanged P11 board: name, date, availability, four tiles (channels tile for admins). No greeting, no setup bar (owner change). [Design](../../superpowers/specs/2026-12-18-company-home-today-design.md). Checked: tests/test_home_today.py 4, Playwright 89 (home-today, channel-health and Home-related suites), qa:a11y 192/192.
- P15.4 C Guided first connection (`3e6bd08`): a three-step guide on the Channels page (choose the channel, connect it through its own Connect/Simulate action, try receiving) for a company without channels; the Home channels tile becomes "Connect your first channel"; `channel-health` accounts gain `tested`. Guide state is per browser (localStorage), no new endpoint. [Design](../../superpowers/specs/2026-12-18-company-first-connection-design.md)
- Phase gates (2026-12-18, [GATES.md](P15/GATES.md)), CI all green on `1a8f9e6`: CI browser fixes (WebKit), `qa:visual` against `10ee973` (159 shots match; the 33 differences are only on the three redesigned screens), the security review (no critical, high or medium findings; two low findings fixed; negative tests added), four EVALUATION rows, and the final review (PostgreSQL 500 in channel-health and 3 important findings fixed with tests first). Two owner decisions are open: Meta re-authorization while hidden, and visibility for Meta data connections.

## P13_REVISION · PR #51 · docs/blueprint-v1.0

Owner authorized P13 on this existing branch only. [P13.21 · Z-Q22](P13/evidence/P13.21.md) locally verified at `08cd34429842bebff38b3cfecd688ccf7c11226b`.
Ready for final owner review. P13 execution stops here.
[Review and 118 requirement dispositions](P13/REVIEW.md) · [Arabic operations and rollback](P13/OPERATIONS-AR.md) · [Integrated gate](P13/evidence/P13.20.md).
22 local gates verified. External verification BLOCKED. COMMERCIAL_BLOCKED. [Checkpoint history](P13/progress.json). No live, paid or release authorization.

## P13_OWNER_VISUAL_REVIEW · protected Preview in preparation · 2026-12-17

Owner directive of 2026-12-17: one protected interactive Preview of P13 with synthetic data. P13 is not closed until the owner accepts it personally. CI on `51bcb8b` completed with 404/405 chromium-desktop cases passing and one unexplained one-off (recorded in the owner preview guide). [Owner preview guide](P13/OWNER-PREVIEW.md): one simulation gate in `labbily/simulation.py` (local, or this branch's Preview on the isolated synthetic database with `LABBILY_PREVIEW_SIMULATION=1`), the v38→v48 preview migration proved on disposable PostgreSQL, The policy guard is unchanged (closed P12 pins it), so the owner creates the Preview from the Vercel dashboard. Done 2026-12-18: owner-approved Neon transaction on `labbily_p9_preview` (v38→v48, 2 tenants, DML on the 22 new tables, no CREATE). Candidate `5cd6cdc22f0a1ff3a78d45de7cc39a5c6ac0067d`: 8/9 checks green; chromium-desktop 404 passed, 1 failed (`ux-pilot.spec.cjs:227`, no UI or browser-test change since `51bcb8b`). Owner created Preview `dpl_BY6QZxPYCrkdYhFQZa1Z4jWW5nbk` at `5cd6cdc` (READY, Preview target, Vercel Authentication on Previews). `LABBILY_PREVIEW_SIMULATION` was not set when it was built, so simulation is refused there. Owner action pending: add the variable and redeploy. No production, merge, cost or live provider.

## P12_OWNER_APPROVED_AND_CLOSED · 2026-12-15 UTC

The owner approved all 14 workpacks, 42 requirements and P12-C01 through C03 on [PR #51](https://github.com/ibrahimtwaiti/Labbily/pull/51). Approved protected Preview `f572561b0e07f7aef72eb0cbd4c72c4116ed6469`. No P12 work remains. [Decision and limits](P12/CLOSURE.md) · [Final matrix](P12/REQUIREMENTS-MATRIX.json) · [Evidence and rollback](P12/evidence/README.md). Release and P13 remain outside this approval.

### Historical review milestones

## P12-C03 · P12_PREVIEW_READY_FOR_OWNER_ACCEPTANCE

P12 owner review reopened. [Unified loading and Tajawal](P12/evidence/unified-loading.md) verified on protected Preview at `f572561`. C01 and C02 retained on PR #51. The historical C01 acceptance remains on record. No new phase or release authorization.

## P12-C02 · Protected Preview ready · 2026-12-13

[Complete Emoji Picker](P12/evidence/emoji-picker.md) follows C01 on PR #51. The tested application at `a5c2cce033f1d47139c915b2d289c6b91148e556` is on protected Preview. Prior approval applies through C01. No P13 or release authorization.

## P12_OWNER_APPROVED_AND_CLOSED · 2026-12-13

Owner acceptance took effect after P12-C01 passed at `96ed9105b9de30bf75d502944153ac9751201ec9`. Both V1 entries removed, protected Preview updated. [Closure, checks and remaining limits](P12/CLOSURE.md). PR #51 remains open. No release or P13.

### P12 development history
- P12.13 E-Q14 passed at 082c72b. A40–A42 P12_OWNER_REVIEW_READY. Tested app 0db1f4415061aa952ef42e2dc8d45c8e3c0f908f. Review locally. Owner decision pending. No Preview or release.
- P12.12 E-Q13 passed at 0db1f44. A37–A39 full local gate and CI 49062795589 plus visual 49062795641. Responses p95 523 ms short and 450 ms extended.
- P12.11 E-Q12 passed at eb24156. A34–A36 bounded diagnostics, recovery parity across 140 tables and 45 PostgreSQL checks
- P12.10 E-Q11 passed at 57a4c8c. A31–A33 deferred workspace chunks, matched performance budgets, 352 Chromium passed
- P12.9 E-Q10 passed at 55e8b53. A28–A30 editor focus and administrative UI, 192 views, 351 Chromium and 96 axe passed
- P12.8 E-Q09 passed at df43f4e. A25–A27 core UX and chart reuse, 112 views, 349 Chromium, 12 polish and 84 axe passed
- P12.7 E-Q08 passed at 1db334c. A22–A24 shared search and density, 80 pilot views, 347 Chromium, 12 polish, 36 axe passed
- P12.6 E-Q07 passed at 5f9af7f. A19–A21 realtime.md. Python 577 incl. 39 skips, Node passed, Chromium 149 passed and 1 skipped. Local-only wakeups with periodic fallback.
- P12.5 E-Q06 passed at adfabf3. A16–A18 integrations.md. 492 Python incl. 39 skips and two PG cases. Circuit is per instance, live delivery unverified.
- P12.4 E-Q05 passed at 3482797. A13–A15 queues.md. Python 484 incl. 39 skips and 9 PG cases passed. Bounded recovery, fair selection, late-result fencing and maintenance verified.
- P12.3 E-Q04 passed at e127649. A10–A12 data.md. Python 558 incl. 39 skips and 44 PG cases passed. Mixed Responses and Conversations p95 460 and 407 ms. Incoming-only spill remains.
- P12.2 E-Q03 passed at d2f4ac0. A07–A09 service-policy.md. 475 Python incl. 39 skips, 66 Chromium, 3 PG and i18n passed. Full a11y at integrated gate.
- P12.1 E-Q02 passed at 02e1e43. A04–A06 baseline and workload decisions in P12/evidence/baseline.md and ADR-001. Python 553 including 39 skips. Separate disposable PG and browser results recorded.
- P12.0 E-Q01 passed at 4de9b4d. Native activation and rollback in tools/ai-engineering/README.md. Next P12.1 controlled baseline.
See [review package](P12/OWNER-REVIEW.md) and [native progress](P12/progress.json). P11 remains closed. No Preview consent, release or P13.

- **Base SHA:** `4a2bf5f` (main, PR #49 merged 2026-12-03). The blueprint docs are `20e6b59..39bf6f5`. On 2026-12-03 every remote branch was already merged into main or behind it; the only exception, `ibrahimtwaiti-patch-1`, holds one unmerged workflow-only commit.
- **Branch:** `docs/blueprint-v1.0` (PR #51 into `main`, open, owner gate). P11 Revision 3 commits go directly here by owner directive. No new branches or PRs. PRs #55–#59 merged the P9-Q work and the handover. **Orientation for a new session: [DEVELOPMENT-HANDOVER.md](DEVELOPMENT-HANDOVER.md).**
- **Historical workpack (P10, 2026-12-05):** the LTEES plan — run `python tools/ai-engineering/ltees.py status` for the live next workpack; see the P10 section below. Before P10: none. P8 (P8a–P8l), the phase-end review and the P7 gates rerun are done; candidate `6f3bf61`. Stopped at the owner gate (merge, deploy, production migrations). Done under amendment 1: P8d-R shell `b5f5c67`, P8e-R inbox `807e69f` plus the reference rework `5b1a332` and its follow-up `dbb606a` (voice notes, emoji, linked-contact stage acceptance test), P8f CRM `d51aec9`, P8g automation builder `e7e8da0`, P8h AI agents studio `c9c92a4`, P8i–P8k (see git log). P8a–P8c are foundations. P7 candidate `3c8d813` remains the last gated release candidate ([RELEASE-READINESS.md](RELEASE-READINESS.md)). Owner instruction of 2026-12-04: P8g–P8l continuously, then rerun the P7 gates and stop before merge/deploy/production migrations.
- **Last implementation commit:** P6b `b423020` (usage/alerts), `a6a91a4` (CH-08), `22c7e18` (IN-12), `f7a8a15` (reports); P6a `c91fe34`; P5 `cdf5c32`; P4b `7ff6511`; P4a `803f240`; P3 `6bef7ae`; P2 `dbf7f30` (+ PG test `c658c9f`); P1 closure `c3067f2`, support `596fba7`, ADR-001 `fea409e`, P1b `14bb418`/`52b4642`, P1a `130c78b`. PR #51. This STATE file is in a later docs commit; see `git log`.
- **Marketing exclusions (do not edit):** `labbily/static/{marketing.js,marketing.css,marketing-flow.js,styles.css,index.html,brand.*,policies.js}`, `labbily/catalog*.py`, `legal.py`, and the public routes in `main.shell` (`/`, `/services*`, `/platform`, `/how-it-works`, `/about`, `/faq`, `/pricing`, `/privacy`, `/terms`, `/request`). Auth pages (`/login`, `/signup`, `/verify-email`, `/accept-invite`) are in scope.

## P11 Revision 3 · P11_OWNER_APPROVED_AND_CLOSED · 2026-12-12

The owner explicitly accepted `9c76f834fbb6a587fa79eb4f4bc7f0cc8b9fb745` on PR #51, including the three UI fixes. Q01–Q07 verified, Q08 closed by owner acceptance of the implemented product. LTEES completed 13/13 original workpacks including P11.12 and 8/8 corrections. The active pointer stays on P11. Stop here pending separate authorization.

[Acceptance, requirement coverage, CI, preview and release limits](P11/CLOSURE.md) · [Development handover](DEVELOPMENT-HANDOVER.md). No merge, release or production migration authorized.

### Historical final polish checks

- Scoped changes in workspace-controls.css and agents.js. No data, permission, migration or dependency changes. Preserve C00–C07 and [earlier evidence](P11/CORRECTIONS/evidence/verification.md).
- Local synthetic Chromium · `playwright test -c playwright.qa.config.cjs polish.spec.cjs` passed 12 cases (desktop/tablet/mobile × AR/EN × light/dark). Name/email contrast ≥4.5:1, keyboard focus in both modes, mixed-direction wrapping and no horizontal overflow. Private captures under qa-reports/polish.
- LTEES `20261212T195146.559423Z-P11-ui-polish` passed syntax, token checks and 12 Chromium contacts-contrast/inbox-composer/inbox-layout tests. See PR #51 for the remote checks on the documentation-inclusive revision. Protected staging URL and final deployment verification stay in the owner handoff.

**Historical review** · **OWNER_REVIEW_READY** on `ff2ee1ad453350e38421292ee9ae6b7dfc899441`. [Evidence, limitations and checklist](P11/CORRECTIONS/evidence/verification.md). C00–C07 checkpointed. Original P11.0–P11.11 recorded. Stop for owner review before P11.12. Q06 passed in the matched two-CPU lab with unpinned variance disclosed. Final Q08 remains open. No P12 or release.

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
- **D1 (resolved, owner-approved 2026-12-04):** multi-organization membership, implemented as [ADR-001](adr/ADR-001-multi-organization-membership.md). `identities` holds email and password, and each `users` row is one membership with its own role. Sessions bind to one membership; `POST /api/auth/switch-workspace` reissues the session without extending it, and clients clear caches and reload other tabs. Inviting a registered email gives the same response as a new one; the invitee confirms their own password. Migration 024 (v23) keeps ids, passwords and references. Direct creation with a password was removed on the owner's decision: `POST /api/team` answers 410 and the provider console invites instead.
- **D2:** Invitation delivery is a one-time copy link shown to the admin. Email delivery would reuse `email_jobs`, which currently needs `user_id` and a configured provider (G). Invited accounts count as administrator-managed and are not email-verified.
- **D3:** Production needs operator migrations 022–026 (schema v25) via `labbily.cli init` before any deployment of this branch; the schema gate requires v25. Owner approval is required. No production migration was run.
- **D4:** `labbily/access_policy.py` is the single scope rule for the ticket list, detail, stream, timeline, contact conversations, assignment, mentions, routing, reports and export. Legacy `/api/conversations`, whose channels cannot be granted, shows non-admin members only their own conversations once any channel in the workspace is restricted. An account becomes restricted when an admin saves grants for it (`grants_restricted`, migration 026). It stays limited to admins even after every granted member leaves, until an admin saves an empty choice.
- **D5:** Mute and quiet hours mark a notification silent but still count it as unread. Notifications dedupe per (user, dedupe_key). Password reset returns a uniform 202, is single use, expires after 30 minutes, revokes sessions, and excludes provider and inactive accounts. It uses the existing `email_jobs` outbox (kind `password_reset`) with no new service.
- **D6:** WS-06: deactivating a member removes their grants, team seats and manager roles, and hands open conversations and open tasks to an optional `transfer_to` successor; a conversation goes to the successor only if they may use its channel, otherwise back to the queue. WS-12: support screenshots are re-encoded to JPEG and stored with the ticket, so no new service is needed. Customers see replies from "Labbily", never an operator account. WS-09: audit `outcome` and `correlation_id` (from `X-Request-ID`) were added; provider-delegated changes are labelled in the workspace log. WS-10: contacts, imports and workflow tag steps use the catalogue spelling; renames follow into workflows; deleting a tag a workflow uses is refused; navy replaced purple, which had no design token.
- **Owner decisions 2026-12-04:** D1 accepted; direct member creation with a password is to be removed (invitations only); Google OAuth deferred; production migrations deferred to the official release; continue P2→P7 without phase approvals, stop at the final gate before merge/deploy.
- **Remaining for P1:** Google OAuth (G, deferred). The audit table is append-only by code convention; the only rewrites are the legal-erasure paths, and there is no database trigger.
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

## P2 (inbox/CRM) — delivered at `dbf7f30`
Migration 027 (schema v26): `service_tickets.archived_at`, `service_messages.reply_to_id`, `inbox_drafts`, `contact_notes`, `contact_stages.position`, `tasks.contact_id/closed_at`. Production needs 022–027 at release (D3).
| ID | State |
|---|---|
| IN-02/03 | quick filters not_replied/ai/archived; assignee, tag, stage, date filters; saved views keep them |
| IN-04 | `GET /tickets/{id}/messages?before=created_at|id` keyed page; earlier messages stay above the live window |
| IN-05 | server drafts per member+conversation (`/tickets/{id}/draft`), list badge, cleared on send; local cache kept |
| IN-08 | reply quote (`reply_to_id`, same conversation, notes not quotable), jump+highlight, WhatsApp `context` when the provider id is known. Reactions/edit/delete: not offered (no remote support verified) |
| IN-09 | archive/unarchive; inbound un-archives unless blocked; blocked inbound is stored only (no AI, workflow, notification); outbound never un-archives |
| IN-11 | bulk take/assign/read/tag add-remove/archive/unarchive/wake/close, 100 cap, dedupe; all-or-nothing by default (existing contract), `partial:true` per-item report (UI uses it) |
| CRM-01 | stage board drag with server revision check and rollback (`PUT /crm/contacts/{id}/stage`) |
| CRM-03 | custom stages: rename, shared order, delete with reassignment; refused when a workflow or segment uses the stage |
| CRM-06 | `GET /crm/contacts/export` same filters as the list, chosen columns, 5000 cap, formula escape, audit, no-store |
| CRM-07 | contact notes with one-level replies; author/manager delete; never sent |
| CRM-08 | tasks link to a contact; cancelled vs done keep `closed_at`; delete is separate and audited |
| Existing, reused | IN-01, IN-07 monotonic status, IN-10 assignment/capacity, IN-13 sidebar, IN-14 SSE stream with access recheck, IN-16 take/resume, IN-17 signed media, CRM-02 fields, CRM-04 segments, CRM-05 reviewed import |
| Gated / not done | IN-06 audio recording, IN-12 new outbound conversation (needs template/consent policy, P3), IN-15 WhatsApp groups and CRM-09 ad attribution (Meta eligibility, G), CRM-05 XLSX and resumable job (CSV ≤100 rows only) |

Evidence (local, synthetic): unittest 320 OK (22 skipped); PG16 disposable 23 OK incl. P2 queries; Node 6 OK; i18n OK; Playwright Chromium `inbox-crm` 5/5 (+1 mobile skip for drag), and service, contacts-contrast, workspace-*, navigation, agents, completion and route-assets on desktop pass.

## P3 (channels, public API, webhooks) — delivered at `6bef7ae`
Migration 028 (schema v27): `api_keys`, `outbox_events`, `webhook_subscriptions`, `webhook_deliveries`. Production needs 022–028 at release (D3).
| ID | State |
|---|---|
| CH-06 / T22 | existing server policy engine now has boundary tests: 24h window (86399 s allowed, 86400 s refused), unapproved/stale template, template consent, blocked contact, disconnected account, unsupported type, unsupported channel (`test_channel_policy`) |
| CH-10 | API keys: name + scopes (`contacts:read`, `contacts:write`, `conversations:read`), shown once, SHA-256 hash only, revoke, rotate, last-used, 20 active per org, audit with `api_key:<id>` actor; tenant from the key, never the body |
| CH-11 / T25 | webhooks: HTTPS + public-IP check at save and at every send (DNS rebinding pinned, no redirects, shared `egress.py`), secret once (encrypted at rest), `v1=` HMAC over `timestamp.body`, event id for replay/idempotency, SKIP LOCKED claims, backoff ≤6h, 6 attempts, deactivation after 12 consecutive failures, delivery log, test event, retry |
| Events (spec 07) | transactional outbox: message.received/status_changed, contact.created/updated, conversation.status_changed/owner_changed; content only when the subscription opts in |
| Public API v1 | `/api/public/v1/contacts` (cursor list, get, create without consent, 409 on duplicate phone), `/conversations` metadata; 600 req/min per key plus plan API quota |
| CH-14 | Meta error codes → category, transient vs permanent (`meta_errors.py`); transient retried ≤4, permanent not retried; UI shows the reason in the channel review table |
| UI | Settings → Developers (admin only): API keys and Webhooks panels, one-time secret block with copy, delivery log with retry (`developer.spec`) |
| Existing, reused | CH-01 directory, CH-05 templates, CH-12 n8n via the public API/webhooks |
| Gated (external approval, G) | CH-02 Embedded Signup live, CH-03 coexistence, CH-04 live account health, CH-07 Instagram/Messenger live, CH-09 comments, CH-13 ads, T23 Meta sandbox. Code paths exist where already built; live verification needs Meta app review and owner credentials |
| Not done in P3 | CH-08 live website chat: the WhatsApp link button exists; anonymous web chat needs a `web` channel (CHECK rebuild on `service_accounts`) and a public anti-abuse surface. Scheduled with P6 integrations. IN-12 new outbound conversation: also P6 (campaign/template send path) |

Evidence (local, synthetic): unittest 327 OK (24 skipped); PG16 disposable 24 OK (adds API key, public API, outbox and delivery claim test); Node 6 OK; i18n OK; Playwright `developer.spec` 4/4 (ar/en × desktop/mobile); full Playwright Chromium run 150 passed, 1 skipped (desktop + mobile).

## P4a (durable graph runtime) — delivered at `803f240`
Migration 029 (schema v28): `workflow_versions` (immutable published graphs + hash), `workflow_runs` (unique per workflow+event, depth, step budget, single reply owner), `workflow_steps` (lease, fence, wait kind/key/due), `workflow_effects` (intent receipts). Production needs 022–029 at release (D3).
| Item | State |
|---|---|
| Graph model | `schema_version: 2` drafts live in `workspace_flows.draft`; linear step workflows keep running on `flow_runtime` (same triggers, same table). Publish validates: one trigger, known types/ports, no dangling/duplicate edges, reachability, no cycles, typed node config, tenant-owned references, static sub-workflow recursion |
| Condition DSL | typed (string/number/bool/array/null/exists, explicit case sensitivity), max depth 4 / 20 clauses, allowlisted paths, type mismatch is an error; `{{path}}` templates fail closed |
| Executable nodes (P4a) | triggers: new_conversation, incoming_message, new_customer, conversation_status_changed, manual, sub_workflow; logic: if_else, switch, filter, stop; conversation: send_message, wait_for_reply, assign, close, human_handoff, create_note; CRM: add/remove tag, update status; timing: delay; execute_sub_workflow, return_result. Others in the 61-node catalog stay unavailable until their category lands (P4b/P5/P6) |
| T09 | wait_for_reply persists, the first reply resumes once, timeout port on due |
| T10 | Transient → retry with exponential backoff + jitter, 5 attempts, same intent id; Permanent → error port or dead letter; authorized replay keeps the logical key |
| T11 | lease 60 s; expired lease is taken over with fence+1; the stale worker's write is refused; effects are receipts in the same transaction |
| T12 | duplicate trigger event → one run (`UNIQUE(flow_id,event_key)`) |
| T13 | publish refuses cycles and recursive sub-workflows; runtime depth ≤3 and ≤200 steps per run |
| T16 | `workflow_reply_owner` partial unique index: one sending run per conversation; human assignee, paused automation, legacy run or deployed agent block sends; human take-over cancels graph runs |
| API | `POST /api/v2/workflows/graph`, `GET/PUT /workflows/{id}/graph`, `POST /graph/publish`, `POST /graph/run`, `GET /graph-runs`, `GET /workflow-runs/{id}`, `POST /workflow-runs/{id}/cancel`, `POST /workflow-steps/{id}/replay` (manager roles, tenant-scoped) |
| UI | graph workflows open a run history with step detail, cancel and replay (`workflow-graph.spec`); the canvas builder is P4b |

Evidence (local, synthetic): unittest 335 OK (25 skipped) incl. `test_graph_runtime` 7; PG16 disposable 25 OK incl. concurrent SKIP LOCKED claims, dedup and reply-owner index; Node 6 OK; i18n OK; Playwright `workflow-graph` 2/2, flows/studio/agents/route-assets/navigation 46 passed.

## P4b (graph builder and node registry) — delivered at `7ff6511`
| Item | State |
|---|---|
| Registry | `GET /api/v2/workflow-nodes`: 25 executable types with category, ports and typed fields; the same table drives server validation (unknown config keys refused, per-kind checks, tenant-owned users/teams/stages/sub-workflows) and the inspector |
| AU-02 canvas | library with search and categories (click or drag), drag nodes, drag from an output to a node to link, link/unlink from the inspector (keyboard path), insert a node on a link, delete link/node, shift multi-select, Ctrl+A/C/V, Delete, arrows move, Ctrl+Z/Y and buttons, auto layout, zoom buttons/Ctrl+wheel, fit, background pan, minimap. Typed links: no self, into trigger, duplicate or loop (`test_workflow_graph.cjs`) |
| AU-03/04/05 | inspector per field kind; nested AND/OR condition builder with typed values; switch cases with named outputs; variable chips from contact/conversation/trigger and earlier nodes; per-node error policy (fail or continue) |
| AU-06 drafts | debounced autosave (1.5 s, only when dirty), revision conflict → keep mine / open server version, session recovery of unsaved edits |
| AU-07 versions | publish creates an immutable version; version list; rollback publishes the old graph as a new version; runs stay on their version |
| AU-08 templates/import | 5 Labbily templates (welcome, round robin, follow-up, lead routing, booking + handoff) and blank; export/import `labbily.workflow` v1 strips user/team/sub-workflow references, import is a new draft with warnings |
| AU-09 test | dry run on fixture data: no sends or writes, path highlighted, per-node output |
| AU-13 / T03 | `parallel_branch` fan-out; `join` all/any releases once; a join no branch can reach closes through `timeout` |
| T01/T02/T17 | linear and branching graphs run without any agent call or provider HTTP request (asserted with a full worker tick) |
| Remaining catalogue | AI nodes (P5), http_request/api_connector/webhook/json_transformation (P6 integrations), loop/split/merge/retry/timeout/wait_until/schedule, interactive/media/template sends, find/create/update customer, custom fields. Linear "simple" workflows keep their existing editor (AU-12) |

Evidence (local, synthetic): unittest 337 OK (25 skipped) incl. `test_graph_runtime` 9; PG16 disposable 25 OK; Node 10 OK; i18n OK; Playwright `workflow-graph` 6/6 (ar/en build, keyboard, dry run, publish, rollback; publish error pinpoints the node) on desktop and mobile; flows/studio/route-assets/navigation/loading 44 passed.

## P5 (AI agents ↔ workflows) — delivered
| Item | State |
|---|---|
| Existing, reused | Agent studio (playbooks, approved knowledge snapshots, playground, test-before-publish, deployment, quotas, approval jobs, outbox send with ownership epoch). Not rebuilt |
| T04 standalone | Existing deployed-agent path (`test_agent_studio`): one grounded reply per inbound through the outbox |
| T05 workflow → agent | `run_ai_agent` node (AI category): pinned published version, return-only (`answer`/`review`/`handover` ports, typed `{answer,source,reason,agent_version}`), usage reserved once per step intent, tool requests become `handover`; the workflow decides the single send. Only published agents of the tenant can be referenced |
| T06 agent → workflow | New tool/rule action `workflow`: one allow-listed published sub-workflow (`subflow:` trigger), publish refused otherwise; staff approval by default; at run time the allow-list and active state are rechecked, the run is started with `trigger_type='agent'` and becomes the reply owner; a paused/unpublished workflow hands over instead |
| T07/T13/T16 | Covered by P4a (sub-workflow correlation, depth 3 / step budget, static recursion, single reply owner across human/agent/two workflows) |
| T08 | Human take-over bumps the conversation version; a queued agent reply is not dispatched (no provider call) |
| T14/T15 | Existing tenant tests for agents, knowledge (404 across tenants), quotas (atomic run reservation) |
| T28 | Prompt-injection text cannot produce an answer or reveal instructions; secrets are write-only (connections, API keys); SSRF guard on knowledge URLs (existing) |
| T32 | Unchanged refresh is skipped; a failed refresh keeps the previous approved content; new `DELETE /api/v2/agent-knowledge/{id}` (tenant-scoped, refused with `document_in_use` while a draft or the live version uses it, audited); chunks are tenant-specific |
| UI | Builder: AI category, agent picker (published agents), answer variable chip. Agent tools: workflow permission, workflow picker, approval toggle, approval list labelled by job type; knowledge delete |
| Deferred | Multi-agent orchestration beyond one workflow hand-off; LLM-backed `classify/extract/summarize` nodes (need owner model/cost approval per AGENTS.md) |

Evidence (local, synthetic): unittest 341 OK (25 skipped) incl. `test_agent_interop` 4; PG16 disposable 25 OK; Node 10; i18n OK; Playwright agents/workflow-graph/flows/studio-operations 32 passed (desktop + mobile).

## P6a (campaign delivery) — delivered at `c91fe34`
| Item | State |
|---|---|
| Existing, reused | Campaign plans (name, channel, segment, image, planned date), segments (`_directory_query`), service outbox, channel policy (`service.policy`: template approval, template consent, block, connection, sending pause), message quota (`consume_message`), receipts |
| CA-02/03 | `POST /api/v2/campaigns/{id}/launch`: WhatsApp only (other channels cannot open conversations with templates: `campaign_channel_requires_templates`), verified number, approved templates per step, segment required; snapshot into `campaign_recipients` with skip reasons (no marketing consent, blocked, no channel identity, no template consent); empty audience refused and rolled back; send now or scheduled (≤30 days); a launched campaign cannot be edited or relaunched |
| CA-04 | Up to 5 steps; gaps 1 h–30 d; stop-on-reply (default on) cancels remaining steps in the inbound transaction |
| Send | `process_campaigns` worker task (batch 25, `FOR UPDATE … SKIP LOCKED`); eligibility rechecked per send; outbox key `campaign:<recipient>:<step>:<attempt>`; variables `{{contact.name}}`, `{{contact.phone}}`; a closed conversation gets a new one (status waiting_customer) |
| CA-05/06 | Report from recipient rows and the latest message status (no estimates, no cost claims); run state scheduled/processing/completed/partial/failed/cancelled; cancel stops unsent steps only; retry only for retryable reasons with a new attempt key |
| Not included | Messenger/Instagram campaigns, media-header templates (refused by policy at send), cost estimate (Meta pricing is Meta's), audience filters beyond saved segments |
| Regression fixes | (1) since P2, saving “Manage conversation” left the inbox blank: the draft write aborted the list read the re-render awaited. Tag invalidation now re-reads for waiting readers (never delivers pre-write values); scope changes still reject. (2) The browser fixture seeded inbound before loading the app, so the inbox had no conversations and masked (1); worker and cron entry points already load the app first. (3) Settings tile icons unique (API keys, webhooks) |
| Known, not ours | `motion.spec` mobile hero particle count (marketing, excluded) also fails on base `main` 4a2bf5f in this container |

Evidence (local, synthetic): unittest 346 OK (26 skipped) incl. `test_campaign_delivery` 4; PG16 26 OK incl. concurrent campaign workers (30 recipients, 4 threads, 30 sends); Node 10; i18n OK; Playwright full run 176 passed before fixes, then all previously failing specs except the marketing motion spec pass (campaigns 4/4 ar/en desktop/mobile).

## P6b (reports, new conversations, website chat, usage) — delivered at `f7a8a15`, `22c7e18`, `a6a91a4`, `b423020`
| Item | State |
|---|---|
| RP-01/02 (`f7a8a15`) | `/api/v2/reports` adds inbound/outbound/note counts, AI agent outcomes (answered/handed over/review), missed conversations, automation runs and campaign recipients (admin only), with a definition per figure. SLA eligibility and misses now require a customer message (`last_customer_at`) |
| IN-12 (`22c7e18`) | `POST /api/v2/conversations` (contact + verified WhatsApp number): reuses the open conversation, never duplicates identities, refuses blocked contacts, missing phone, a number owned by another contact and channels that cannot start conversations; honours channel grants; reports `template_required` when the 24 h window is closed. Inbox “New conversation” dialog |
| CH-08 (`a6a91a4`) | Migration 031 (version 30): `webchat` channel (PG constraint replaced; SQLite table rebuilt in the same transaction with a foreign-key check), `webchat_widgets`, `webchat_visitors`. Admin Settings → Website chat: allowed https sites, greeting, offline message, colour, side, language, optional WhatsApp hand-off, active toggle, install snippet. Public API under `/api/public/webchat/{key}`: unknown key or origin → 404, CORS for the allowlisted origin only, hashed visitor tokens, limits (10 sessions/h per client, 600/h per widget, 20 messages/min per visitor, 60 polls/min). Visitor messages use the shared event pipeline (routing, workflows, agents, webhooks); replies are stored without a provider call; a visitor sees only their own customer messages and replies, never notes. Widget: shadow DOM, AR/EN, keyboard and Escape, polite live log, 5 s polling only while open and visible. A widget counts as one plan channel |
| BL-01/02/05 (`b423020`) | Billing view (existing sandbox plan, limits, honest “no payment collection”) adds resource usage (contacts, teams, workflows, published workflows, agents, knowledge documents, AI calls and tokens this month) and separate cost categories: platform subscription (plan snapshot, not collected), AI provider (metered estimate, flagged partial when calls lack a price), Meta messaging (billed by Meta, linked only), automation (included). No combined total |
| SU-01 (`b423020`) | Help/support tickets and notifications were already accepted under T31 (P1). Added: admins get one notification per account per day when a channel loses authorization (send 401/403, token check, account check); title names the account label only |
| Not included | BL-04 payment gateway and BL-06 referral payouts (need commercial approval and a provider: honest unavailable state remains). Website chat attachments, typing indicators and push/SSE for visitors (polling only). Notification e-mail/push delivery channels |

Evidence (local, synthetic): unittest 352 OK (26 skipped) incl. `test_webchat` 2, `test_new_conversation` 2, `test_saas` usage/cost test, revocation alert test; PG16 disposable 26 OK (migration 031 applied, `webchat` in the channel constraint, schema version 30); Node 10; i18n OK; Playwright full run 186 passed, then fixed specs (service channel card count, settings tile count) pass; `webchat.spec` 4/4 (ar/en, desktop/mobile, routed https site, no real network), `completion.spec` 2/2. Known, not ours: `motion.spec` mobile (marketing, excluded, fails on base main).

## P7 (hardening and release readiness) — candidate `3c8d813`
- Security review of new surfaces; fix `3c8d813`: website chat session limit used a forgeable `X-Forwarded-For`; now the server-resolved address (test added).
- Gate on the candidate: unittest 352 OK (26 skipped); PG16 26 OK (schema v30); Node 10; `npm run check` OK; i18n OK; Playwright 189 passed, 1 skipped, 2 failed (mobile `motion.spec`, marketing, pre-existing on base).
- T01–T34 matrix, migration 022–031 rollout/rollback, idle review and open external gates: [RELEASE-READINESS.md](RELEASE-READINESS.md).

## P8-SETUP (AI development toolchain)
- Tools, sources, pins, licences, usage and smoke evidence: [docs/development/AI-TOOLCHAIN.md](../../development/AI-TOOLCHAIN.md). Routing table: `CLAUDE.md`. P8 scope: [specs/10](specs/10-visual-transformation.md).
- Pre-P8 baselines at `423c91d`: visual 168 screenshots (stable on rerun, not in Git; rebuild with `npm run qa:visual:baseline -- 423c91d`); axe 150/168 pass, 18 serious findings queued for P8l; Lighthouse table in AI-TOOLCHAIN.md.
- Environment change (approved by the owner on 2026-12-04): Default environment allows `mcp.context7.com`, `context7.com`.

## P8a/P8b (audit, direction, Design System V2 "Signal")
- Audit and direction: [p8/P8a-audit-and-direction.md](p8/P8a-audit-and-direction.md).
- V2 tokens and shared component rules are appended to `labbily/static/workspace-controls.css` and scoped to `body:not(:has(.public-site))`, so marketing and the public sign-in shell are untouched. Contrast is enforced by `tests/test_design_tokens.cjs`.
- a11y: the sign-in reset link has a 24px target; `.table-scroll` is a labelled, focusable region. `qa:a11y` on login, campaigns and workflows: 36/36. The full run before these fixes was 148/168, and the only failures were those two rules.
- Tests: full Playwright `tests/browser` 190 passed, 1 skipped. `component-gallery.spec` dark colours updated to the V2 tokens (intended change). Node token test 3/3.
- Visual: every workspace screen differs from `423c91d`, as intended, and was reviewed by eye across ar/en, light/dark and the three viewports. Known: the inbox header clips "New conversation" on desktop (pre-existing, A6, P8e).

## P8c (iconography)
- Registry, replaced glyphs and RTL rules: [p8/P8c-iconography.md](p8/P8c-iconography.md). Fixes a real RTL bug: Arabic flow notation pointed against the reading direction.
- Tests: affected Playwright suites 72 passed, plus the new Arabic direction test (shown to fail on the old code); i18n and `npm run check` OK.

## P8d (shell and navigation)
- Reviewed by eye: rail expanded and collapsed, profile menu, notifications panel and phone drawer, in ar/en, light/dark, desktop, tablet and phone.
- Fixed:
  - In the collapsed rail the profile menu was clipped by the rail's overflow and painted under the content. The rail now lets it overflow and stacks above the content; the nav list still scrolls on its own.
  - On phones the 360px notifications panel ran off the start edge. It now spans the top bar's width.
  - Escape closes the phone navigation drawer and returns focus to its toggle. The bell and profile menu already did this.
- Tests: `navigation.spec` popover test (4 fail without the fix) and drawer Escape test. Shell suites 50 passed, 1 skipped (desktop skip of the phone-only test).

## P8e (unified inbox)
- List header: the title sits on its own line, with "New conversation" (plus icon) and "V1 archive" in one row under it. They no longer clip (audit A6).
- Messages:
  - The thread no longer draws a card inside a card.
  - Inbound messages are neutral and sit at the start side; outbound are soft indigo at the end side.
  - AI replies are outbound with an indigo edge (new `ai` class from `agent_result`).
  - Internal notes are amber with a dashed edge.
- "Reply" and every `.link-button` render as links; an older button rule at (0,5,1) made them filled pills.
- Tablet (761–1100px): list and conversation are master-detail, with the existing "Conversation list" back button, and the profile sits beside the thread. Composer options wrap on narrow columns.
- Tests: new `inbox-layout.spec` (header actions inside the column, thread at least 450px, reply link transparent, tablet back; fails 4/4 without the rules). Inbox suites 33 passed.

## P8 amendment 1 (owner directive: radical redesign)
- Recorded in spec 10 §Amendment 1, WORKPACKS (P8-R) and CLAUDE.md. Reference study from Flovoo public pages: [p8/REFERENCE-STUDY.md](p8/REFERENCE-STUDY.md). The owner-approved environment change allows `flovoo.com` and `help.flovoo.com`.
- Evidence: `npm run qa:evidence` (before `423c91d` / after HEAD, 140 captures each, `qa-reports/evidence/index.html`). The `visual-evidence` workflow uploads the same on PR #51. Matrix: [p8/EVALUATION.md](p8/EVALUATION.md).
- CRM probe before the directive: list, board and profile captured. Gaps: separate toolbars, profile in a modal, board columns without data density.

## P8-R progress (amendment 1)
- **P8d-R shell** `b5f5c67`: new rail, command palette, profile dock. **P8e-R inbox** `807e69f`, reworked to the owner's reference screens `5b1a332`; follow-up `dbb606a`: emoji picker, voice notes (MediaRecorder → scanned attachment → WhatsApp `audio`; Ogg/MP4/MPEG signatures checked, WebM refused on WhatsApp; risk: some browsers record MP4/Opus, which WhatsApp may not play), and `inbox-composer.spec` changing a linked synthetic contact's stage from the header. **P8f CRM** `d51aec9`.
- **P8g automation builder:** rebuilt editor shell, library, nodes, inspector and drawer; workflow directory as cards. Browser suites (workflow-graph, flows, studio-operations, navigation, workspace-design, focused-workspace, inbox) 90 passed, 6 skipped; axe 12/12; unit, node and i18n checks pass. Evaluation row in [p8/EVALUATION.md](p8/EVALUATION.md).
- **P8h AI agents studio:** new directory and editor (section rail, card configuration, test chat beside the configuration, release stepper). New acceptance test: the side chat answers from knowledge added in the same session after the playbook autosave, and the directory search reopens the agent. Browser suites (agents, focused-workspace, studio-operations, navigation, workspace-design, provider-console, inbox, workflow-graph, flows) 104 passed, 6 skipped; axe 12/12; unit, node and i18n checks pass.

- **P8i remaining screens:** reports (one filter toolbar with a "More filters" popover, grouped KPI tiles, outcome cards), campaigns (delivery funnel card, channel and state pills), billing (plan card with meters, plan limits, resource tiles, cost card), channels nav; shared: workspace-scale section headings, corner table expand button, search fields with an icon. The billing page h1 is now "Plan and usage"; its browser test checks the h1 and the plan card label.
- **P8j motion:** one token set and shared enter, pop, slide, hover and meter-grow behaviour, all behind `prefers-reduced-motion: no-preference`.
- **P8k states:** inline themed state scenes replace the single fixed-colour empty image (`stateArt(scene)` in ui-components.js; `empty(title, body, scene)`); error states carry a small error scene. Tests updated to assert the inline art (scene, `aria-hidden`, no request) instead of the image file.
- **Fixes found by the full suite:** P8 page grids (`.campaigns-page`, `.billing-page`, `.agents-page`, `.flows-page`) now use a `minmax(0,1fr)` column, so a wide table scrolls inside its sheet instead of widening the page on phones; the reports "More filters" panel opens in the toolbar flow below 760px. `tests/test_channel_policy.py` still asserted that WhatsApp audio is unsupported; since `dbb606a` audio is supported from a scanned attachment, so the test now checks video as the unsupported kind and audio without an attachment.
- **Evidence (P8i–P8k):** axe 168/168 (pre-P8 baseline 150/168); unit 353 (26 skipped) pass; node 13/13; i18n pass; full browser suite in the commit message.
- **Known, not P8:** `motion.spec.cjs` "hero draws locally…" fails on chromium-mobile in this container (112 particles expected, 56 drawn) at the committed code as well; it covers the marketing hero, which is out of scope here.

- **P8l performance, accessibility and size.** Axe 168/168 (the 18 pre-P8 serious findings are gone). Lighthouse 13.7, desktop, simulated throttling, warm signed-in session, median of 3, the same machine and fixture for both revisions (the pre-P8 revision was measured from a worktree with today's runner):

  | Screen | Perf 423c91d → P8 | Best practices | LCP ms | CLS | TBT ms | JS KB (decoded) | CSS KB (decoded) |
  |---|---|---|---|---|---|---|---|
  | home | 98 → 98 | 100 → 100 | 1067 → 1119 | 0.001 → 0 | 0 → 0 | 192 → 205 | 144 → 273 |
  | inbox | 97 → 97 | 100 → 100 | 1142 → 1225 | 0.001 → 0 | 0 → 0 | 282 → 339 | 144 → 273 |
  | contacts | 98 → 98 | 100 → 100 | 1066 → 1116 | 0.001 → 0 | 0 → 0 | 217 → 233 | 144 → 273 |
  | campaigns | 98 → 98 | 100 → 100 | 1066 → 1066 | 0.001 → 0 | 0 → 0 | 217 → 231 | 144 → 273 |
  | workflows | 98 → 98 | 100 → 100 | 1070 → 1066 | 0.001 → 0 | 0 → 0 | 271 → 292 | 144 → 273 |
  | agents | 98 → 98 | 100 → 100 | 1066 → 1067 | 0.001 → 0 | 0 → 0 | 245 → 277 | 144 → 273 |
  | reports | 98 → 98 | 100 → 100 | 1065 → 1073 | 0.001 → 0 | 0 → 0 | 203 → 217 | 144 → 273 |
  | billing | 98 → 98 | 100 → 100 | 1067 → 1118 | 0 → 0 | 0 → 0 | 207 → 222 | 144 → 273 |

  The first P8 measurement found an inbox regression (performance 94, CLS 0.109, best practices 92). Two causes were fixed. The rail animated from 244px to 68px on first load; the first paint now places it without a transition. Inbox avatars, message initials and CRM stage pills used `style="--hue:…"` attributes, which the CSP refuses, so their colours never applied; they now use `data-hue` / `data-stage-n`, and one observer in ui-components.js sets the variables through the CSSOM. A new browser test fails on the shift (0.109) and on any CSP console error. Lab numbers, not field data.
- **Size review.** CSS doubled (144 → 273 KB decoded; 25.7 KB gzip for workspace-controls.css). The layered P8 overrides are live code: only 2 of 415 classes in workspace-controls.css were unused, and both selectors are removed. The workspace-scope prefix is 38 KB of the raw size and compresses well. Lighthouse shows no cost on the measured screens. Follow-up, not blocking: fold the P8 layers back into the base sheets (workspace.css, studio.css) and drop the superseded rules. JS grew 13–57 KB decoded per screen, from the redesigned inbox, agents and builder.
- **Not changed:** the rail logo `<img>` has no height attribute, but `brand.js` is on the do-not-edit list, and the collapsed rail fixes its height in CSS.

- **Phase-end review (`6f3bf61`).** Three review agents ran on `423c91d..HEAD`: code, silent failures and test coverage. Fixed:
  - the voice recorder lifecycle (recording outliving its conversation, a lost microphone, construct and start failures, double start, Note mode);
  - looser audio signatures (UTF-16 as MPEG, HEIC as MP4);
  - Enter sending a "/shortcut" literally;
  - "Mark shown as read" failing with 403 for sales;
  - the lost test-chat question and tag text;
  - raw error codes;
  - a hidden CRM-settings failure.

  New tests cover cross-tenant, other-ticket and unscanned audio attachments, kind mismatches, spoofed signatures, and the recorder lifecycle with the shortcut in the browser. Each new browser test was checked to fail without its fix.
- **P7 gates rerun on `6f3bf61`:** see RELEASE-READINESS.md, "Gate run on the candidate".
  - Python 353 OK (26 skipped); compile; PostgreSQL 16 26 OK (schema 30); Node 13; `npm run check`; i18n.
  - Browser 216 passed, 7 skipped, 1 known marketing failure.
  - Axe 168/168; visual 168/168 against the new P8 baseline; Lighthouse at the pre-P8 level.
  - Security review recorded; marketing paths unchanged since `4a2bf5f`.

## P9 (staging preview and owner acceptance) — 2026-12-04/05
Owner directive: a protected, isolated preview of PR #51 for the owner to try. No merge, no production deployment, no production migrations, no customer data, no new paid resources. None of these happened. Preview URLs and demo credentials are given to the owner in chat only and are not in Git (AGENTS.md).
- **Vercel:** one preview deployment of `docs/blueprint-v1.0`, created through the API because `vercel.json` disables Git deploys outside main. Vercel Authentication (SSO) protects it. `vercel.json` and the production environment are unchanged. The preview-only variables are scoped to this Git branch.
- **Database:** a new database `labbily_p9_preview` on the existing staging endpoint (`ep-holy-breeze-…`, not the production project). The app connects as `labbily_p9_runtime`, a DML-only role. `db.pg_url()` accepts this pair only when `VERCEL_GIT_COMMIT_REF` is `docs/blueprint-v1.0` (`88f7cbc`, tests in `tests/test_preview_database.py`). Hosted deployments never migrate (`VERCEL_ENV=preview` refuses `migrate()`).
- **Migrations 022–031:** first 001–021, then 022–031 applied to the staging database only, from the statements a local `migrate()` produced. Result: schema version 30, a schema fingerprint identical to the local real migration, and identity backfill 4/4. Production was not touched.
- **Data:** synthetic only. Two tenants (`demo-oasis` and `demo-isolation` for the cross-tenant check), seven users (admin, supervisor, two sales, marketing, provider, and the other tenant's admin), 19 contacts with stages and notes, 10 conversations on WhatsApp, Instagram, Messenger and website chat, 5 tasks, 5 workflows, an AI agent draft, 2 campaigns, a support ticket and notifications. Generated by `scripts/seed_staging_demo.py` locally, then loaded. Row counts match the local run.
- **Product fixes found while preparing:** WhatsApp contacts now take the profile name instead of the phone number (`d2b47fe`). The floating navigation rail has its own close button, because below 1200px it covers the topbar toggle (touch users had only the scrim, and a tap on the toggle position opened the logo link).
- **CI:** the browser job ran past its 18-minute budget once P8 grew the suite, so 80 webkit-mobile tests never ran. It is now one job per browser project; a `browser` job keeps the required check name and is green only when all three pass. Two tablet tests assumed the desktop layout (rail toggle reachable, inbox list beside the thread); they now follow the tablet layout.
- **Remaining limits of the preview (not hidden):**
  - no media storage: voice notes and uploads return 503;
  - no background worker: outbound replies stay queued;
  - no AI provider key: agent runs and tests are unavailable;
  - no Meta tokens: channels are not connected to real WhatsApp/Instagram/Messenger accounts;
  - the seed repeats the first message of three conversations;
  - excluded tables (webhook events, sessions, rate limits) start empty;
  - the `labbily_p9_runtime` role can connect to the older `wasla_staging` database through its PUBLIC CONNECT grant, but holds no table grants there;
  - **CI on `27052d4` (code head of P9):** scope, acceptance, postgres and visual evidence pass. Browser, now complete for the first time since P8 (no tests left unrun):
    - chromium-desktop 110 passed, 1 failed;
    - firefox-tablet 107 passed, 1 failed;
    - webkit-mobile 97 passed, 6 failed.
    So the required `browser` check is red. Every failure passed on an earlier run and is intermittent:
    - `motion.spec:135` (reduced-motion state) and `organizations.spec:9` (the other tab's reload): reproduced locally in Chromium, 1/16 and 2/16 repeats;
    - WebKit only, not reproducible here because WebKit cannot be installed in this container:
      - WebKit reports a request cut off by a reload as a page error (`Fetch API cannot load … due to access control checks`; inbox-composer header test, service V2 ar/en), although the app catches those rejections;
      - the voice-recorder bar did not appear (inbox-composer voice tests);
      - an onboarding field timed out.
    These need a stabilisation workpack before merge. Tests were not skipped or loosened.
- **Stabilisation (`b1091f4`):** each failure had a cause in the app or in a test stub, and each is fixed there. No test was skipped or loosened and no baseline was refreshed.
  - `motion.spec:135`: Chromium compares a `MediaQueryList` with the state last read through `.matches`. `motion.js` read the listened list from IntersectionObserver/visibility callbacks, so a read before the rendering step swallowed the reduced-motion `change` event. Reads now use a second list. The test mounts an element right after the change, which makes the race deterministic (old code: 4/4 fail).
  - `organizations.spec`: `switch-workspace` deletes the old session as it commits. The other tab's reads still in flight answered 401, and it went to `/login` before the identity broadcast arrived. Session-changing requests now broadcast `identity-pending` first. A 401 inside that window waits for the outcome and reloads into the new session, and a tab still loading its identity also reloads. The test holds a stale-session read until it has answered 401 before the switch responds (old code: 2/2 fail).
  - WebKit "Fetch API cannot load … due to access control checks": WebKit logs a console error, which Playwright reports as `pageerror`, for a request a navigation cuts off or one started during unload. No promise was unhandled.
    - `/draft`: leaving the inbox saved the draft from `pagehide` with a plain fetch, and WebKit refused it, so the draft was lost. It is now a `keepalive` request. New test: "a draft typed just before leaving the page is kept".
    - `/tickets?…`: the test reloaded while the list was still reloading after a stage change. It now waits for the row to show the new stage.
  - Voice bar (WebKit): these tests had never passed on webkit-mobile. Playwright's Linux WebKit has no `navigator.mediaDevices`, so the test stub threw before replacing `MediaRecorder`. The stub now defines `mediaDevices`.
  - Onboarding (ar, WebKit): failed once in two runs. The CI artifacts (traces) are on a host this container cannot reach, and no cause was found in the code. It passed on `b1091f4`. Watch it.
  - Evidence:
    - local Chromium (pinned Playwright 1.56.1, at the three CI viewports 1440×1000, 820×1180, 390×844), `--repeat-each 16`: motion:135 + organizations 96/96; inbox-composer, service and onboarding: desktop 242/242 (all specs ×16), tablet 160/160, mobile 160/160;
    - CI on `b1091f4`: browser green (chromium-desktop 112 passed/1 skipped, firefox-tablet 109/4, webkit-mobile 104/9); scope, acceptance and postgres pass.
    - CI on `29e0dff` (docs only): webkit-mobile red on two other intermittent tests, both of which failed before this work: `meta.spec:10` (failed on main `4a2bf5f` too) and `agents.spec:78` (failed once before, run 47402042661). They were not changed. Diagnosing them needs the CI trace artifacts, which this container cannot download (blob host blocked).
- **Before merge:** remove or review the branch-scoped preview variables and the `labbily_p9_preview` pair in `db.pg_url()`.

## P9-R (owner feedback refinement) — delivered, 2026-12-05; stopped at the owner gate
- Scope: [specs/11-product-refinement.md](specs/11-product-refinement.md); per-item evidence: [p9/OWNER-FEEDBACK-MATRIX.md](p9/OWNER-FEEDBACK-MATRIX.md). Owner-approved in one brief: setup, then R1–R9 continuously; stop at the final owner gate.
- Done: P9-R-SETUP `ea94c6d` (design/a11y/ux-copy skills, feature-dev agents, playwright-cli, 7 Labbily skills); R1 feedback `87881d4`; R2 cards + ChannelBadge `deed365`; R3 rail/logo `fea3bc0`; R4 Shared Components V3 `8c1b7ab` (`components.js` chunk loaded before every workspace route); R5 advanced tasks `a82109d` (migration 032, schema v31; `task_engine.py`; `process_tasks` in the durable tick); R6 automation connection chips and Arabic labels `9c50a98` (display only, no schema change); R7 WhatsApp website widget `c68fcaf` (migration 033, schema v32; `wa_widget.py`, `wa-widget.js`, `wa-widget-builder.js`); R8 consolidation `503becc`; R9 review and gate fixes `bd05fce`, `0a1e014`, `b0feae6`.
- Evidence at R5: Chromium browser suite 131/131 local; Python 339 passed, 1 env-only failure (`pglast` not installed locally: `test_restore_portability`). Firefox/WebKit and PostgreSQL run in CI only.
- R9 gates on candidate `b0feae6`: see [RELEASE-READINESS.md](RELEASE-READINESS.md) (P9-R section). Protected preview redeployed from the candidate (Vercel target preview; URL in chat only, never in Git). Staging `labbily_p9_preview` at v32.
- Resume point: **owner gate.** Owner acceptance of the preview, then merge of PR #51, deployment and production migrations 022–033. No further workpack without an owner decision.
- Lesson: run `node --test tests/test_*.cjs` with every UI workpack; a red node test stops the chromium CI job before its browser suite.
- Local browser runs need `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium` (config falls back to Playwright's own browser in CI).
- Owner gates recorded: task attachments need private storage + scanning approval (R5.6).

## P9-Q (quality engineering and stabilization) — merged, 2026-12-05
- PR #55 (`e90630c`): route loader (ordered chunks, no preload reuse) and WebKit test stabilization (instant scrolling by default, frozen policy clock).
- PR #56 (`a173c19`): the fixture's `page.goto` waits for a rendering route; `route-lifecycle.spec.cjs`.
- PR #57 (`e6210a4`): the WhatsApp preview skips unchanged renders, so axe no longer scans a re-mounted panel.
- PR #58 (`b54651e`, CI 9/9 on `19eba8f`): `labbily-quality-engineering` skill, Playwright Test Agents, `QUALITY-AUDIT.md` (12 root causes), coverage A–D (smooth scrolling, entrance animations, rapid navigation, conditional `accessibility` CI gate), and the widget Escape fix.
- Production workflow failures on `main`: recorded only, in `OPERATIONS-OBSERVATIONS.md`.

## P10 (advanced engineering, owner-authorized 2026-12-05/06) — complete on the branch, at the owner gate
- Scope: `P10/MASTER-ORIGINAL.md` (binding), plan `P10/workpacks.json`, progress `P10/progress.json`. Direct commits on `docs/blueprint-v1.0`; no P10 branch or PR; #51 stays open.
- Resume: `ltees.py status` then `ltees.py context --files`. Checkpoints are the source of truth for which workpacks passed.
- P10.0 intake `2a42f0f` + checkpoint `35a3038`: live refs, handover discrepancy (no `DEVELOPMENT-HANDOVER.md` at intake; STATE.md is the handover; the orientation file was added later by PR #59), runtime plugin inventory — `P10/INTAKE.md`.
- WP-00 (LTEES): incremental index, test selection and structured reports, transcript usage tracker, `status`/`reconcile`, report-verified checkpoints, policy-guard `PreToolUse` hook (live in the client and in `claude -p` children), session runner with explicit tool allow-list and hook. 25 LTEES tests. Measurements and pilot: AI-TOOLCHAIN.md "P10 — LTEES". Baseline before P10 code: Python 380 OK (28 skipped) in 107 s, Node 13/13.
- P10.1 architecture audit: `P10/ARCHITECTURE-AUDIT.md` (Lighthouse `p10-baseline` on 13 screens; `arch_metrics.py` static baseline) and ADR-002 (evolve the frontend in place: ES modules + esbuild, safe `html` templating, one component system — no framework rewrite), ADR-003 (workspace stylesheet set without the marketing sheets, `@layer`, one token source), ADR-004 (keep the FastAPI monolith; typed request models; measure connection cost before changing it; evaluate RLS). Findings to fix later: Channels CLS 0.297 (navigation), CSS 305 KB/screen vs 144 KB pre-P8 (design), legacy `modal()` 55 uses (components).
- P10.10 evaluation: `P10/INFRA-EVALUATION.md`, ADR-005. Measured: 2 DB connections per authenticated call (auth dependency + handler), 7–26 per screen open; new TLS+SCRAM connection 9.7 ms p50 vs 0.24 ms reused (local PG16 floor); the every-minute Neon trigger keeps production compute awake (~145 active h this period, read-only Neon counters). Decision: keep Vercel + Neon; per-thread connection reuse + Server-Timing in the infrastructure workpack; idle-trigger trade-off is an owner decision. Tools: `request_profile.py` + `request_profile_drive.cjs` (per-request DB profile of the fixture).
- P10.2–3 design `3d7ae20` (+ `4855348`, `122c307`, `7a9973b`): ADR-006 — Noto Sans Arabic + Plus Jakarta Sans variable subsets scoped to `<html data-surface="workspace">` (marketing fetches none of them, proved in tests), one type scale 11–22 px folded by `type_scale.py --check`, density 32/36 px controls (40/44 on touch), topbar 48, rail 232, card padding 16, colour unchanged. Frozen gate on `7a9973b`: Python 368 OK, Node 3/3, Chromium 145, Firefox 139, WebKit 134, axe 168/168. Before/after: 140 screenshot pairs; metrics in ADR-006 (max sizes per screen 11 → 7). Known residuals listed in ADR-006 (inbox/settings titles, input heights, two 20 px cards).
- P10.5 components `41154df`, `3a824b5` (+ LTEES `240efff`, `b095909`): clearable V3 select (× / Delete / Backspace, `aria-keyshortcuts`), `peopleSelect()` searchable people picker with avatar and role line (team-note mention, ticket assignee); the collapsed mention field (root cause `contain:inline-size` in a flex row) fixed in the shared rule; every legacy `modal()` / `openFormDialog` now has the V3 structure (header, scrolling body, Cancel-then-primary footer, phone bottom sheet, unsaved-changes guard, focus return); workspace fields at `--control-default` (the public sheet's 12px padding made them 46px — ADR-006 residual closed). Negative tests: mention to another tenant, unknown, inactive, ineligible role and non-assignee sales all 422 with no ticket change. Gate on `3a824b5`: Python 44, Chromium 149, Firefox 19 and WebKit 19 (component specs), axe 168/168.
- P10.6 navigation `a63893b`..`8cc5735`: in-flight route placeholder is the page-heading markup at the final 22px size (was a bare `<h1>` at the public sheet's 65px) with a reserved subtitle line; after 120 ms a toolbar-and-rows skeleton (`role=status`) instead of the 140px spinner; page headings top-aligned without the public sheet's 24px `.actions` margins (Contacts/Reports headings were 94px). Channels composes its four network-step renderers off-screen and reveals once: Lighthouse (same machine, 3 runs) Channels performance 83 → 97, CLS 0.276 → 0; inbox/contacts/reports unchanged within noise. In-app route latency (`route_latency.cjs`, 5 rounds, warm medians 60–281 ms) unchanged within ±20 ms: it is API-bound (Channels 4 sequential steps) → infrastructure workpack. Earlier route guarantees (abort, routeVersion, rapid navigation, scroll) kept: 30 related specs pass. Gate on `8cc5735`: Chromium 152, Firefox 25, WebKit 26, axe 168/168.
- Same-second message order (QUALITY-AUDIT row 13): messages are now created with time-ordered ids (`db.message_id()`), so the `(created_at, id)` order of the thread, its history pages and the list's last message follows creation order. It caused the only failure of the inbox gate on `cc12c66` (Chromium, grouped notes). `tests/test_message_order.py`: old code 3/3 fail, fix 10/10; the browser test 10/10; 95 affected Python tests pass.
- Ordering acceptance (`P10/MESSAGE-ORDERING.md`): concurrency, processes, frozen/backward clocks, delayed webhooks, mixed legacy/new cursor pagination and cross-instance skew tested (8 Python tests). Guarantee: one stable order for every reader, creation order per instance; not causal order across skewed instances (bound documented). A database `seq` per conversation is recorded for P10.10, not adopted (no migration without evidence). Found and fixed: repeated day separators after a late webhook (QUALITY-AUDIT 14).
- P10.4 inbox accepted (checkpoint on `1915a7a`, gate `20261208T205301-inbox-gate`): Python 419 (28 PostgreSQL-only skips), Node 3/3, Chromium 162, Firefox 31, WebKit 25, axe 168/168. Composer one line 141 → 73 px (desktop), thread header 64 → 56 px, messages' share of the viewport 72 → 77 % (1440) and 65–67 → 73 % (390); send keeps a 40 px target on phones. Ordering kept as time-ordered ids, no migration; a per-conversation database sequence is recorded for P10.10 (`P10/MESSAGE-ORDERING.md`).
- P10.7 calendar and organization timezone accepted (checkpoint on `671e59a`, gate `20261208T215138-calendar-gate`): Python 425 (28 PostgreSQL-only skips), Node 7/7, Chromium 163, Firefox 28, WebKit 28, axe 168/168. The organization's IANA timezone (`db.tenant_zone`, settable in Settings → General, 422 `invalid_timezone`) now drives /api/me, business hours, SLA reports, quiet hours and recurring tasks; the browser uses `orgZone/zoneWall/wallInstant`. Compact picker: date-time 470×388 → 414×322 px, date 300×383 → 266×293, time 280×388 → 230×290, phone date-time sheet 580 → 437 px; popovers size to their content (a percentage grid width had resolved to 1,000,000 px, caught by a new no-sideways-scroll assertion). No migration.
- P10.8 template library accepted (checkpoint on `d9e2aba`, gate `20261209T001708-templates-gate`): Python 438 (28 PostgreSQL-only skips), Node 13/13, Chromium 167, Firefox 38, WebKit 39, axe 168/168, PostgreSQL 28. One library for synced, starter and draft templates with named or positional variables, favourites, industry/account filters scoped to the items they describe, keyboard preview and "Use as a draft"; submission sends Meta's named examples for body, header and URL (`P10/META-CONTRACT.md`); approved templates in the inbox sender (reopens a closed 24-hour window), automations and campaigns. Migration `034_template_library.sql` (version 33, additive) is deferred to release with 022–033 (D3). The first gate on this sha had one unexplained Firefox failure (keyboard peek, see RELEASE-READINESS); isolated runs and the rerun passed.
- P10.9 functional development accepted (checkpoint on `10fffc4`, gate `20261209T052658-functional-gate`): Python 445, Chromium 170, Firefox 25, WebKit 25, axe 168/168, PostgreSQL 28. `P10/GAP-MATRIX.md` classifies all 99 catalogued features (70 verified, 16 partial, 11 gated, 2 missing; IN-06 corrected after the checkpoint) with a prioritized backlog. Delivered: duplicate a workflow or an agent as a new draft (never live; agent copies keep their saved test scenarios and must be tested before publishing; other organization 404, sales 403, agent cap checked under the organization lock) and an inbox campaign filter kept in saved filters. No migration.
- P10.10 implementation accepted (checkpoint on `c89d95e`, gate `20261209T091022-infrastructure-gate`): Python 454, Node 22/22, Chromium 170, PostgreSQL 36 with connection reuse and 28 with it off on a fresh database. ADR-005: `db.transaction()` reuses one PostgreSQL connection per worker thread (separate BEGIN … COMMIT each, nested transactions on their own connection, a dropped connection replaced before the first statement, idle > 60 s replaced; `LABBILY_DB_REUSE=0` rolls back). API responses carry `Server-Timing` with transactions and new connections. Local PostgreSQL: 20 → 0 new connections per inbox screen, median 11.9 → 3.4 ms, 8 parallel callers 131 → 253 requests/s at the same 9 server backends. No migration, service or cost change; production enablement stays an owner release decision.

- P10.12 quality accepted (gate `20261209T154754-2fec078f-quality-gate` on `2fec078`; result `P10/QUALITY-GATE.md`): Python 454, Node 22/22, Chromium 171, Firefox 165, WebKit 160, axe 168/168, visual 168/168, PostgreSQL 36 (reuse on) and 28 (reuse off); CI green on `2fec078`. The gate found a real defect: a resting pointer took the template preview from keyboard focus after a repaint (the P10.8 Firefox one-off, now in WebKit). Fixed with a regression test that fails in three engines on the old code (QUALITY-AUDIT row 15). Visual baselines rebuilt at `2fec078` after a side-by-side review of the P10 differences against `ee41464` (166/168 differ by 2–8 %, intended type and density). Security review of P10.8–P10.10 server changes: no blocking issue. Performance against `ee41464`, same machine: Lighthouse 98 → 98, Channels CLS 0.297 → 0, LCP flat, requests flat, JS +4 %, CSS +11 % (new UI; fold the P8 layers to reduce it).
- P10.14 staging accepted (owner-authorized 2026-12-09; gate `20261209T190101-staging-gate` on `d3a9a8d`): protected Preview `dpl_FXfALe3mZ1oAwtwwPUa6RZD13nFc` of the CI-verified candidate `788c670` (READY, SHA and ref verified, target preview, branch alias only, SSO on; URL in chat only). Staging database `labbily_p9_preview` at v33 (migration 034 once, before the deploy, not repeated; 128 tables equal to local `migrate()`); the deployment connects as the DML-only `labbily_p9_runtime` (seen in `pg_stat_activity`). Health 200 with a database round trip, signed-out 401s, inbox shell 200, asset hashes equal to the candidate, no runtime errors. The deploy went through a narrowly scoped guard rule (`d3a9a8d`): Vercel `create_deployment` asks the owner only for this project, branch and the SHA in `P10/staging-authorization.json` with green CI; everything else stays denied. Signed-in journeys need a session behind SSO, which this session cannot get without a protection bypass: left to the owner (list in `P10/COMPLETION-REPORT.md` §21). Final report: `P10/COMPLETION-REPORT.md`.
## P10-R (owner feedback correction, owner-authorized 2026-12-09) — complete on the branch, PENDING_OWNER_ACCEPTANCE
- Scope: `P10-R/Labbily-P10-R-Execution-Plan.md` (entry `P10-R/START-AR.txt`), plan `P10-R/workpacks.json`, progress
  `P10-R/progress.json`. Report: `P10-R/REPORT.md`.
- Checkpoints:
  - R0 intake `96e8b41`.
  - R1 design `f2599c4`.
  - R2 templates `74a297a`.
  - R3 settings `ca2e84f`.
  - R4 Lead Forms `fe0cf80` (migration 035).
  - R5 channels `d728e13`.
  - R6 widget builder `ef5d3a3`.
  - R7 workflow and agent cards `1d56c5e`.
- R8 final candidate `b0525c1`, CI green in all nine checks.
  - The whole-suite browser budget went from 18 to 25 min (QUALITY-AUDIT row 19). No code slowdown: A/B on one machine.
  - Staging `labbily_p9_preview`: migration 035 applied once (v34, 131 tables), runtime role DML-only.
  - Protected Preview `dpl_AE1vMSKXgJ4Te3X3hBsqyRm47nVw`:
    - READY at `b0525c1`, target preview, branch alias only, SSO on;
    - health 200 with a database round trip, signed-out 401s;
    - asset hashes equal the candidate's; runtime role seen in `pg_stat_activity`;
    - no runtime errors on this deployment.
  - Signed-in journeys: PENDING_OWNER_ACCEPTANCE (list in the report).
## UX reset pilot (owner directive "UX RESET APPROVED", 2026-12-10) — PILOT_AWAITING_OWNER_APPROVAL
- Scope: `P10-R/UX-RESET/START.md`, `DESIGN-CONTRACT.md`, `PILOT.md`; plan `P10-R/UX-RESET/workpacks.json` (LTEES phase pointer
  now `P10-R/UX-RESET`). Report: `P10-R/UX-RESET/PILOT-REPORT.md`. `ROLLOUT.md` not read; rollout waits for owner approval.
- Pilot routes only: Settings > Organization > General and Settings > Template library (new icon rail, contextual settings menu,
  D4 tokens, IBM Plex Sans Arabic/Inter). Other routes unchanged.
- Migration 036 (tenant profile: industry, team size, country, phone, website); staging v35. Production migrations now 022–036.
- Protected Preview `dpl_7QoZ1xAnm5fHaGVhVukoZ9zEFhB1` at `e6f95d6` (CI green, three engines), verified signed out; signed-in
  review is the owner's acceptance.
- Owner corrections F01–F05 (`PILOT-OWNER-FEEDBACK.md`): flag/dial-code picker, blank workflow menu fix, template library
  (sectors, filters, chips, 57 starters, green variable labels), inbox warm canvas, Tajawal. Code `e76ec2b` + `5ae11c1`; CI
  48554498854 green; Preview `dpl_GfvT2pkiNoYUAXAN1my3RjZWr8VN` at `5ae11c1` verified signed out (report addendum). Still
  PILOT_AWAITING_OWNER_APPROVAL.
## UX reset rollout (owner directive "UX RESET ROLLOUT AUTHORIZED", 2026-12-10) — ROLLOUT_AWAITING_OWNER_APPROVAL
- Pilot approved by the owner. Contract `P10-R/UX-RESET/OWNER-ROLLOUT-APPROVAL.md`, plan `ROLLOUT.md`; LTEES plan
  `P10-R/UX-RESET/rollout/workpacks.json` (phase pointer `P10-R/UX-RESET/rollout`). Report: `P10-R/UX-RESET/ROLLOUT-REPORT.md`.
- U1–U5 checkpointed (code `764cd17`, `997037f`, `38c0400`; LTEES full run at `38c0400`: Python 473, Chromium 260 passed).
  Every settings destination in the icon rail + vertical settings tree, no tabs; R02 geometry; R03 phone country (migration 037,
  staging v36); R01 composer on the conversation canvas; dialogs/toasts on the approved tokens and Tajawal/Inter.
- U6: phone rail targets 44px (WebKit finding). Final candidate `84e220b`, CI 48650271919 green (three engines); protected
  Preview `dpl_6Z8B5tvHF5mTayQPdyJMdXKQHZqp` verified signed out; signed-in journeys PENDING_OWNER_ACCEPTANCE.
- R04–R06 (owner directive "FINAL ROLLOUT CORRECTIONS"): R04 no inbox gap (`--topbar` 0 where the bar is hidden); R05
  one template component on Templates and the library (old renderer and external preview deleted); R06 monochrome tokens
  in the body-level block, with meaning colours kept. Details and evidence: ROLLOUT-REPORT §R04–R06.
  Candidate `fe68e3f` (CI 48668229974 green, three engines); protected Preview `dpl_GcajmEENfXdYnu3K4HjfyfsGc7J7` verified
  signed out. ROLLOUT_AWAITING_OWNER_APPROVAL.
- R07–R08 (owner directive "FINAL UI CORRECTIONS"): Lead Forms stepper rebuilt as separate number/title/badge cells
  with a "Needs review" badge; calendar add control shows only over empty time and never takes a card's click.
  Evidence: ROLLOUT-REPORT §R07–R08. Candidate `44d1e16` (CI 48682928362 green, three engines); protected Preview
  `dpl_BcJNVWg78xofCMqqEsM7gPSUBWcX` verified signed out. ROLLOUT_AWAITING_OWNER_APPROVAL.
- R10 (owner directive "COMPONENT SYSTEM MODERNIZATION"): Tajawal/Inter on every portaled component, 400/500/700
  weights, 40 px controls (44 touch) with soft edges and one focus ring, task drawer rebuilt (560 px, fixed head/foot,
  contact search, reminders switch, honest Google Calendar state), date/time picker restyled, rich-text toolbar and
  dropdowns modernized. Evidence: ROLLOUT-REPORT §R10, QUALITY-AUDIT row 20. Candidate `2b84181` (CI 48715497235 green,
  three engines); protected Preview `dpl_3RoWV3bbegWJ1Xbj5yCK68iXx5D5` verified signed out. ROLLOUT_AWAITING_OWNER_APPROVAL.
- R11 (owner directive "R11 FINAL CORRECTIONS"): real Google Calendar integration (admin-enabled app per organization,
  per-member OAuth with PKCE and single-use bound state, sealed tokens, bounded bidirectional sync worker, task drawer
  switch), avatar menu, My account page and member profile under Members. Migration 038 (v37) applied to staging
  `labbily_p9_preview` only. Evidence: ROLLOUT-REPORT §R11. Candidate `687cfad` (CI 48784634663 green, three engines);
  protected Preview `dpl_57xrgMDi6GhwHaBSw4jD1yhem6iS` verified signed out. GOOGLE_CALENDAR_LIVE_VERIFICATION_BLOCKED
  (owner checklist `P10-R/UX-RESET/R11-GOOGLE-CALENDAR-SETUP.md`). ROLLOUT_AWAITING_OWNER_APPROVAL.
- R12 (owner directive "R12 WORKSPACE OPTIMIZATION" + "R12 CI BLOCKER RESOLUTION"): workspace density at 100% zoom
  through tokens (rail 48, tree 204, controls 34, compact 32, conversation row 88, 7 rows visible at 1440×900), the
  phone drawer root cause (rail rules applied while the drawer was open; coarse-pointer rail overflow), and the Setup
  Hub replacing the setup checklist. CI blockers fixed at the cause (preview cap, reserved unread slot, settled library
  refit, constant unread time weight). Candidate `14bcfce` (CI 48838128023 green, three engines); authorization
  `5ea28c9`; one protected Preview, staging v37 unchanged. Evidence: ROLLOUT-REPORT §R12.
  ROLLOUT_AWAITING_OWNER_APPROVAL.
- R12.1 (owner directive "R12.1 COMPACT DENSITY & DESKTOP NAVIGATION REFINEMENT"): compact density to the owner targets
  through workspace tokens (rail 44, settings menu 188, controls 32/compact 30, inbox list/details 248/264, conversation
  row 78 with 8 rows visible at 1440×900, table row 41, task drawer 480, page headings 18, body 13) and a root-cause
  refinement of the desktop rail (border inside the width clipped items, indicator outside the nav clip, uneven spacing,
  dark-theme logo, native title tooltips replaced by one accessible tooltip). Setup Hub unchanged. Candidate `8c3964c`
  (CI 48859238667 green, three engines); authorization `2764cf5`; one protected Preview
  `dpl_GkVMcBM2nbwkKRXqJ3XFMBuExZsH`, staging v37 unchanged. Evidence: ROLLOUT-REPORT §R12.1.
  ROLLOUT_AWAITING_OWNER_APPROVAL.

## P11 Revision 3 · historical OWNER_REVIEW_READY for 4242068 · 2026-12-12

- Prior review covered the frozen application at `424206887a24d1e3ce233133fba50b468822cefd` on PR #51. [Candidate, checklist and open gates](P11/OWNER-REVIEW.md). Any subsequent record-only commit does not change this preview.
- Staging only, migration 039 applied to the isolated synthetic database (schema 38). No production action. Q06 and Q08 remain open. That candidate was offered for owner review, without authority to release or start P12.
- LTEES retains P11.0–P11.2 as scoped checkpoints. The first unclosed workpack at that time was P11.3. The review record is separate from completed checkpoints.

### P11 correction evidence in chronological order

- P11-C00 · 6be7161 · Supplemental graph and resume validation, original checkpoints preserved
- P11-C01 · 733b3f1 · AR and EN report journeys, dashboard and service compatibility, no obsolete reads
- P11-C02 · 4b99483 · Shared chart journeys in both locales with gap and zero parity, keyboard, touch and lazy tables
- P11-C03 · 2af1281 · R12.3 regression and eight edge placements, chart values, touch, resize and focus retention
- P11-C04 · 7597dc3 · Four dashboard journeys, scoped layout, cohort and role assertions, AR and EN service navigation

- P11-C05 · 45d8e39 · PostgreSQL message grouping, activity windows, queue heatmap and rendering changes tested. C-Q06 failed the repeated TBT budget. The 90k fixture also exceeded proposed warm p95 on operations and responses.
- P11-C06 and C07 · independent integration checks, review matrix and rollback notes recorded without acceptance events. The old preview is not this candidate. No pointer restoration until dependencies pass. No release or next phase.

- P11-C05 · ff2ee1a · Matched two-CPU C-Q06 passed. See correction evidence for unpinned variance and remaining scale limitations.
- P11-C06 · 138f6cd · ff2ee1a CI 49001951907 and Visual 49001951931 passed. All 120 view checks, P11.3 through .11 technical reconciliation. Final Q08 open.
- P11-C07 · 0fa0b2b · ff2ee1a dpl_8REX6FM6VRC5VJHSbGRYwKvAhNhP protected READY. Schema 38, SSO, readiness, workspace documents and analytics authentication verified. Final Q08 open.
### P11 intake history

The owner authorized execution exclusively on `docs/blueprint-v1.0` under PR #51. The remote at `1aa6900` was the direct parent of `1c51d41` and `193faa3` followed it. A fast-forward preserved both commits and their exact tree. All six report channel tests passed again after integration. No main merge, deployment, production access, provider traffic or new operating cost.

- **P11.0 passed at `2a6e318`** on baseline `5159343`. Owner-provided ZIP verified via stage-p11 against the approval digest below, 48/48 manifest files and 53 requirements in 13 workpacks validated. See [inventory](P11/INTAKE.md), [written evidence](P11/PARITY-REGISTER.md) and [LTEES checkpoints](P11/progress.json). 42 runner tests passed. Q08 intake records readiness only. The owner directed text-only implementation with any video-dependent review deferred to final owner acceptance. No visual signoff or release.
- **P11.1** Telemetry at `6080d98`, migration 039 for isolated development only. See [contract and rollback](P11/FACTS.md). 114 affected tests, 31 PostgreSQL tests and five PostgreSQL facts cases passed after removing a redundant lock on the tenant row.
- **P11.2** Shared read layer at `b5ea99e`, Q08 owner review reserved. See P11/READS.md.
- **P11.3–P11.10 candidates** at `5971865`, `f5b304d` and `c3e7de5` plus the verified-link correction `458a237`. [Implementation and evidence](P11/IMPLEMENTATION.md) records all 53 IDs across 13 workpacks. Q08 remains open at P11.3 by the owner's text-only evidence directive. Independent functional work may advance without awarding a visual pass.
- **P11.11–P11.12** See the review record for final candidate tests and pending approvals.
- **Resume** via `python tools/ai-engineering/ltees.py context --files` on this branch. P10-R history remains closed.
- **Local code** `1c51d41be83ba67ed25539b9cddc02b28a388dc7` applies channel and managed-team scope to Messenger metrics, keeps accessible empty accounts, limits service report queries to necessary data and corrects the current SLA timezone and WhatsApp delivery descriptions. Existing report contracts only.
- **Evidence** on Python 3.12.14 with synthetic data. `PYTHONPATH=.:tests python -m unittest -v test_report_channels test_service_v2 test_service_completion test_channel_policy test_channel_cards test_webchat test_wa_widget test_meta_onboarding test_meta_pages test_campaign_delivery test_p1_closure test_org_timezone test_completion test_workspace_foundation test_openapi_contract test_inbox_p2` passed 145 tests on SQLite. Local PostgreSQL 16.2 passed `PYTHONPATH=.:tests python -m unittest -v test_postgres` (31 tests) plus all six new cases run individually in fresh databases. `python -m scripts.benchmark_service --messages 1000 --workers 4 --output qa-reports/benchmark.json` passed with 1,000 duplicates, 1,000 distinct tickets and zero tickets visible across organizations. No full phase gate or hosted verification.
- Verified event ingestion and channel filtering for WhatsApp, Instagram, Messenger and website chat locally. Simulated provider responses only. Snapchat profile sync remains read-only. TikTok messaging remains blocked pending approval and a provider contract. Both reject customer messaging. Reconcile this baseline with the original capability matrix when available.

## Historical directives and prior release notes (superseded where inconsistent with the review above)
- **P10-R / UX reset: `OWNER_APPROVED_AND_CLOSED` (2026-12-12).** The owner approved candidate `df96b19` and every
  earlier correction (`P10-R/UX-RESET/OWNER-FINAL-APPROVAL.md`). All rollout workpacks are closed in LTEES.
  Not verified and still open for production readiness:
  - live R2 media configuration and end-to-end verification;
  - Google Calendar OAuth configuration and live verification;
  - permanent production environment configuration (migrations 022–038, database endpoint, merge and deploy by owner
    decision).
- **Owner phase-order directive (2026-12-12): P11 — Dashboard and Reports (one integrated phase); P12 — Software Architecture and Engineering Improvements.** P11 is next, P12 follows its acceptance and closure; neither phase has started. Earlier contrary numbering is superseded. Each requires its own execution directive; this ordering decision does not authorize implementation. PR #51 stays open.
- **Historical P11 plan selection: `PLAN_APPROVED_NOT_STARTED` (owner, 2026-12-12).** The exact original package `Labbily-P11-Revision-3.zip` — P11 Revision 3: Reference-driven Reports & Operational Intelligence — is the canonical integrated P11 plan, superseding revisions 1–2 and conflicting P11 numbering. Archive SHA-256: `ecb544e6d9899eee6af8480d258d57c944f0ca4a5be107de2cb5da56d4d092b3`. Validated archive manifest and package structure: 53 requirements (including R36–R53), 13 ordered workpacks (P11.0–P11.12), six reports (lifecycle, users, messages, conversations, responses, campaigns), four role-aware Overview dashboards, eight QA gate groups including Q08 owner parity acceptance. Retain previous-overview requirements, shared metrics, existing approved Tajawal/Inter workspace and LTEES checkpoints. Exact reference evidence remains to be verified at implementation; no product tests or implementation performed. Archive contents have not been imported into Git by this approval record; stage the original package without overwriting newer work before execution. P12 is architecture/engineering, not this plan. Separate execution authorization, branch-policy reconciliation and release gates remain mandatory; no production/merge/deployment/cost authorization.
- UX reset rollout: owner reviews the rollout Preview and accepts or rejects it (`P10-R/UX-RESET/ROLLOUT-REPORT.md`).
  Production migrations are now 022–038.
- P10-R is complete on the branch, pending the owner's signed-in acceptance (`P10-R/REPORT.md`). Production migrations are now 022–037 (D3).
- P10 is complete on the branch (report `P10/COMPLETION-REPORT.md`). Owner: run the signed-in staging journeys (§21 of the report), then decide merge of PR #51, production migrations 022–034 (D3) and production deployment. Production database endpoint is disabled (see `OPERATIONS-OBSERVATIONS.md`, 2026-12-09). P11 not started.
  - Remaining functional backlog: `P10/GAP-MATRIX.md`.
- Nothing has been merged, deployed to production or migrated in production.
- Optional follow-ups (not blocking):
  - fold the P8 CSS layers into the base sheets (P10 CSS is 337 KB per screen, +11 % over `ee41464`);
  - make the 200-favourite cap atomic (check-then-insert today; one member can exceed it by a few rows under concurrency);
  - lab harness for interaction latency, memory and DOM size (not measured in P10.12);
  - test voice notes on real WhatsApp devices;
  - add the rail logo height in `brand.js` if the owner allows that file to change;
  - delete the temporary branch `claude/diag-gallery-webkit` (agent deletion was refused).
- R12.2 (owner directives "R12.2 ATTACHMENT EXPERIENCE", "R12.2 MEDIA INFRASTRUCTURE", "R12.2 FINAL MEDIA
  INFRASTRUCTURE"): composer tray with direct presigned uploads to private R2 quarantine, streamed malware scan before
  release, channel/type limits (`media_policy.py`), Base64 endpoint removed; media settings live in each environment's
  encrypted runtime configuration, verified from the Provider Console (storage, CORS, scanner health, clean + EICAR);
  reusable ClamAV image `deploy/scanner/` verified locally. No migration (staging v37). Live media blocked until the
  owner configures staging storage, CORS and lifecycle and approves scanner hosting; production contract documented in
  `P10-R/UX-RESET/R12.2-MEDIA-INFRASTRUCTURE.md`. CI green at `33a5543` (48894854578); Preview
  `dpl_8xHdJ5zNBqzPvJQHVURzBUVbo5un` verified. Evidence: ROLLOUT-REPORT §R12.2.
- R12.2 owner decision 2026-12-12 ("REMOVE MANDATORY CLAMAV DEPENDENCY"): no malware scanner. ClamAV gateway, scanner
  image, `LABBILY_MEDIA_SCANNER_*` settings and console blockers removed (supersedes the scanner items above). Server
  validation strengthened: signature, executable and active-content refusal (PDF actions, Office macros), recomputed
  SHA-256, safe download headers. States `checking`/`attached`; never labelled clean or virus-free
  (`malware-scan: not-performed`). CI green at `df96b19` (48904674619); Preview `dpl_99kXSv66arE4DXcuR6j5ZJoNW34e`
  verified; staging v37. Still blocked by owner configuration: staging storage, CORS and lifecycle. Evidence:
  ROLLOUT-REPORT §"R12.2 — owner decision: no ClamAV".
- R12.3 (owner directive "R12.3 GLOBAL OVERLAY & POPOVER CORRECTION", 2026-12-12), an isolated defect correction; the
  final approval of `df96b19` stands. Workspace menus now float through one shared top-layer layer (flip, rail-aware
  clamp, RTL/LTR, scroll and resize, nested menus); quick filters compact at 272 px. Regression spec
  `r123-overlays.spec.cjs`. CI green at `9785d0f` (48920067536); Preview `dpl_DGNvad6UBxtFPdT92NvxfesJ75j4` verified;
  staging v37. Evidence: ROLLOUT-REPORT §R12.3. **Owner accepted R12.3 at `9785d0f` (2026-12-12): `R12_3_OWNER_ACCEPTED_AND_CLOSED`.**
  The P10-R / UX reset closure (`OWNER_APPROVED_AND_CLOSED`, `df96b19`) stands unchanged; its open production-readiness
  items remain open and not verified.
- Earlier update: 2026-12-12 (R12.3 accepted and closed at `9785d0f`; P10-R / UX reset OWNER_APPROVED_AND_CLOSED at `df96b19` preserved; P11 Revision 3 package verified, P11.0 passed; P12 Architecture and Engineering Improvements follows P11 closure)
