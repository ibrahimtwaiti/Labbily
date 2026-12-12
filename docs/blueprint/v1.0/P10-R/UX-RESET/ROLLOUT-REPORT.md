# UX reset rollout — report (2026-12-10)

**State: `OWNER_APPROVED_AND_CLOSED`** (2026-12-12, candidate `df96b19`; see `OWNER-FINAL-APPROVAL.md`). Earlier state: `ROLLOUT_AWAITING_OWNER_APPROVAL`. Contract: `OWNER-ROLLOUT-APPROVAL.md`, plan `ROLLOUT.md`,
LTEES plan `rollout/workpacks.json` (phase pointer `P10-R/UX-RESET/rollout`). No production change, no main merge, no P11/P12.

## Deployed
- Protected Preview `dpl_6Z8B5tvHF5mTayQPdyJMdXKQHZqp`, READY, target preview, branch alias only, Vercel SSO on. The URL is in
  the owner's chat, not in Git.
- Code SHA `84e220b`: CI run 48650271919 green (scope, acceptance, postgres, accessibility, chromium-desktop, firefox-tablet,
  webkit-mobile). Authorization record `P10/staging-authorization.json` at `12cb6ab`.
- Checked on the Preview: `/api/health/ready` 200 with a database round trip; `/api/v2/workspace/organization` 401 signed out;
  served `app`, `workspace-settings`, `workspace-controls` and `studio` hashes equal the build at `84e220b`; no runtime errors on
  this deployment (the only project error group is the known webhook error of the older `dpl_5Bfg…` against the disabled
  production database endpoint).
- Staging DB `labbily_p9_preview`: migration 037 (`tenants.phone_country`, additive, default `''`) applied once; v35 → v36.
  Production migrations now 022–037.

## What changed
- **U1 workspace and settings.** Every workspace page uses the approved shell (56px icon rail, tools in the rail, no top bar
  at ≥761px, D4 tokens, Tajawal 400/500/700 for Arabic and Inter for Latin). Every settings destination opens in the rail plus
  the 232px vertical collapsible settings tree (right side in RTL); the horizontal settings tabs and breadcrumb are gone.
  Routes outside `/app/settings` that belong to settings (privacy, audit, billing, channels, Meta catalogue) render inside the
  same frame; the frame adopts the page title so each page has one `h1`. Below 1024px the tree is an overlay menu (focus in,
  Escape closes, focus returns).
- **Geometry (R02).** Form pages: 720px centred in the content width. Settings lists: up to 1040px centred. Catalogs,
  builders, tables, the library, members and audit: content width. One column on narrow screens. Cards 24px padding, 12px
  radius; inputs 40px, 8px radius; 16px section gaps.
- **R03 phone country.** The dial-code country is stored apart from the organization country (`phone_country`), validated
  (ISO code known, dial code matches the number's prefix, cleared with the number); E.164 stays canonical. A legacy record whose
  prefix is shared (+1, +7, …) shows a neutral code and asks for a country; its number is kept on save. The closed field shows
  the flag and an LTR prefix.
- **U2 Lead Forms.** Unchanged backend (migration 035); an open form (five-step wizard with stepper) is a 720px form page; the
  list keeps the list width.
- **U3 Channels.** Existing grouped catalog (Messaging channels, Site tools, Integrations; horizontal card header; one bottom
  action) now inside the settings frame, full width.
- **U4 WhatsApp button builder.** Dedicated page, settings column plus a sticky preview of 320–380px.
- **U5 Workflow and agent cards.** Existing P10-R cards in the approved shell; no functional change.
- **U6 consolidation.** Dialogs and toasts (outside `#app`) take the approved tokens and fonts. Obsolete settings tabs, crumbs
  and heading CSS removed. **R01:** the conversation canvas `#EFEAE2` and its pattern sit on the thread, so the composer gutters
  and the area below it are canvas, not white; dark theme keeps the dark canvas (no beige).
- Frozen and unchanged: Organization/General, in-card template preview, sector rail and counts, Meta category and language
  filters, 57 starters, semantic variable labels with pulse, flags and dropdowns, light/dark design. Marketing files untouched.

## Route coverage matrix (`tests/browser/settings-parity.spec.cjs`, admin role)
| Destination | Layout | Tested |
|---|---|---|
| Settings home | list | 1440 |
| Organization / General | form | 1440 |
| Members | wide | 1440 |
| Teams, Access | list | 1440 |
| Working hours | form | 390/768/1440/1920 ar+en |
| Privacy and deletion | list | 1440 |
| Audit log | wide | 1440; provider `/provider/audit` keeps its console without the settings tree |
| Stages, Fields | list | 1440 |
| Tags | list | 390/768/1440/1920 ar+en |
| Lead forms | list; wizard form | 1440; wizard 704–760 centred |
| Quick replies | list | 1440 |
| Notifications | form | 390/768/1440/1920 ar+en |
| Templates, Template library | wide | 1440 (+ library suite 390–1920) |
| WhatsApp button | wide | 1440; builder preview 320–380 sticky |
| Billing, Costs, AI costs | list | 1440 |
| Channels, Meta catalogue | wide | 1440 (+ channel-cards 390/820/1440) |
| API keys | list | 390/768/1440/1920 ar+en |
| Webhooks, Website chat | list | 1440 |
Each row asserts: approved shell, section and layout, no tabs, no visible error, no overflow, rail ≤64px, tree 224–248px,
current item marked, width rule, centring within 16px. Light/dark: inbox-canvas and pilot specs; dialog/toast fonts: parity.
Unsaved edits: leaving Working hours with changes asks first. Roles: sales/reader 403 and tenant isolation in Python.

## Checks run
- LTEES `u1-u5-rollout` at `38c0400`: Python 473 OK (37 skipped), Node, Chromium 260 passed (1 skipped).
- CI run 48642396785 at `38c0400`: scope, acceptance, postgres, accessibility, chromium-desktop, firefox-tablet green (WebKit:
  see final candidate). Firefox-tablet also run locally: 31 passed on the changed specs.
- WebKit (iPhone 13) locally on the 13 changed specs: found the phone menu items at 40px (below the 44px touch target) →
  fixed in the rail CSS for phones and touch screens; then workspace-design and navigation 21 passed, the rest 91 passed.
- New regression tests: `inbox-canvas.spec` (R01; old code failed at the composer gutter with white), `settings-parity.spec`,
  `test_organization_profile.PhoneCountry`.
- Older specs moved from the tabs design to the approved shell (owner-mandated): settings-ia, ux-pilot, navigation,
  brand-navigation, lead-forms, service, workspace-design, workspace-type, smooth-scroll, organizations.

## Not run, limitations
- Signed-in journeys on the Preview: PENDING_OWNER_ACCEPTANCE (no signed-in access for the agent): Organization/General save
  with a +1 number, settings tree on a phone, lead form wizard, WhatsApp builder, inbox composer canvas light/dark.
- The toast keeps its brand-coloured background (no generic recolor was allowed).

## Final rollout corrections R04–R06
**R04 — no space under the inbox.** Cause: `--topbar` (48px) still feeds every full-height page
(`calc(100dvh - var(--topbar))`) while the top bar is hidden at 761px and wider, so the inbox stopped 48px above the
viewport bottom (852/900 at 1440, 1132/1180 at 820; no gap at 390, where the bar shows). Fix: where the bar is hidden it
reserves 0px (one rule in the shell layer; no new viewport math, no negative margins). The thread and list reach the bottom,
the composer sits on the canvas and each column scrolls on its own. Regression: `inbox-canvas.spec` "R04" at 1440/820/390
(old code: 48px gap).

**R05 — one template component.** Settings › WhatsApp templates now uses the template library component
(`templateLibrary(..., {mode:'manage'})`): the same cards, beige preview, white bubbles, buttons, black actions and semantic
variable labels. It opens on every source (synced, drafts, starters), adds a values filter, and keeps search, filters,
favourites, drafts, editing, submission, Meta sync and account scoping. Synced templates in any language stay listed. The
old renderer (`templateWorkspace`) and its external preview panel are deleted, with 19 CSS classes that no JS or Python
still used. The approved library and its 57 starters are unchanged.
Tests: `template-library-layout` (shared look on both pages, no external preview, stable size on hover and focus, filters,
axe light/dark), `template-library` (management flow with a held reload), `navigation`, `workspace-controls`,
`workspace-operations`.

**R06 — monochrome system.** The body-level workspace token block is the single source: light #FFFFFF / #171717 /
#262626 / #525252 / #E5E5E5 / #F5F5F5, dark #0A0A0A / #171717 / #262626 / #FFFFFF / #FAFAFA / #D4D4D4 / #404040.
Interactive borders are #737373 (light, 4.7:1) and #8A8A8A (dark, ≥3:1). The focus ring is #171717 or #FAFAFA. The shared
base variables (`--brand`, `--primary-*`, `--brand-navy`) are remapped there for the workspace only, so older rules and the
toast follow without editing marketing files. The pilot block no longer repeats colour tokens. Removed: the teal/blue
action, rail and accent values, an unused `--signal`, dead `.setup-hero` CSS, and blue decoration in agents and tasks.
Kept in colour: stage and lifecycle colours, organisation stage colours, tag colours (blue and navy now have their own hues;
navy previously rendered white), success/warning/error, online and connection states, channel brand colours (webchat now
#2F5BFF instead of the action colour), flags, the #EFEAE2 canvas, template previews, the amber and green variable labels
(also used in the sender now), category and sector colours, report series (`--series-1`) and workflow node kinds.
No filter is applied, and stored colours are not touched. Regression: `monochrome.spec` (light and dark: canvas, primary,
toast, selected rail item, focus ring, stage, tag and channel colours, no blue or teal on controls of six modules).
Cross-engine finding: on WebKit (iPhone 13, en) the management page raised "ResizeObserver loop completed with undelivered
notifications" (3/3). The library's `fit()` set the preview heights inside the observer callback, which resized the observed
grid during the same delivery. Fix: `fit()` now runs in the next animation frame. After the fix: 10/10 on WebKit, and the
library, pilot and controls specs 93 passed across Chromium, Firefox and WebKit.
Old-code proof for `monochrome.spec`: 2 failed at `8e1248b` (canvas #F5F7F7 and #0E1416), 2 passed after. Axe
(`qa:a11y` desktop, 28 screens × light/dark): 56 passed.
LTEES `r04-r06` at `108508f`: Chromium 267 passed (1 skipped). The node token test found disabled text at 4.35:1, so
`--on-disabled` is now #6B6B6B (4.9:1). The primary-action check now measures `--on-action` on `--action` (white text on
black in light, near-black on white in dark) instead of assuming white text in both themes. Node: 8 passed.

## R04–R06 candidate and Preview
- Candidate `fe68e3f`: CI run 48668229974 passed every job (scope, acceptance, postgres, accessibility, and the browser jobs
  on Chromium, Firefox and WebKit). Authorization commit `4bbd476`.
- Protected Preview `dpl_GcajmEENfXdYnu3K4HjfyfsGc7J7` at `fe68e3f` (URL given in chat only). Signed out: `/api/health/ready`
  returns 200 with a database transaction; `/api/v2/workspace/organization` returns 401. The served asset hashes match the
  candidate (workspace-controls `c10146ed`, workspace `3382dfbd`, studio `a92045bc`, template-library `d7de9d4d`). No runtime
  errors in the last hour. Staging database unchanged (v36). No production change, no merge.
- Still open: the signed-in journeys on the Preview (inbox height, the templates page with Meta sync, light and dark
  controls) are PENDING_OWNER_ACCEPTANCE.

## Final UI corrections R07–R08
**R07 — Lead Forms stepper.**
- Cause: each step put the number, the title, a screen-reader note and a bell icon in one flex row inside a 1/5-width
  column. The title had no `min-width:0` and could not wrap, so the row grew wider than its column. Measured on the old code
  (three steps needing review): at 820 and 1440px the warning icons of steps 1, 3 and 4 covered the next step's number; at
  390px step 2's number and title left their box.
- Fix: the step is now a grid. Number and text are separate cells; the title wraps; a compact "Needs review" badge
  (warning colours, the notifications icon and text; the sprite has no warning triangle, and CI caught a first, unknown icon name) sits under the title. The five columns are equal. On phones the other steps show only
  their number, with a warning ring when they need review, and keep their texts in the accessible name. Navigation,
  validation, completion states, persistence and activation are unchanged. The other step list (`agent-steps`) already keeps
  icon and text in separate elements, so it has no such defect. No other component uses `lf-stepper`.
- Test: `lead-form-stepper.spec` at 390/820/1440 in Arabic and English, three steps needing review, the shipped titles and
  long Arabic titles. It checks that no number, title or badge box overlaps another, that each stays inside its step, that
  the badge is under the title, that the steps are equal in width, and that step links still work.

**R08 — calendar add control.**
- Cause: in week view the add control covers the whole hour (`inset:0`) and appeared on `.cal-cell:hover`. A task card is
  inside the hour, so hovering a card also showed the "+" and its outline over the card.
- Fix: the control appears on its own hover or keyboard focus. It sits under the cards (cards are now explicitly above it),
  so the pointer reaches it only over empty space, and the "+" sits in the hour's end corner. A card therefore takes the
  hover and the click. Creating, editing, views and keyboard access are unchanged.
- Test: `calendar-hover.spec` moves the pointer card → empty hour → empty strip under the card → card, and checks which
  element is on top and whether the control is visible. A card click opens that task; an empty-slot click creates one at
  that hour; Tab shows the control. On the old code it failed (control visible, opacity 1, while over the card).

Results: Chromium, Firefox and WebKit, `lead-form-stepper` + `calendar-hover` 40 passed (×2 repeats); `calendar-hover` 9/9
(×3 repeats); `lead-forms`, `studio-operations`, `org-timezone`, `settings-parity` passed on three engines.

Deployment: candidate `44d1e16` (CI 48682928362: scope, acceptance, postgres, accessibility and browser chromium/firefox/
webkit all green), authorization commit `2ec5076`, one protected Preview `dpl_BcJNVWg78xofCMqqEsM7gPSUBWcX` (READY; URL
given in chat only). Signed-out checks: `/api/health/ready` 200 with a database round trip, `/api/v2/workspace/organization`
401, `/app/settings` serves `workspace.4d1b35ed63dc77eb322d.css`, `studio.3b80403d973bf0e6a1b6.css` and
`lead-forms.19545169f7ec3e3702b0.js`. No runtime errors from this deployment. Staging database unchanged at v36. The signed-in
stepper and calendar journeys on the Preview are PENDING_OWNER_ACCEPTANCE. Status: ROLLOUT_AWAITING_OWNER_APPROVAL.

## R10 — component system modernization

Owner directive "R10 COMPONENT SYSTEM MODERNIZATION" (2026-12-11). The shared V3 components were evolved in place; no
second component system, no page layout redesign, marketing files untouched.

**R10.1 typography.**
- Cause (CDP matched rules): the Tajawal/Inter tokens were set only on the pilot shell and `#dialog`; drawers and popovers
  are portaled to `body` or their own `<dialog>`, so they fell back to Noto Sans Arabic / Plus Jakarta Sans. Labels and
  triggers were weight 600; a marketing-sheet rule set buttons to 600.
- Fix: the font tokens live on `html[data-surface=workspace]` (Tajawal for Arabic, Inter for Latin, self-hosted); Noto
  and Plus Jakarta @font-face rules and their files were removed (no remaining references). Weights: 400 content, 500
  controls and labels, 700 headings. Monospace and icon fonts unchanged.

**R10.2 controls.** Control tokens 36 px (small) and 40 px (default) with a mouse, 40/44 px on touch; radii 8–10 px;
idle edge #8C8C8C light / #737373 dark (≥3:1); one 2 px focus ring inside the edge (no double ring, no shadow);
`:user-invalid`, disabled, selected and expanded states; panel surfaces instead of grey input backgrounds. Settings-shell
controls that were hard-coded to 40 px now follow the token (44 px on touch). Inbox and contacts search fields aligned.
The inbox composer keeps its own compact sizes on fine pointers (32 px tools, 36 px line; touch sizes unchanged), because
it is a chat toolbar with a 56–76 px guideline, not a form control.

**R10.3 task drawer.** 560 px wide (full width on phones), fixed header and footer, scrolling body; on phones the sheet
itself no longer scrolls as a whole. Sections Details (type and priority in equal columns, full-width title, searchable
contact select, compact rich-text description, attachments note), Scheduling (date and time, duration, a reminders switch
that reveals the reminder field, recurrence), Team (responsible, managers only) and Google Calendar (honest "Not
connected" with its explanation). `task_detail` returns the linked contact's name and phone, tenant-scoped.

**R10.4 date/time picker.** Two-column popover (calendar on the reading-start side, independently scrolling hour and
minute columns, localized AM/PM), round month buttons, localized weekdays (narrow Arabic, short English), black selected
day and time in light mode, today as a dot, restrained disabled days, thin dividers, 14 px radius, soft shadow, footer
with the value, zone, Apply and Cancel. Cancel restores, Apply commits; positioning flips and clamps, phones get a sheet.
Serialization, organization timezone and DST behaviour unchanged.

**R10.5 rich text and dropdowns.** Editor: grouped icon toolbar (bold, italic, underline, lists, link, undo, redo) with
separators, one integrated border with hover and focus ring, placeholder. Dropdowns: 36 px rows (44 px touch), soft
hover, a visible selected check at weight 500, a framed search field, an empty state, 12 px radius, safe positioning;
the earlier blank-option-label fix is kept and asserted.

**R10.6 consumers.** Applied through the shared components and tokens, so every consumer picks them up: settings and
profiles, Lead Forms, inbox, contacts, tasks, calendar, campaigns, automation, AI agents, WhatsApp management and
integrations. Monochrome identity, stage/lifecycle/tag/channel/flag colours, semantic states and the WhatsApp preview
exceptions are unchanged.

Tests:
- `component-system.spec` (new): task drawer in ar/en × light/dark (faces, weights, heights, radii, edge contrast, focus
  ring, width, fixed header/footer, single scroll container, section order, equal columns); picker in ar/en (in view,
  no overlap, scrolling columns, zone, weekdays, colours, radius, start side, Cancel restores, Apply stores the wall time
  in the organization zone); short-screen flip; contact search, reminders switch and reopen. Old code failed the drawer
  (fonts), contact and picker-style tests.
- `component-consistency.spec` (new): 14 routes × ar/en, faces limited to Tajawal and Inter, control heights equal to the
  token, no overflow; shared dropdown rows, check, search, empty state, Escape.
- `test_tasks_advanced`: the task detail names its contact only within the organization (two tenants, 404 across).
- Updated with justification: `tasks-advanced` (new sections, reminders switch), `workspace-type` (36 px small control),
  `settings-parity` (exact token height per pointer type), `brand-navigation` (waits for the rail layout instead of an
  instantaneous visibility read; a CI race).
- Python unit suite 474 OK; LTEES `r10` browser set; CI suite budget raised to 32 min (QUALITY-AUDIT row 20, 0 failures,
  33 not run at 25 min).

Limitations: participants are not offered (no backend); Google Calendar shows "Not connected" (no integration); the
contact search lists the 500 most recent contacts; no R09 work was in the repository to integrate.

Deployment: candidate `2b84181` (CI 48715497235: scope, acceptance, postgres, accessibility and browser chromium/firefox/
webkit all green), authorization commit `ce9762a`, one protected Preview `dpl_3RoWV3bbegWJ1Xbj5yCK68iXx5D5` (READY; URL
given in chat only). Signed-out checks: `/api/health/ready` 200 with a database round trip, `/api/v2/workspace/organization`
401, `/app/settings` serves `workspace.4b06e4c6b615dc0777ac.css`, `studio.4f1d2afa0f8a6672be68.css`,
`workspace-controls.426c79928f4483497b25.css`, `components.259d24e37ae934f20318.js` and `calendar.483ad4cf3169851f8ae4.js`.
No runtime errors. Staging database unchanged at v36. The signed-in drawer, picker and dropdown journeys on the Preview are
PENDING_OWNER_ACCEPTANCE. Status: ROLLOUT_AWAITING_OWNER_APPROVAL.

## R11 — Google Calendar, account settings and member profiles (owner directive "R11 FINAL CORRECTIONS")

Source: `R11-FINAL-OWNER-FEEDBACK.md`. One LTEES workpack (`r11-calendar-account-profile`), migration 038 (schema v37,
additive only: new columns default to today's behaviour).

**R11.1 Google Calendar (real integration).**
- Apps: a Google Calendar card with honest states: waiting for provider setup (no Google client configured),
  not turned on, or on with the number of connected members. Only an organization admin turns it on or off for that
  organization. Turning it on authorizes nobody, and turning it off stops sync jobs without deleting events or tasks.
- OAuth: server-side authorization code flow with PKCE (S256). The state is single-use, expires after 10 minutes and is
  bound to the session, member and organization. Scopes are `calendar.events.owned`, `openid` and `email`. Refresh
  and access tokens are sealed with the platform key. No secret or token reaches the browser, an address, a log or the
  repository. The callback page completes through a CSRF-protected POST and redirects only to `/app/...`. The
  callback origin must be HTTPS (plain loopback only outside production).
- Per member: each member connects only their own calendar from My account, which shows the masked account, last sync,
  preferences (import, export by default, share details), Sync now, Reconnect and Disconnect. An admin sees safe status
  only, never another member's account, events or tokens.
- Sync worker (`jobs.tick`):
  - bounded import (30 days back, 90 ahead) with `syncToken`, a 410 full reset and etags;
  - exponential backoff, access-token refresh, and `invalid_grant` turns into a "reconnect" state;
  - imported events become tasks private to that member, and recurring series are kept read-only;
  - export writes a task to its assignee's own calendar only; the outbox is claimed once across concurrent workers
    (PostgreSQL test).
- Task drawer: a per-task switch, off by default, available to the assignee with a connected calendar. It shows
  pending, synced, error or reconnect states, with retry and a link to the event. Otherwise it explains why: save the
  task first, provider setup missing, app turned off, assigned to someone else, or calendar not connected. A
  duration is required to export. Turning the switch off removes only the event that Labbily created, and completing a
  task keeps its event.

**R11.2 Avatar menu and My account.**
- Avatar menu: a 336 px popover that flips and clamps to the viewport and becomes a bottom sheet on phones. It holds:
  - identity and presence, a profile link, and the "Accept conversations" switch (inbox roles only);
  - the organization row with the switcher, plus a gear to organization settings for admins;
  - Light / Dark / System appearance, language, Log out, and "Visit site" as a secondary link.
  It supports the keyboard, closes on Escape and on an outside click, returns focus to its button, and works in RTL
  and LTR.
- My account (`/app/account`) sits inside the settings shell as a centred 736 px stack with these cards:
  - personal details: email read-only, phone with the v36 country picker;
  - availability: accept conversations, and the state to apply at login;
  - Google Calendar;
  - notifications and quiet hours;
  - security: password change with accessible Show/Hide buttons.
  A provider account without an organization sees only the security card.

**R11.3 Member profile.** Settings › Members › a member's name opens their profile in the same components:
- details;
- channel permissions with a primary channel;
- teams;
- calendar status (safe status only);
- agent availability: conversation limit, and accepting state at login.
Only an admin changes organizational fields. A member cannot raise their own role, channels or limits (negative
tests, including two tenants). Ownership transfer does not exist in Labbily: admins jointly own an organization. It
was not created.

Tests:
- Python: `test_google_calendar` (17: PKCE, state binding/expiry/reuse, callback origin, token sealing, refresh,
  invalid_grant, 410 reset, bounded import, recurrence read-only, export/delete, tenant isolation);
  `test_member_profiles` (self vs admin fields, cross-tenant 404, no escalation); full suite 497 OK.
- PostgreSQL: export claimed once by four concurrent workers; import creates private tasks; routing queries run on v37.
- Browser: `account-profile.spec` (new): avatar menu in ar/en, My account, the Google Calendar journey (Apps → My account
  → Connect reaches Google's consent with S256, offline and the events.owned scope and no secret; task drawer and API
  refuse sync without a connection; "Connected" never shown), member profile, and 1920/390 fit. Axe on `account` and
  `member-profile`.
- Updated with justification: `tasks-advanced` (new-task drawer now explains "Save the task first"), `ux-pilot` (seven
  settings groups: "My account" added), `test_memberships` (explicit column list for the legacy insert).

Google live verification: **GOOGLE_CALENDAR_LIVE_VERIFICATION_BLOCKED**. No Google OAuth client exists for Labbily, and the
Preview has no stable HTTPS callback registered with Google. Background sync on a Preview also needs the owner's
decision to set `LABBILY_PREVIEW_WORKER=1` (the worker endpoint answers 403 on previews by default). The implementation,
the mocked Google suite, the PostgreSQL concurrency test and the browser journey up to Google's consent screen are
complete. Owner actions are in `R11-GOOGLE-CALENDAR-SETUP.md`:
1. create a Google Cloud project with the Calendar API;
2. configure the consent screen as External/Testing with test users and the three scopes;
3. create a Web client whose redirect is `https://<stable staging origin>/api/v2/oauth/google-calendar/callback`;
4. enter `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET` and `LABBILY_OAUTH_ORIGIN` in the provider
   console Integrations center (or as Preview environment variables);
5. optionally allow the Preview worker;
6. run the §6 journey.
Refresh tokens of an app in Testing expire after 7 days.

Limitations: Firefox ran in CI only (not installed locally); recurring Google series are imported read-only; export
needs a task duration; ownership transfer is not offered (it does not exist).

Deployment:
- Candidate `687cfad`. CI 48784634663 is green: scope, acceptance, postgres, accessibility, and browser
  chromium/firefox/webkit. The visual run is green too. The first run, 48780424057 on `ba18457`, failed only
  `workspace-design` (the new My account tile had no symbol); this was fixed in `687cfad`.
- Authorization commit `914ee6d`.
- Staging migration: 038 was applied in one transaction to `labbily_p9_preview` only (v36 → v37: 4 tables, 8 user
  columns, 1 task column).
- One protected Preview, `dpl_57xrgMDi6GhwHaBSw4jD1yhem6iS` (READY; the URL is given in chat only).
- Signed-out checks:
  - `/api/health/ready` returns 200 with a database round trip;
  - `/api/v2/workspace/organization` and `/api/v2/apps` return 401;
  - `/app/account` serves `app.2ab3f7b641bea4af8ed7.js`, `account-center.7d86f0e38862f1a33cdd.js`,
    `calendar.cf9c69cde4d8b042fd2b.js`, `calendar-oauth.42eff739dc9203a6dd1b.js` and
    `workspace-controls.4d237acaefb11ba73841.css`, all equal to the candidate's sha256 prefixes;
  - no runtime errors.
- The signed-in avatar menu, My account and member profile journeys on the Preview are PENDING_OWNER_ACCEPTANCE.
  Google live sync is GOOGLE_CALENDAR_LIVE_VERIFICATION_BLOCKED (above).
- Status: ROLLOUT_AWAITING_OWNER_APPROVAL. Passing CI is not owner design approval.

## R12 — workspace density, responsive sidebar and Setup Hub (owner directive "R12 WORKSPACE OPTIMIZATION")

Source: `R12-WORKSPACE-DENSITY-SIDEBAR-SETUP.md`. One LTEES workpack (`r12-workspace-density-sidebar-setup`). No backend,
API or migration change (staging stays v37).

**D. Density.** Workspace-scoped tokens in `html[data-surface=workspace]` (`--d-rail`, `--d-tree`, `--d-form`,
`--d-drawer`, `--d-popover`, `--d-inbox-list`, `--d-inbox-details`, `--d-pad-*`, `--control-small/default` 32/34px) replace
fixed sizes. No CSS zoom, transform or root font change; `--fs-*` in `:root` and the marketing sheets are unchanged.
Coarse pointers keep 44px targets. The inbox column ranges no longer write 320/340px inline unless a width was saved.
Measured on the same seeded data (`r12-density.spec`, service@ with the dense inbox fixture):

| Measure | 1440×900 before → after | 1920×1080 before → after |
|---|---|---|
| Icon rail | 56 → 48 | 56 → 48 |
| Inbox list / details | 320 / 340 → 272 / 288 | 320 / 340 → 272 / 288 |
| Conversation thread | 724 → 832 | 1204 → 1312 |
| Conversation row / visible rows | 96 / 6 → 88 / 7 | 96 / 8 → 88 / 9 |
| Composer | 121 → 115 | 121 → 115 |
| Settings menu / form stack | 232 / 720 → 204 / 656 | same |
| Content padding / card padding | 24 / 24 → 16 / 16 | same |
| Control / button / menu row | 40 / 40 / 36 → 34 / 34 / 32 | same |
| Table row | 53 → 47 | 53 → 47 |
| Task drawer / its controls | 575 / 39 → 513 / 33 | 578 / 39 → 516 / 33 |
| Account menu | 329 → 306 | 329 → 306 |
| Page title / card title / body / message | 22 / 16 / 14 / 14 → 20 / 15 / 13 / 14 px | same |

Inbox bottom gap 0 and no overflow at both sizes. Also checked at 1366×768, 820 and 390 (navigation, setup, axe).

**N. Sidebar root cause.** The desktop icon-rail rules (links 44px wide and centred) also matched while the phone
drawer was open, so the drawer showed icon-only squares; `r12-navigation.spec` failed on the old code ("Overview at
320: expected ≥256, received 44"). The rail rules now apply only while the drawer is closed. The phone drawer
(≤760px) is `min(336px, 100vw − 40px)` with full-width 44px rows, the icon at the reading start, full labels, the active
marker across the row, More-group icons shown, one scroller, a reachable footer and a scroll lock only while open;
Escape and outside click close it and return focus to the toggle, a route click closes it. Desktop and tablet keep the
48px icon rail with accessible names; a 44px touch row is centred in it on coarse pointers (a regression the narrower
rail introduced, caught by the same spec). Matrix: 320/360/390/430 phone, 768/820/1024 tablet, 1280/1366/1440/1920/2560,
ar and en, and a 390 → 1280 resize that leaves no drawer, scrim or lock.

**S. Setup Hub.** `/app/setup` is a centred hub (max 1120px) built on the existing `/v2/workspace-setup` and onboarding
draft APIs:
- overview: percent and "N of 7 tasks complete" from the seven real tasks, a progress bar, the setup-profile step
  ("step 3 of 6" or complete) as its own indicator;
- the recommended next task (goal-aware order) with "متابعة الإعداد / Continue setup", plus "Resume setup profile" while
  the profile is incomplete; when every task is done, an all-done state with "Review settings";
- the existing onboarding wizard (draft, save, previous, continue, reload persistence) in the Setup profile card;
- task cards grouped by Channels and conversations, Team and customers, AI and automation (3/2/1 columns), each with a
  Complete / Next / Not started chip and one action; the next task is highlighted once, completed tasks are quieter and
  listed after the open ones. Arabic uses Latin digits as elsewhere in the workspace.
`r12-setup-hub.spec` fails on the old checklist and covers counts, percent, next/resume/all-done, goals, 390/820/1440/1920,
ar/en, light/dark, keyboard focus and axe (it found a card link whose accessible name lacked its visible text; fixed).

**CI blocker (owner authorization "R12 CI BLOCKER RESOLUTION").** The first candidate `d7d92a7` failed two stability
tests only in CI; one authorized diagnostic rerun (run 48815802298, attempt 2) reproduced both, so they were
deterministic. Root causes, each with a regression test that fails on the old code:
1. Template library (WebKit, cards moved 20px): the per-preview reservation was capped at 240px in `fit()` but not in CSS,
   so in the denser three-column grid a taller message grew its card; and the refit after a grid width change ran on a
   later frame, so a card measured in between moved when it landed. Fix: the cap is enforced (the focusable preview
   scrolls), the refit runs on a task, and the grid is `aria-busy` until its reservations match the current width and
   loaded fonts (`data-fit-width` records the width used).
2. Inbox rows (Chromium, a row 130 → 112px on opening): R12's tighter text let the side stack (time, unread count, owner)
   set most rows' height, and unread rows showed the time at weight 650, ~3px wider than when read. Opening a
   conversation removed the count and the weight, so rows shrank, and on some data a line of flags unwrapped. Fix: the
   side column has fixed rows with a reserved unread slot, and the unread time keeps its weight (colour and the badge
   mark it). Rows stay 88px.
Second candidate `6684a47` fixed part of this; the remaining causes were found from the CI diff and fixed in `14bcfce`.

Tests:
- New: `r12-navigation`, `r12-density`, `r12-setup-hub`; regressions in `ux-pilot` (capped previews, width change) and
  `conversation-cards` (opening any row keeps its size and text width).
- Updated to the R12 contract (owner-specified sizes, not loosened): `ux-pilot` (rail 48–52, menu 192–216, stack
  620–680, library 3 columns at 1440), `settings-parity`, `component-system` (34px controls, drawer 480–520),
  `workspace-type` (32px compact), `onboarding` and `studio-operations` (Setup Hub structure). No visual baselines are
  committed (CI builds them from the merge base).
- Local: affected Chromium and WebKit specs green; QA axe 192/192; Python 458 passed; repeats 5× for each new
  regression.

Limitations: Firefox ran in CI only; the local Chromium (158) differs from CI's (141), so CI-only layout effects were
diagnosed from CI output; the Setup Hub tasks are the seven existing setup checks (no new tasks were invented).

Deployment:
- Candidate `14bcfce`. CI 48838128023 is green: scope, acceptance, postgres, accessibility, browser
  chromium/firefox/webkit; Visual evidence green.
- Authorization commit `5ea28c9`. No migration; staging `labbily_p9_preview` verified at v37 (37 applied) before deploy.
- One protected Preview built from Git (`docs/blueprint-v1.0` at `14bcfce`), state READY. Signed out:
  `/api/health/ready` 200 (one DB transaction); `/api/v2/workspace-setup` 401; `/app/setup` and `/` serve the
  `14bcfce` asset hashes (`app.b2ce7aeb…`, `workspace-controls.4dac6d56…`, `template-library.b7a72766…`,
  `workspace-operations.ad7411d9…`), CSP and noindex headers unchanged; no runtime errors from this deployment.
  The Preview URL is shared in chat only.
- No production change, no merge to main, no migration, no paid resource.

Status: ROLLOUT_AWAITING_OWNER_APPROVAL. Passing CI is not owner design approval.

## R12.1 — compact density and desktop navigation (owner directive "R12.1 COMPACT DENSITY & DESKTOP NAVIGATION REFINEMENT")

Source: `R12.1-COMPACT-DENSITY-DESKTOP-NAV.md`. One LTEES workpack (`r12-1-compact-density-desktop-nav`). The Setup Hub
is unchanged (owner-approved). No backend, API or migration change (staging stays v37). The directive text ended at
"Validate desktop"; the remainder was taken to follow R12 (desktop, tablet and phone validation, CI at the exact SHA, one
protected Preview, report, stop at owner acceptance).

**Density.** Only the workspace tokens in `html[data-surface=workspace]` changed, and the shared components read them:
`--d-rail` 44, `--d-tree` 188, `--control-small/default` 30/32, `--d-inbox-list/details` 248/264, `--d-drawer` 480,
`--d-table-cell`, `--d-card-pad` 14, `--d-pad-*`, `--d-gap`, overlay paddings (`--d-ov-*`), dropdown rows (`--d-item` 32,
44 on coarse pointers) and the compact heading scale (`--fs-lg/xl/2xl/3xl` 14/16/18/20). Old values stay as `var()`
fallbacks for public pages. Body text stays 13px and message text 14px; spacing and oversized containers took the
reduction, not text. No zoom, transform or root font change; the marketing site is untouched. Coarse pointers keep 44px
targets. Same seeded data as R12 (`r12-density.spec`):

| Measure | Owner target | 1440×900 R12 → R12.1 | 1920×1080 |
|---|---|---|---|
| Icon rail | 44 | 48 → 44 | 44 |
| Settings menu / form stack | 184–192 | 204 / 656 → 188 / 624 | same |
| Controls / buttons / menu rows | 30–32 | 34 / 34 / 32 → 32 / 32 / 32 (compact 30) | same |
| Inbox list / details | 248 / 264 | 272 / 288 → 248 / 264 | same |
| Conversation thread | — | 832 → 884 | 1312 → 1364 |
| Conversation row / visible rows | 78–80 | 88 / 7 → 78 / 8 | 88 / 9 → 78 / 10 |
| Table row | 40–42 | 47 → 41 | same |
| Task drawer / its controls | 480 | 500 at rest / 33 → 480 / 32 | same |
| Composer / account menu | — | 115 / 306 → 109 / 282 | same |
| Content padding / card padding | — | 16 / 16 → 12 / 14 | same |
| Page title / card title / body / message | 18 / – / 12–13 / – | 20 / 15 / 13 / 14 → 18 / 14 / 13 / 14 px | same |

The inbox bottom gap is 0 and there is no overflow. Fixed while getting there:
- A row with many flags was 128px: the stage pill (22px) and a wrapping "Needs a person" flag. The meta line is now 18px and
  flags do not wrap.
- Table rows were 43px from a 34px avatar (now 32).
- The details panel at 264px wrapped the phone number and pushed the tag "+" out: the label column is 72px and the tag
  input shrinks.
- The three pane headers ended at 52/56/64px; they now all end at 52.
- Module pages sat flush against the rail and top, a pre-existing gap: the pilot shell set `.app-main` padding to 0. They now
  get the token gutter, and full-bleed shells keep 0.
- The people-picker trigger was 34px: its 24px avatar did not follow the control height. The avatar now does (22px at 32).
- Page headings are 18px on every workspace page. Module titles and three in-page h2s had stayed at 20–22; KPI figures
  keep `--fs-3xl`.
- The composer's send button stays at the 32px control height (tools 30).

**Desktop sidebar (root-cause audit, measured before the fix).**
1. The 1px border sat inside the 48px width, leaving a 35px content box for 36px items: a 1px horizontal clip in
   `#workspace-nav` and the profile control off-axis (23.5 vs 24). The rule is now an inset shadow; every control is a
   32px square centred on one axis (centres within 0.5px).
2. The active indicator sat at −6px, outside the nav's overflow clip, so it was never visible. It now sits inside, and the
   active item has indicator, weight and the R06 selected surface. An earlier R12.1 draft darkened the shared
   `--rail-active` token; `monochrome.spec` caught that it also recoloured settings and library selection (owner-approved
   R06 values), so it was reverted.
3. Spacing was 1/4/0px between items and separators ran full width: now one 2px item gap and 20px centred separators with
   8px above and 9px below between groups, tools and profile.
4. Icons were 18–19px with a `grip` glyph for More: now 18px throughout, with the `more` icon. The logo was 36×28: now 22px
   high in a 44px head that ends on the same line as the settings menu head (48 vs 49 before).
5. In dark theme the logo was dark ink on a dark rail: a light symbol is shown in dark theme.
6. The nav showed a scrollbar: now hidden, and it still scrolls.
7. Labels relied on native `title` tooltips (delayed, not on focus): now one accessible tooltip (`role=tooltip`). It appears
   beside the rail on the reading-end side on hover and keyboard focus, can be hovered (WCAG 1.4.13), and closes with
   Escape, click, scroll and navigation. It never covers an open profile or More menu. The visible `title`s were removed.
8. A coarse-pointer rule from R12 (2px inline padding) is replaced by a 44px item size on touch.

Tests:
- New: `r121-rail` (en/ar × light/dark at 1280×640, 1440×900 and 1920×1080 on the inbox and settings). It checks one axis,
  32px items and 18px icons, no clip or scrollbar, the visible indicator, the logo size, a theme-correct symbol, no visible
  `title`, aligned heads, and the tooltip on hover, focus, Tab, Escape and over an open menu. It fails on the old code
  (rail 48), and the open-menu case fails without its guard.
- `r12-density` moved to the R12.1 owner targets and now measures the drawer after its animation.
- Moved to the R12.1 contract (exact owner values, not loosened): `ux-pilot` and `settings-parity` (rail 44, menu
  184–192, 32px control); `component-system` (32px drawer controls); `component-consistency` (32px option rows, 44 in a
  touch sheet); `workspace-type` (30px compact and the R12.1 type scale); `route-placeholder` (18px title);
  `brand-navigation` (light/dark symbol).
- Local: a full browser suite on Chromium and WebKit, then the affected specs until green on both engines. QA axe 192/192.
  Phone and tablet are covered by `r12-navigation` (320–1024 matrix) on both engines.

Observations:
- `channel-cards` failed once on WebKit during the full local run ("Messaging channels" heading not found). It passed on
  every later run, including CI; the cause is not explained.
- Firefox ran in CI only. The local Chromium (158) differs from CI's (141).

Deployment:
- Candidate `8c3964c`. CI 48859238667 is green: scope, acceptance, postgres, accessibility, browser
  chromium/firefox/webkit; Visual evidence 48859238653 green.
- Authorization commit `2764cf5`. No migration; staging `labbily_p9_preview` verified at v37 (37 applied) before deploy.
- One protected Preview built from Git (`docs/blueprint-v1.0` at `8c3964c`), `dpl_GkVMcBM2nbwkKRXqJ3XFMBuExZsH`, state
  READY. Signed out:
  - `/api/health/ready` 200 (one DB transaction);
  - `/api/v2/workspace-setup` 401;
  - `/app/setup` serves the `8c3964c` asset hashes (`app.f5c4ab29…`, `workspace-controls.ce8821b5…`, `workspace.3f582b85…`,
    `studio.85f48e91…`);
  - CSP and noindex headers unchanged; no runtime errors in the last hour.
  The Preview URL is shared in chat only.
- No production change, no merge to main, no migration, no paid resource.

Status: ROLLOUT_AWAITING_OWNER_APPROVAL. Passing CI is not owner design approval.

## R12.2 — inbox attachment experience (owner directive "R12.2 ATTACHMENT EXPERIENCE")

Source: `R12.2-ATTACHMENT-EXPERIENCE.md`. One LTEES workpack (`r12-2-attachment-experience`). The R12.1 density, sidebar
and Setup Hub are unchanged (owner-approved). No migration: the upload states (`pending`, `pending-note`, `scanning`,
`ready`, `clean`, `rejected`) use the existing free-text `service_media.scan_state` (staging stays v37).

**Composer.**
- The popover is gone: the WhatsApp attachment dropdown, the visible file input, the "2 MB" label, "Scan and upload" and the
  manual choice of an uploaded file.
- The paperclip opens the native picker directly. Every file starts at once and gets a compact tray row (42px; three rows,
  then the tray scrolls). Each row shows a thumbnail drawn locally or a type icon, the name and one state line:
  - Preparing, while the SHA-256 is computed in the browser.
  - Uploading: percent · uploaded of total · left · ETA. These come from `XMLHttpRequest.upload.onprogress`; the ETA appears
    only after one second and 5% at the measured rate.
  - Checking for malware, with an activity bar and no percentage.
  - Ready, or the failure reason.
- Cancel, Remove and Retry are available. A scan retry never uploads again.
- Nothing is sent before Send, and text becomes optional once a file is attached.
- Drag and drop onto the composer and pasting a screenshot add files.
- The tray is keyed by conversation. Switching does not carry a file across, and an upload in flight finishes for its own
  conversation. Draft text and reply context are untouched.
- Send is a provider-compatible queue: one message per file. The text is the first file's caption where WhatsApp has
  captions (image, video, document), otherwise it is sent first. Each message has its own idempotency key and uses the
  version the previous one returned, and a failure keeps the unsent files.
- A file added in Note mode is uploaded as a note file and refused for a reply, in the browser and by the server.
- Voice notes use the same direct, scanned path.
- In Arabic, sizes and percentages are Unicode-isolated, and file names keep their own direction but align with the page.

**Limits.** One table (`media_policy.py`) feeds the API (`ticket.media_rules`), the upload grant, the send policy and the
picker's `accept`. It was checked against Meta's current developer documentation on 2026-12-11.
- WhatsApp:
  - images: JPEG/PNG, 5 MB;
  - video: MP4/3GPP, 16 MB;
  - audio: AAC/AMR/MP3/M4A/Ogg-Opus, 16 MB;
  - documents: TXT, PDF and Office files, 100 MB.
- Instagram: images 8 MB; MP4, MOV and WebM 25 MB; AAC, M4A and WAV 25 MB; PDF 25 MB; no caption.
- Messenger, Webchat and other channels offer no media, because no format or size is stated for this integration. The
  paperclip is hidden for their replies.
- Internal notes: up to 16 MB for images and audio, 100 MB for video and documents.
- The universal 2 MB cap is gone. The server also checks magic bytes: Ogg must carry Opus, and MP4 excludes HEIC and
  QuickTime brands.

**Upload path.**
1. `POST /api/v2/tickets/{id}/uploads`:
   - checks tenant, role, ticket, channel, type and size;
   - requires storage and scanner configuration;
   - allows 10 open uploads per conversation and 300 per tenant per hour;
   - returns a 5-minute presigned PUT for one `quarantine/` key, signed for the exact type, length and SHA-256.
2. The browser PUTs straight to private R2. There is no Base64 and no Vercel request body. CSP `connect-src` adds only the
   R2 origin, and only on `/app`.
3. `POST /api/v2/uploads/{id}/complete`:
   - checks size and type with HEAD;
   - checks the 4 KB signature;
   - streams the object in 1 MB chunks to the scanner with the declared checksum. Every read and the copy are pinned to the
     measured ETag.
   - A clean file is released to `tenants/<t>/attachments/` (or `notes/`). A rejected file is deleted and audited.
4. A message claims a ready file of the same tenant and conversation exactly once.
5. The `uploads` job sweeps abandoned uploads after 1 h and unsent ready files after 7 days.
6. The Base64 attachment endpoint is removed. Inbound provider media is spooled and streamed to the same scanner contract.

**Tests.**
- `tests/test_attachments_r122.py` (17): grant binding, per-channel limits, missing storage or scanner (503 and no row),
  streamed scan, rejection and deletion, scanner outage, cancel during the scan, single claim, captions, note privacy,
  tenant/sales/other-conversation isolation, rate limit, sweep, Instagram payload, CSP and signatures.
- Existing media, policy, completion and scanner tests were moved to the new contract. Examples: a 5 MB PDF is now valid,
  and WhatsApp video is now supported, so the capability-mismatch check uses a kind WhatsApp lacks.
- `tests/browser/r122-attachments.spec.cjs` (8) on Chromium and WebKit covers:
  - picker, real progress, scanning, ready and Send;
  - cancel and retry;
  - limits and `accept`;
  - the queue with text first, per-file keys, versions and attachment-only;
  - note privacy, paste and drop;
  - conversation switching and the hidden paperclip;
  - axe WCAG 2.2 AA of every tray state in ar/light and en/dark.
- The voice-note test in `inbox-composer.spec` now follows the direct path.
- Playwright's WebKit interception does not expose a Blob request body, so the byte-for-byte PUT check runs on
  Chromium/Firefox. The SHA-256 of the same bytes is checked on every engine.

**Media infrastructure (owner authorization "R12.2 MEDIA INFRASTRUCTURE", 2026-12-11).** Read-only findings:
- Cloudflare R2 has two private media buckets: `wasla-v2-staging-media` and `wasla-v2-media-preview`. Both are WEUR,
  Standard class, with no public access configured by this work. The backup buckets were not touched.
- In Vercel, the staging set (`WASLA_MEDIA_ENDPOINT`/`_BUCKET` plain, `_ACCESS_KEY_ID`/`_SECRET_ACCESS_KEY` sensitive) is
  scoped to the dormant `feat/meta-provider-readiness` branch and points at `wasla-v2-staging-media`. A second, all-sensitive
  set is scoped to `feat/v2-social-service`. Sensitive values cannot be read or copied, and were not.
- The code reads the `WASLA_MEDIA_*` names through its `LABBILY_*` alias, so the staging set works unchanged.

What was not changed, and why:
- Moving the four staging variables to `docs/blueprint-v1.0` (a branch-scope edit, values untouched) was refused by the
  repository's P10 policy guard: "edit_project_env can change or expose real infrastructure; read-only use only". The
  guard was not bypassed or edited.
- The available Cloudflare tools can list and read buckets but cannot set CORS or lifecycle rules, and no Cloudflare API
  token is available in this session. R2 can also take CORS through the S3 API, but only with the bucket credentials, and
  those are not readable by design.

Owner steps, in order. Nothing else is needed for storage:
1. Vercel → labbily → Settings → Environment Variables: change the Git branch of `WASLA_MEDIA_ENDPOINT`,
   `WASLA_MEDIA_BUCKET`, `WASLA_MEDIA_ACCESS_KEY_ID` and `WASLA_MEDIA_SECRET_ACCESS_KEY` (the `feat/meta-provider-readiness`
   entries) to `docs/blueprint-v1.0`.
2. Cloudflare → R2 → `wasla-v2-staging-media` → Settings → CORS policy:
   `[{"AllowedOrigins":["https://labbily-git-docs-blueprint-v10-ibrahim-pro.vercel.app"],"AllowedMethods":["PUT"],"AllowedHeaders":["content-type","x-amz-checksum-sha256"],"MaxAgeSeconds":3600}]`.
   It allows one origin and one method, no GET (downloads use presigned GETs, which need no CORS), and no wildcard.
3. Same bucket → Object lifecycle rules: prefix `quarantine/`, delete objects 1 day after creation. It only reaches
   quarantined, unscanned uploads. Released files live under `tenants/` and backups are separate buckets.
4. A redeploy of the Preview picks the variables up.

**Scanner: none exists.** No scanner Worker, no Vercel project, no scanner settings and no host are recorded (the runbook
in `docs/V2_OPERATIONS_AR.md` says none was deployed). Uploads stay blocked with a real 503
`attachment_scanner_not_configured`; scanning is never skipped.

ClamAV sizing: `clamd` holds the signature database in memory, about 1.2–1.6 GB resident. During a signature reload it
briefly needs about twice that, unless `ConcurrentDatabaseReload no` is set, which pauses scans for a few seconds instead.
Plan on 2 GB minimum, 3–4 GB comfortable. At idle it uses about 0% CPU plus a `freshclam` check every few hours. Cold start
(loading signatures) takes about 20–60 s, which matters for scale-to-zero platforms because the `complete` request waits on
the scan. The `complete` request runs within the project's default function duration. Prices below are approximate list
prices as recalled on 2026-12-11; check each provider's pricing page before approving.

| Option | Monthly cost (approx.) | Memory | Idle consumption | Notes |
|---|---|---|---|---|
| A. Small VPS, e.g. Hetzner CX22 (2 vCPU, 4 GB) | ≈ €4–6 | 4 GB | always on, ≈ 1.4 GB used, ~0% CPU | cheapest predictable option and no cold start; owner maintains OS updates and TLS (Caddy) |
| B. Google Cloud Run, 2 GiB, min instances 1, CPU only during requests | ≈ $8–20 | 2 GiB | one warm instance billed at the idle rate | managed, HTTPS built in; with min instances 0 it costs ≈ $0 idle but every first scan pays the 20–60 s cold start |
| C. Fly.io shared-cpu-1x, 2 GB, always on | ≈ $10–13 | 2 GB | always on | managed VM; auto-stop has the same cold-start issue |
| D. Oracle Cloud Always Free (Ampere A1) | $0 | up to 24 GB | always on | free, but capacity availability and account terms vary; arm64 ClamAV is supported |
| E. Cloudflare Containers (Workers Paid) | $5 base + usage | 2–4 GB instance types | sleeps when idle | same account as R2, but in beta and with cold starts |

Recommendation: A for the Preview and staging (lowest cost, no cold start), or B with one warm instance if you prefer a
managed service. Each option runs `scripts/media_scanner.py` behind HTTPS with a random 32-byte bearer token
(`LABBILY_MEDIA_SCANNER_TOKEN`), `LABBILY_MEDIA_SCANNER_URL` set in Vercel, and clamd only on a local socket. Nothing was
provisioned; each option needs your explicit approval.

**Final media infrastructure (owner directive "R12.2 FINAL MEDIA INFRASTRUCTURE", 2026-12-11).** The permanent model is in
`R12.2-MEDIA-INFRASTRUCTURE.md`.
- **Configuration has one home.** Settings live in the encrypted runtime configuration of each environment's own
  database, with environment variables as the fallback. The Provider Console already managed the endpoint, bucket, keys,
  scanner URL and scanner token. It now also manages:
  - the allowed upload origins (exact https origins; default `LABBILY_ORIGIN`);
  - **Verify storage and scanning**, which runs real checks: bucket reachable; write and delete a probe under
    `quarantine/_health/`; CORS names every origin with no wildcard; scanner `/health` with its token; a clean sample;
    the EICAR test file. It also shows the effective limits.
  - **Apply the upload rule**: one PUT-only rule for the exact origins. Other bucket rules are kept, and the change is
    audited.

  Both endpoints are provider-only (403 for workspace admins of any tenant) and never return a stored secret. Nothing is
  tied to a branch, a deployment ID or a Preview URL. A setting saved in an environment survives every later deployment.
- **Scanner.**
  - `deploy/scanner/` is a reusable image: official `clamav/clamav:stable` pinned by digest; `clamd` on a local socket
    only (no TCP listener); 100 MB stream and file limits; `freshclam` every 2 hours; an authenticated `/health`; a
    Docker health check.
  - It was verified locally against the real ClamAV 1.5.5 (signatures 28196) with the real gateway:
    - clean text, 60 MB and exactly 100 MB files came back clean;
    - EICAR came back infected;
    - over 100 MB returned 413, a wrong checksum 422, and a wrong or missing token 401.
  - Two steps could not run in this sandbox because their hosts are blocked: the image's `apk` build step and a live
    `freshclam` update. Both are standard on any build host.
  - Nothing was provisioned.
- **Tests.**
  - `tests/test_media_admin_r122.py` (6): provider-only across tenants and roles; an unconfigured environment reports
    blocked rather than simulating; no secret in the response; CORS must name the origin, and a wildcard fails; the
    applied rule is narrow and keeps other rules; origin validation.
  - `tests/test_media_scanner.py`: health auth, health with a dead clamd, and the version parse.
  - `r122-attachments.spec`: the provider verification panel, on Chromium and WebKit.
  - Python 482 passed, 39 skipped.
- **Remaining owner actions (storage, once).** These replace step 1 above. Choose either one:
  - in the staging Provider Console → Storage and scanning, enter the `wasla-v2-staging-media` endpoint, bucket and keys;
  - or, in Vercel, change the four `WASLA_MEDIA_*` entries to *Preview (all branches)*.

  Then apply the upload rule (or the CORS JSON in step 2) and the `quarantine/` lifecycle rule (step 3).
- **Production (pending authorization).** The production configuration happens once, at launch:
  - a separate private production media bucket (owner decision);
  - a key scoped to that one bucket, entered in the production console;
  - upload origins `https://www.labbily.com,https://labbily.com`;
  - its own scanner token (superseded 2026-12-12: no scanner, see below).

  Nothing was changed in production.
- **Scanner hosting** (superseded 2026-12-12 by the owner decision below; no longer needed). Approval of an option from the table above was needed. The cheapest is a Hetzner CX22 at
  about €4–6 a month. Until it is approved, uploads fail closed.

**R12.2 candidate and Preview.**
- Candidate `33a5543`: CI run 48894854578 (scope, acceptance, postgres, browser on chromium/firefox/webkit, accessibility)
  and Visual evidence 48894854608 were all green.
- On the way to green, CI exposed three Firefox or clock issues. Each has its root cause in `QUALITY-AUDIT.md`:
  - a Firefox synthetic-paste test artefact;
  - a test that assumed upload ids arrive in grant order;
  - a **product defect**: for the first minute of machine uptime, the CSP upload-origin cache hid the bucket origin, so a
    cold serverless instance would have blocked uploads. It is fixed, with a regression test.
- Authorization commit `e01997a`. One protected Preview, `dpl_8xHdJ5zNBqzPvJQHVURzBUVbo5un`, is READY at exactly
  `33a5543`:
  - `/api/health/ready` returns 200; `/api/v2/workspace-setup` returns 401;
  - the hashes of the five changed assets match the commit;
  - no runtime errors;
  - staging schema `labbily_p9_preview` is still v37 (37 migrations).
- The Preview's workspace CSP carries no bucket origin, because this environment has no media storage configured yet.
  Uploads therefore fail closed (503 `private_media_storage_not_configured`) until the owner steps above are done. No
  functional media upload is claimed.

## R12.2 — owner decision: no ClamAV (owner directive "REMOVE MANDATORY CLAMAV DEPENDENCY", 2026-12-12)

**Decision.** The owner will not deploy or use ClamAV or any other external malware scanner. The mandatory scanner
dependency is removed. Uploads, sending and downloads need only the existing private R2 storage and the encrypted
runtime configuration. Both are unchanged and reused.

**Removed.**
- `scripts/media_scanner.py` and its tests, and the `deploy/scanner/` image.
- The `LABBILY_MEDIA_SCANNER_URL` and `LABBILY_MEDIA_SCANNER_TOKEN` console fields and readiness entries.
- The scanner health, clean-sample and EICAR checks.
- Every `attachment_scanner_*` error and blocker.

**Kept and strengthened** (`media_policy.py`, `service_media.py`):
- **Size and type.** Channel- and type-specific size limits and the restricted allowlist are unchanged.
- **Signature.** The file signature must match the declared type.
- **Executables.** Executable headers (PE, ELF, Mach-O, WebAssembly, DEX) are refused under every type.
- **Text.** A shebang or active markup in plain text is refused.
- **Runnable content.** PDF actions (`/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia`, `/XFA`, `/AA`)
  are refused, and so are Office macros (OOXML and legacy OLE).
- **Office packages.** An OOXML file must be a real package of the declared kind, with bounded entries and size.
- **SHA-256.** It is recomputed from the stored bytes and compared to the browser's declared value. R2 also checks it
  on PUT.
- **Downloads.** They are 120-second signed GETs with `Content-Disposition: attachment` and
  `Cache-Control: private, no-store`.
- **Unchanged.** Tenant and conversation isolation, the single-use claim, rate limits and the cleanup sweep.
- **Inbound provider files** go through the same checks.

**Honest labelling.**
- States are `pending` → `checking` → `ready` → `attached` (or `rejected`).
- Released objects carry `malware-scan: not-performed`.
- The composer says "Checking the file…".
- The Provider Console's **Verify file storage** runs storage, CORS and a validation self-test. It shows
  "Malware scanning: Not used", with the explanation that validation is not a malware scan.
- Legacy `clean` rows are still accepted as attached. No migration (staging stays v37).

**Preserved.** All of these are unchanged:
- the R12.1 designs;
- the attachment tray;
- automatic direct uploads with real progress;
- multiple files, cancel and retry;
- voice notes;
- provider integrations.

**Local tests.**
- Python suite: 481 passed, 39 skipped.
- Design tokens: passed.
- `r122-attachments` and `inbox-composer` specs: 13/13 on each of chromium-desktop, firefox-tablet and webkit-mobile.
- New negative tests cover executables in three types, scripts, shebangs, runnable and Launch PDFs, a macro DOCX, a
  mismatched OOXML, an OLE macro, a checksum swap, inbound runnable PDF rejection, download headers, and the metadata
  never claiming a scan.

**Candidate and Preview.**
- Candidate `df96b19`: CI run 48904674619 (scope, acceptance, postgres, accessibility, browser on chromium, firefox and
  webkit) and Visual evidence 48904674669 were all green on the first run.
- Authorization commit `046f410`.
- One protected Preview, `dpl_99kXSv66arE4DXcuR6j5ZJoNW34e`, is READY at exactly `df96b19`:
  - `/api/health/ready` returns 200; `/api/v2/workspace-setup` returns 401;
  - the hashes of all seven changed assets match the commit (composer-attachments, provider-console,
    workspace-common, service-channels, service, calendar, template-engine);
  - staging schema `labbily_p9_preview` is still v37 (37 migrations).
- The only runtime error group in the last hour is from an older, unrelated deployment
  (`dpl_5BfgzJtVPSap5umtQJgZfFoeHnod`) whose database endpoint is disabled. None come from this Preview.

**What remains for the owner.**
- **No scanner decision is pending.** Scanner hosting is no longer needed, and the earlier scanner-hosting request
  is withdrawn.
- **Staging storage.** Uploads still fail closed with 503 `private_media_storage_not_configured` until the existing
  staging bucket settings are made available to this environment. Use the Provider Console, or change the scope of
  the four `WASLA_MEDIA_*` Vercel entries. Then apply the upload rule (CORS) and the `quarantine/` 1-day lifecycle
  rule. No functional media upload is claimed on this Preview.
- **Production (pending authorization).** It needs a separate private bucket, a key scoped to that bucket, the upload
  origins, then **Verify file storage**. No scanner token is needed. Nothing was changed in production.

## Owner final approval and closeout (2026-12-12)
- The owner approved candidate `df96b19` and every earlier correction:
  - density and dimensions;
  - desktop and mobile navigation;
  - Setup Hub;
  - design system and typography;
  - attachment experience;
  - removal of the mandatory ClamAV dependency;
  - the existing private R2 architecture.
- State: `OWNER_APPROVED_AND_CLOSED`. All ten rollout workpacks are closed in LTEES.
- Open production-readiness items, **not verified**:
  - live R2 media configuration and end-to-end verification;
  - Google Calendar OAuth configuration and live verification;
  - permanent production environment configuration.
- Next phase: P11, recorded and not started. Details: `OWNER-FINAL-APPROVAL.md`.

## R12.3 — overlay and popover correction (owner directive "R12.3 GLOBAL OVERLAY & POPOVER CORRECTION", 2026-12-12)
An isolated defect correction after the owner's final approval; that approval (`df96b19`) and the R12.1 design stay in
force. Directive record, root cause and fix: `R12.3-OVERLAY-POPOVER-CORRECTION.md`.
- **Cause (measured):** workspace `<details>` menus were positioned by CSS inside their pane's stacking context; the inbox
  quick filters (280 px) extended past the 248–264 px list pane and went under the 44 px rail (`.ws-nav-link` hit the
  menu at 1280 and 1440 px, ar and en).
- **Fix:** one shared floating layer (`ui-components.js`) promotes open menus to the top layer in place, flips, clamps
  inside the viewport and beside the rail (logical RTL/LTR), follows resize and scroll, closes nested menus with their
  parent and leaves phone sheets alone; V3 popovers share the rail-aware boundary; the account menu's private flip was
  removed. Quick filters compact: 272 px, 10 px padding, 13/12 px text, 28×16 switch in 40 px rows.
- **Tests:** `tests/browser/r123-overlays.spec.cjs`, table-driven over 1440/1280/820/390 × ar light / en dark plus resize,
  scroll, viewport edges, nested menus in a dialog and the V3 select. Old product code fails the desktop and laptop
  quick-filter cases. Local: WebKit 100/100 (5 repeats), Chromium 40/40 and Firefox 40/40 (2 repeats); neighbouring specs
  once: Chromium 61 passed, WebKit 49 passed (12 device-skipped).
- **Known observation:** Linux WebKit sometimes delivers no click for the first click after two switch toggles and
  Escape; same rate on base `7e03178` (2/10 each), not caused by R12.3 (`QUALITY-AUDIT.md`).
- **Gate:** CI green at `9785d0f` (checks 48920067536, all three browser projects, PostgreSQL, accessibility,
  acceptance; visual evidence 48920067534). Authorization `8d882d7`. One protected Preview
  `dpl_DGNvad6UBxtFPdT92NvxfesJ75j4` at `9785d0f`: READY; health 200; `/api/v2/workspace-setup` 401 unauthenticated;
  `/app/inbox` serves ui-components `4d67490cc5e9eed29db9`, app `5dea5847a24f3e06a076`, components
  `199f48f5c891f310ef6c`, workspace-controls `d627594bda899064619b` (sha256 of the committed files); no runtime errors in
  the last hour; staging database unchanged at v37 (no migration).
- **State at delivery:** `R12_3_AWAITING_OWNER_ACCEPTANCE`. No merge, production deployment, migration or paid resource.
- **Owner acceptance (2026-12-12):** the owner approved R12.3 at candidate `9785d0f`. State:
  `R12_3_OWNER_ACCEPTED_AND_CLOSED`. Documentation-only closeout: no further tests, redeployment, production change or
  merge. The P10-R / UX reset closure above (`OWNER_APPROVED_AND_CLOSED`, `df96b19`) is preserved; its open
  production-readiness items stay open and not verified; next phase P11, not started.
