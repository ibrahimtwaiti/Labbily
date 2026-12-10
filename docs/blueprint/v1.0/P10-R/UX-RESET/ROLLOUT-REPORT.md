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
