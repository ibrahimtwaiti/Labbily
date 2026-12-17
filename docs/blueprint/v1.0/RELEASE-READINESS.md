# Production Readiness — Blueprint V1.0 workspace (P1–P9-R)

Status on 2026-12-05: **P9-R (owner feedback refinement) delivered; ready for owner acceptance on the protected preview. Not approved for production.** Merge, deployment and the production migrations are owner decisions. None of them has been done.

## Candidate
| Item | Value |
|---|---|
| Branch | `docs/blueprint-v1.0` (PR #51). No merge into `main`, no force push |
| Base | `4a2bf5f` (`main`, PR #49) |
| Code candidate | `6f3bf61`: the P7 candidate `3c8d813` plus the P8 workspace redesign (P8a–P8l) and its phase-end review fixes. Later commits change docs only |
| Scope | Authenticated workspace only. The marketing files and public routes are unchanged: `git diff 4a2bf5f..6f3bf61` is empty for every excluded path (rechecked after P8) |
| New services or costs | None. No new environment variables and no paid integrations. Website chat runs on the existing app, database and worker |

## Gate run on the candidate (P7 gates rerun after P8 on `6f3bf61`; local, synthetic data, disposable databases)
| Suite | Command | Result |
|---|---|---|
| Python | `python -W ignore -m unittest discover -s tests` | 353 tests OK (26 skipped: PostgreSQL-only tests in the SQLite run) |
| Compile | `python -m compileall -q labbily scripts` | OK |
| PostgreSQL 16 | `LABBILY_TEST_DATABASE_URL=… python -m unittest discover -s tests -p test_postgres.py` on a new disposable local database after `labbily.cli init` | 26 tests OK; schema version 30 (no new migration in P8) |
| Node | `node --test tests/test_*.cjs` | 13 tests pass |
| JS syntax | `npm run check` | exit 0 |
| i18n | `node scripts/i18n/check.cjs` | UI dictionary coverage passed |
| Playwright (Chromium desktop + Pixel 7) | full `tests/browser` | 216 passed, 7 skipped, 1 failed: the mobile `motion.spec` marketing hero test, which also fails at the pre-review commit and on base `main` in this container (marketing is out of scope) |
| Accessibility | `npm run qa:a11y` (axe-core, 14 screens × ar/en × light/dark × desktop/tablet/mobile) | 168/168; pre-P8 baseline was 150/168 |
| Visual | `npm run qa:visual:baseline -- 6f3bf61`, then `npm run qa:visual` | 168/168 identical. The P8 redesign is the intended change, so the new baseline is the P8 candidate; before/after evidence per screen is in `p8/EVALUATION.md` |
| Lighthouse | `npm run qa:lighthouse` on `423c91d` and on P8, same machine and runs | 8 screens at the pre-P8 level (performance 97–98, CLS 0, TBT 0, best practices 100); table in STATE.md (P8l) |

Limits of this evidence:
- Only Chromium was run. Other browsers rely on CI. Voice-note playback on real WhatsApp devices was not tested (browsers may record MP4/Opus, which WhatsApp may not play).
- No real provider was called.
- No production or staging database was used.
- A green run is not Meta approval and not commercial launch readiness.

## Acceptance matrix (spec 09)
Statuses use the spec 09 terms. "Verified" means verified locally with synthetic data; it does not mean verified live.

| ID | Status | Evidence (details in STATE.md per workpack) |
|---|---|---|
| T01 / T02 / T17 | Implemented & Verified | Graph runtime runs linear and branching graphs with zero agent calls and zero provider HTTP calls (P4a/P4b) |
| T03 | Implemented & Verified | Parallel branch with join releasing once (P4b) |
| T04 | Implemented & Verified | Existing deployed-agent path: one grounded reply per inbound (P5) |
| T05 / T06 | Implemented & Verified | `run_ai_agent` node pinned to a published version; agent→workflow tool with allow-list and approval (P5) |
| T07 / T13 / T16 | Implemented & Verified | Sub-workflow correlation, depth and step budget, static recursion refusal, single reply owner (P4a) |
| T08 | Implemented & Verified | Take-over bumps the version; a queued agent reply is not dispatched (P5) |
| T09 / T10 / T11 / T12 | Implemented & Verified | Wait/resume once, bounded retry, lease and fence takeover, duplicate events give one run (P4a) |
| T14 | Implemented & Verified | Two-tenant negative tests for new conversations, website chat widgets and visitors, knowledge, workflows, API keys and webhooks. Other new endpoints rely on the shared tenant-scoped `get` plus the P7 query review below. No dedicated cross-tenant test was added for reports |
| T15 | Implemented & Verified | Plan limits enforced on the server under tenant lock; a website chat widget counts as a channel |
| T18 | Implemented & Verified, with known exception | Full suites pass apart from the pre-existing marketing `motion.spec` mobile failures. Two P2 regressions found in P6a were fixed: blank inbox after saving, and the browser fixture import order |
| T19 | Implemented & Verified | Invitations, expiry, roles, org switch purge (P1) |
| T20 / T21 | Implemented & Verified | Inbox filters, pagination, drafts, bulk actions; CRM stages, export escaping, notes, tasks (P2) |
| T22 | Implemented & Verified | Channel policy boundaries (P3); new conversations honour the window and templates (P6b IN-12) |
| T23 | Blocked (external) | Needs Meta app review, an approved sandbox and owner credentials |
| T24 | Implemented & Verified | Audience snapshot, consent recheck per send, scheduling, dedup key, stop-on-reply, concurrent workers on PostgreSQL (P6a) |
| T25 | Implemented & Verified | API key scopes and rate limits, signed webhooks with replay id, bounded retries, SSRF guard (P3) |
| T26 | Implemented & Verified on Chromium | AR/EN, RTL/LTR, keyboard, mobile, and loading/empty/error states on new views. Website chat widget covered in ar/en on desktop and mobile |
| T27 | Partially Implemented | Atomic usage reservation and idempotent sandbox invoice drafts. Usage and cost categories are kept separate. No payment gateway: BL-04 needs commercial approval and a provider, and the UI states "no payment collection" |
| T28 | Implemented & Verified | Prompt injection, write-only secrets, SSRF guards, export formula escaping (P3/P5). P7 fix: website chat limits no longer trust `X-Forwarded-For` |
| T29 | Implemented but Not Verified on staging | Fresh SQLite and PostgreSQL migrations plus idempotent restart pass. A staging snapshot backfill and restore test needs an authorized staging database |
| T30 | Not Verified | No matched before/after measurement was run. Idle review is below. No SLA claim is made |
| T31 | Implemented & Verified | Support tickets, notifications with mute and quiet hours (P1). Channel reauthorization alert added (P6b) |
| T32 | Implemented & Verified | Unchanged reindex skipped, failed refresh keeps the old version, tenant-scoped delete (P5) |
| T33 | Implemented & Verified | Graph builder keyboard, copy/paste, undo, typed links, import validation, version rollback (P4b) |
| T34 | Implemented & Verified | No marketing file changed; `marketing.spec` passes |

## Database migrations deferred to the release (owner decision D3)
Production has migrations up to 021. The release applies 022–033 in order through the existing startup migrator (`labbily/db.py`). The migrator skips versions already recorded in `schema_migrations`.

| File | Version | Nature | Rollback note |
|---|---|---|---|
| 022_workspace_invitations | 21 | new table | additive |
| 023_workspace_foundation | 22 | 3 tables, 10 added columns with defaults | additive; old code ignores the new columns |
| 024_multi_org_membership | 23 | 1 table, backfill `users.identity_id=id` | additive backfill; old code does not read it |
| 025_support_tickets | 24 | 3 tables | additive |
| 026_access_and_audit | 25 | 3 added columns, backfill `grants_restricted` from existing grants | additive. The backfill keeps today's grant behaviour explicit |
| 027_inbox_crm | 26 | 2 tables, 5 columns | additive |
| 028_events_api_keys | 27 | 4 tables | additive |
| 029_graph_runtime | 28 | 4 tables | additive |
| 030_campaign_delivery | 29 | 2 tables, 7 columns on `workspace_campaigns` | additive |
| 031_webchat | 30 | 2 tables. The `service_accounts` channel CHECK widens to include `webchat`: dropped and re-added on PostgreSQL, table rebuilt in the same transaction on SQLite, with a foreign-key check | widening only. Reverting the constraint requires that no `webchat` accounts exist |
| 032_advanced_tasks (P9-R5) | 31 | 4 tables: `task_series`, `task_details`, `task_reminders`, `task_mentions`; existing tables unchanged | additive; new tables only. The durable tick gains `process_tasks`, which returns at once when nothing is due |
| 033_whatsapp_widget (P9-R7) | 32 | `wa_widgets`, `wa_widget_stats` (daily counters), `wa_widget_leads` | additive; new tables only. Erasure order in `privacy.py` deletes them before contacts |

Rollout steps (owner-run):
1. Take a Neon branch or snapshot of production. Record row counts for `users`, `tenants`, `service_accounts`, `service_tickets`, `service_messages` and `contacts`.
2. Apply the migrations on that branch with the candidate build (staging), then:
   - compare the row counts;
   - check that `SELECT max(version) FROM schema_migrations` returns 32;
   - check the `service_accounts_channel_check` definition;
   - run the smoke journeys.
3. Restore test: restore the snapshot into a scratch branch and confirm it opens with the previous build.
4. Code rollback: the previous build runs against the migrated schema, because every change is additive. Data written by new features stays in the new tables until a forward fix. Do not drop tables during an incident.

Staging evidence (P9, 2026-12-04): 001–021 and then 022–031 applied on an isolated staging database (`labbily_p9_preview`, synthetic data, not a production copy). Version 30, schema fingerprint identical to a local `migrate()`, identity backfill complete. This is not the production-snapshot test in step 2, which still needs the owner, because copying production data needs the owner's approval.

## Security review (P7)
Scope: every new or changed API since the base, focusing on public and background paths.

- **Tenant scoping.** A scan of every added SELECT/UPDATE/DELETE found each one either keyed by tenant or behind a tenant-scoped `get`/`_run` lookup of its parent object, which answers 404 across tenants.
- **Website chat public surface.** Unknown keys and non-allowlisted origins return 404. CORS is sent only for the allowlisted origin, and no cookies are read. Visitor tokens are stored as SHA-256 hashes. A visitor can read only their own customer messages and team replies, never internal notes. Rate limits apply to sessions, messages and polling.
  - Fixed in `3c8d813`: the per-client session limit read `X-Forwarded-For`, which a caller can forge. It now uses the server-resolved client address, like every other per-address limit. A test covers this.
- **Rendering.** New views escape user data. `heading()` titles on new pages are escaped. The widget writes only through `textContent`.
- **Notifications.** Channel alerts name the account label only, with no tokens, payloads or customer text.
- **Residual.** A customer site whose CSP forbids `<style>` in shadow roots, or blocks the Labbily host, cannot show the widget. This needs documenting for customers; it is not a vulnerability.

## Security review (P8 phase end)
Scope: `git diff 423c91d..6f3bf61`. Done by hand plus three review agents; the `/security-review` command needs an `origin/HEAD` this clone does not have.
- **Voice notes.** An audio send uses the same tenant, ticket and clean-scan attachment query as images and documents. New negative tests plant a file from another tenant, from another ticket and an unscanned one; all three are refused with `clean_attachment_required`. An audio file cannot be sent as an image or document, and an image cannot be sent as audio. WebM is refused for WhatsApp.
- **Upload signatures (fixed in `6f3bf61`).** `audio/mpeg` accepted any `FF Ex` start, which included a UTF-16 text file. It now needs a valid MPEG frame header. `audio/mp4` accepted any ISO-BMFF file, including HEIC images; it now needs an audio or MP4 major brand. Residual: a file that starts with a valid `ID3` or `OggS` header and contains anything after it still passes the signature check. It goes through the scanner, is stored in the private bucket and is served as audio from the storage host (the same model as images).
- **Rendering and CSP.** New views escape user data. P8 had added per-item `style` attributes, which the CSP blocks (no security impact, but the colours never showed); they are replaced by data attributes applied through the CSSOM. A browser test fails on any CSP console error in the inbox and CRM.
- **Privacy (fixed in `6f3bf61`).** A recording started in one conversation kept the microphone live after the user opened another conversation, and could later be sent to the first customer. It is now discarded, and the tracks stop as soon as its composer leaves the page. A browser test covers this.
- **Permissions.** No server permission was relaxed. "Mark shown as read" now marks one conversation at a time for roles that may not run multi-conversation actions, instead of failing.

## Performance and idle review
- **No new global polling.** The website chat widget polls every 5 s only while its panel is open and the page is visible. The inbox keeps its existing stream.
- **Worker.** The new `campaigns` task is one indexed query on `campaign_recipients(state,due_at)` per tick, and returns at once when nothing is due. The website chat path adds no worker task; inbound uses the existing `inbound` task.
- **Reports.** The new figures use cohort ids in batches of 500 and indexed joins. Campaign and automation figures are admin-only.
- **Not measured.** p95 API, INP and realtime latency were not measured, and no before/after comparison exists (T30). Any claim needs matched journeys on the same fixture, plus Vercel, Neon and field data where available.

## P9-R refinement (owner feedback, 2026-12-05)
Scope: [specs/11-product-refinement.md](specs/11-product-refinement.md). Item-by-item evidence: [p9/OWNER-FEEDBACK-MATRIX.md](p9/OWNER-FEEDBACK-MATRIX.md). Code candidate: `b0feae6` on `docs/blueprint-v1.0`; base for comparison is the P9 preview candidate `26c5986`.

| Gate | Result |
|---|---|
| Python (SQLite) | 342 passed, 26 skipped (PostgreSQL-only); `test_restore_portability` needs `pglast`, run in CI. CI `acceptance` green on `b0feae6` |
| PostgreSQL 16 | 28/28 locally (new `PostgreSQLRefinement`: task-series idempotency, widget counters and CRM dedupe); CI `postgres` green |
| Migrations | 032 and 033 upgrade v30 → v32 on SQLite and PostgreSQL with a clean foreign-key check; a migration comment containing `;` broke the PostgreSQL splitter and is now covered by a test |
| Staging | `labbily_p9_preview` (isolated staging project, synthetic data): 032 + 033 in one transaction, DML grants to the runtime role on the 7 new tables, version 32. Not a production copy |
| Node / i18n | 13/13; dictionary coverage passed |
| Browser (CI, three engines) | all green on `133ba65` (run 47497510625): chromium-desktop 132 passed / 1 skipped, firefox-tablet 126 / 7, webkit-mobile 121 / 12; scope, acceptance and postgres green. On the previous run `agents.spec:34` and `:78` failed once on WebKit and passed here unchanged (`:78` was already intermittent in P9) |
| Accessibility | `npm run qa:a11y` 168/168 (axe, WCAG 2.2 AA tags) on the final code; the widget builder and its shadow-DOM preview have their own axe check |
| Visual | baseline `26c5986`, candidate compared: 84/168 identical, 84 changed. Every change was inspected and is intended: the R3 light rail and logo (every desktop and tablet screen), the R2 conversation card, R4 V3 selects and date pickers, R5 day view and type filter. One finding fixed in `b0feae6` (phone toolbar squeezed the assignee filter to an ellipsis). The new baseline is the candidate |
| Lighthouse (same machine, 3 runs, 13 screens) | performance 97–98 (P9: 98), CLS 0, TBT 0, LCP within 0–75 ms of P9. Cost: +45–66 KB JS per screen (Shared Components V3 load before every route) and +31 KB CSS. `channels` scores 82 with CLS 0.297 on both revisions (pre-existing) |
| Marketing exclusions | `git diff 4a2bf5f..b0feae6` empty for every excluded path |

CI note: from R3 until `0a1e014` the chromium job stopped at the node token test (the contrast test still checked the old dark-rail pair), so its browser suite did not run in CI; Firefox and WebKit showed two test-design faults introduced by R4 (calendar preload consumed the one aborted request) and R2 (same-size check on master-detail tablets). All three were fixed without lowering any threshold (`0a1e014`; the route retry test now fails the shared components chunk, which every engine fetches by script element, since WebKit still showed no error state when only the preloaded calendar failed). Lesson recorded: run `node --test tests/test_*.cjs` with every UI workpack.

### Security review (P9-R)
Scope: `git diff 26c5986..b0feae6`. Manual checklist (`labbily-saas-security`) plus `/code-review`; `/security-review` needs an `origin/HEAD` this clone lacks, as in P8.
- **WhatsApp widget public endpoints** (`/api/public/wa-widget/{key}/config|events|leads`): unknown or paused keys and non-allowlisted origins return 404; CORS only for the allowlisted origin; no cookies read; JSON required by the middleware. Rate limits per address and per widget on config, events and leads. Numbers never reach the browser: the server builds the `wa.me` link. Consent is mandatory; leads dedupe into the CRM with `ON CONFLICT (tenant_id, phone) DO NOTHING`, never overwriting an existing contact or its marketing consent. The page link is same-site only, without fragment or credential-like query keys; stored paths mask token-like segments. Fixed in review (`bd05fce`): a malformed port raised 500, a long page URL was refused instead of cut.
- **Authenticated widget API**: settings permission, tenant-scoped lookups (404 across tenants), audit entries, optimistic revision (409), `account_id` must be a WhatsApp account of the same tenant. Negative tests cover two tenants and a sales role.
- **Tasks (R5)**: rich text goes through the sanitizer (XSS payloads stripped); mentions resolve to members of the same tenant only; reminders and series are tenant-scoped; attachments stay disabled (owner gate below).
- **UI consolidation (R8)**: `confirm()`/`prompt()` replaced by shared dialogs; no new `innerHTML` with unescaped user data; CSP unchanged (`style-src 'self'`, no style attributes).
- **Residual**: the widget depends on the customer's site allowing the Labbily script host; documented for customers, not a vulnerability.
- **Route loader (merged with PR #55 as `e90630c`)**: in WebKit, a script that reused a failed `<link rel=preload>` fired neither `load` nor `error`, so a failed second route chunk left the route waiting with no retry. `tests/browser/route-assets.spec.cjs` now fails the preloaded calendar chunk on /app/tasks; before the fix WebKit CI failed it (no `#main #retry`) while Chromium and Firefox passed. `loadScripts` now inserts a route's scripts together with `async=false` (parallel download, ordered execution, one `load` or `error` per script) and no longer preloads; `hintChunk` remains for keyboard-intent prefetch. Two guards: a batch uses the shared `async=false` queue only when no script is in flight (otherwise one script at a time, so an abandoned slow route cannot block the next), and modules that ran after a failed module of their batch are marked stale so a retry reloads the document instead of running legacy modules twice or out of order. Lighthouse before/after on the same container: performance scores and request counts unchanged, LCP within noise. CI after the fix (`bacf3f0`, `da0a4bb`): both route-assets tests pass in all three engines; Chromium and Firefox suites green on `da0a4bb`. WebKit still shows one to three unrelated failures per run, different each time (`bacf3f0`: agents limits, focused-workspace ar, workspace-operations; `da0a4bb`: workflow-graph ar), matching the flakiness on the base branch before this change (e.g. `66371dc`, `b0feae6`, `503becc`).
- **WebKit test stabilization (PR #55, `14e27ab`, all eight CI checks green; merged as `e90630c`)**: `test_window_boundary_and_templates` pinned the policy clock (a second boundary between two clock reads turned 86399 s into 86400 s); browser tests scroll instantly by default through `tests/browser/fixture.cjs` (`smoothScroll` option), because with `html{scroll-behavior:smooth}` WebKit kept reveal animations running through Playwright scrolling and the page moved between press and release (captured in instrumented CI runs).
- **Known observation (unexplained, not classified as flaky)**: `focused-workspace.spec.cjs:97` (Arabic workflow flow notation) timed out once in 30 local WebKit runs after the fixture change; the error was not captured and it passed in CI. No further diagnostic cycles by owner decision; investigate if it recurs.
- **Known observation (unexplained, P13 final candidate)**: `p13-baseline.spec.cjs:5` (Arabic, reduced motion) failed once on chromium-desktop in CI run 50167377731 at `51bcb8b`: the emoji panel was closed after three Enter presses on its summary; 404 other cases passed. Locally 12/12 passed, and 4/4 under 6× CPU throttling with a focus and toggle event log. Refuted: a late focus move to the message list after keyboard opening, and replacement of the composer (same node throughout). Stopped after two refuted hypotheses; investigate if it recurs.
- **Resolved (P10.12): the P10.8 template-preview observation.** It recurred in WebKit (gate `20261209T141417` on `f94c341`, same line). An event-log probe reproduced it under load (2/10): after a click repaints the template list, the engine fires `pointerover` on the new node under the resting pointer, and the handler took that as pointing at the chosen template. The P10.8 probe had ruled out layout shift, not node replacement. Fix: pointing previews only when the pointer moved (`onPointedAt` in `template-engine.js`, both surfaces). Regression test fails 3/3 engines on the old code; QUALITY-AUDIT row 15.
- **Migration 034** (`034_template_library.sql`, version 33): additive (template drafts, favourites and their indexes), applied in the local PostgreSQL job; deferred to release with 022–033 under D3.
- **Connection reuse (P10.10, ADR-005)**: on by default once released; each warm instance holds at most one PostgreSQL connection per worker thread through the Neon pooler. Watch `Server-Timing` (`db;desc="N transactions, M new connections"`) and the pooler's client count on preview first; `LABBILY_DB_REUSE=0` restores connect-per-transaction without a redeploy of code. No schema change.
- **People picker WebKit test (fixed)**: CI WebKit failed `people-picker.spec.cjs:17` (ar) on `2c0d1d4` and `fd219e6`: its outside tap targeted the note field, which the phone bottom sheet covers once at rest. It reproduced locally on the older `0a75d88` too (not a P10.8 regression; CI had passed only when the tap landed during the slide-in). The test now taps the messages region; WebKit 10/10.
- **WebKit "access control checks" page error (PR #51 run 47521524805, `service.spec.cjs:3` ar; fixed by PR #56, merged as `a173c19`)**: not a product or CORS defect. The test left `/app/channels` with `page.goto` while the route was still rendering; the document navigation cancelled the same-origin Instagram discovery read, WebKit logged the cancellation as "Fetch API cannot load … due to access control checks.", and Playwright's WebKit driver reports console errors as `pageerror` (the split at `http:` gives the logged `/127.0.0.1…` text). The app handles cancelled route reads (`routeReads`, `routeVersion`). `tests/browser/fixture.cjs` now lets a rendering route clear `aria-busy` before `page.goto` (bounded at 5 s); `tests/browser/route-lifecycle.spec.cjs` covers both document and in-app navigation (no cancelled read, no unhandled rejection, no stale section).
- **Quality coverage A–D (owner-approved 2026-12-05; PR #58 merged as `b54651e`, CI 9/9 on `19eba8f`)**: real smooth scrolling, entrance-animation lifecycle (drawer, phone sheet, WhatsApp panel; motion and reduced motion; focus in and back), rapid navigation across Inbox, Agents and Workflows (aborted reads, late answers dropped, no unhandled rejections), and the full `qa:a11y` matrix as the conditional `accessibility` CI gate inside the required `browser` check. Spec B found one product defect, fixed in `wa-widget.js`: Escape in the widget panel also closed the page dialog around it. Details: `QUALITY-AUDIT.md`. Failed production workflows on `main` are recorded separately in `OPERATIONS-OBSERVATIONS.md` (owner action).

### Open owner gates added by P9-R
- R5.6 task attachments: need private storage (no malware scanner, owner decision 2026-12-12); the drawer says so plainly. Enabling external storage needs owner approval.
- Before merge: remove or review the branch-scoped preview variables and the `labbily_p9_preview` pair in `db.pg_url()` (unchanged from P9).

## External blockers and owner decisions (open)
1. Merge of PR #51 and production deployment: owner approval.
2. Production migrations 022–033 (D3): owner-run, after the staging snapshot test above.
3. Meta: app review, Embedded Signup live, Instagram/Messenger live, coexistence, ads and comments (T23, CH-02/03/04/07/09/13, IN-15, CRM-09).
4. Payment gateway and referral payouts (BL-04, BL-06): commercial approval and provider choice.
5. Google login: deferred by owner decision.
6. AI model and pricing changes: current verification and owner approval (AGENTS.md).

## Known limitations
- Website chat: text only (no attachments), no typing indicator, polling instead of push for visitors. Visitor messages reach the inbox on the next worker `inbound` tick.
- Campaigns: WhatsApp templates only. No cost estimate, because Meta pricing belongs to Meta.
- Notifications: in-app only (no e-mail or push delivery).
- Browser coverage: all three engines run in CI (one job per project since P9) and can run locally in the cloud container once Firefox and WebKit are installed (`cdn.playwright.dev` allowed).
- P9 preview: no media storage, worker, AI key or Meta tokens, so voice/uploads, outbound delivery, agent runs and live channels cannot be tried there (STATE.md, P9).
