# UX reset rollout — report (2026-12-10)

**State: `ROLLOUT_AWAITING_OWNER_APPROVAL`** (not accepted). Contract: `OWNER-ROLLOUT-APPROVAL.md`, plan `ROLLOUT.md`,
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
