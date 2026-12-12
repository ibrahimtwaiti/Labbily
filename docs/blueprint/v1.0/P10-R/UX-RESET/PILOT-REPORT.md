# UX reset pilot — report (2026-12-10)

**State: `PILOT_AWAITING_OWNER_APPROVAL`** (not accepted). Rollout (`ROLLOUT.md`) not read and not started.

## Deployed
- Protected Preview `dpl_7QoZ1xAnm5fHaGVhVukoZ9zEFhB1`, READY, target preview, branch alias only, Vercel SSO on. The URL is in the owner's chat, not in Git.
- Code SHA `e6f95d6` (CI run 48524450782 green: scope, acceptance, postgres, accessibility, evidence, browser chromium-desktop, firefox-tablet, webkit-mobile). Authorization record `P10/staging-authorization.json` at `468428b`.
- Staging DB `labbily_p9_preview`: migration 036 applied once (v35); runtime role `labbily_p9_runtime` (DML only) can update the new columns.
- Checked on the Preview: `/api/health/ready` 200 with a database round trip; `/api/v2/workspace/organization` 401 signed out; served `app`, `workspace-settings`, `template-library` and `workspace-controls` hashes equal the build at `e6f95d6`; runtime role seen in `pg_stat_activity` at the health call; no runtime errors from this deployment (the one error group in the project comes from an older deployment and a disabled endpoint).

## Changed routes
- `/app/settings?section=organization` (Organization / General).
- `/app/settings?section=library` (Template library).
- Every other route keeps its shell. Tested: Members goes back to the tabs and the top bar (`ux-pilot.spec`, "other settings pages keep their shell").

## What changed
- **Shell (D1):** 56px icon rail with tooltips and accessible names. Search, notifications and theme sit in the rail; profile is at its foot. On phones the top bar is the only bar.
- **Contextual settings menu:** a 232px tree built from the real settings registry, filtered by role. Groups expand and collapse and stay open across navigation; the current page is highlighted. A real control hides the menu. Below 1024px it opens as an overlay; Escape closes it and returns focus.
- **Tokens, type and components (D2–D5):** D4 light and dark tokens, scoped to the pilot.
  - Type: IBM Plex Sans Arabic (Arabic) and Inter (English), self-hosted WOFF2.
  - Sizes: 22px page title, 16px section titles, 13–14px body.
  - Controls: 40px buttons and inputs, radius 8; cards radius 12.
  - Input borders use `#8A94A3` (dark `#6B7686`) instead of the card border, for 3:1 non-text contrast.
- **General:** three cards in a centred 720px stack.
  - Organization profile: name, then industry and team size side by side.
  - Contact and location: country; phone (country code plus number) beside website; timezone (IANA, as before).
  - Danger zone: describes the consequences and links to the existing password-confirmed *Privacy and deletion* request. No new delete path, no one-click action.
  - One save with Discard, and a visible state for unsaved changes, saving, error (shown on the field) and saved.
  - Leaving with unsaved edits is guarded, from the rail too.
  - Fields the sign-up answered (country, team size) are offered as suggestions until saved.
- **Template library:**
  - A 176px vertical category list (All, Utility, Marketing, Authentication) with real counts under the other filters. On narrow content it is a menu behind a button.
  - Search, type, language, account, status and industry filters, Starred, and Clear filters.
  - Cards in a grid with a 296px minimum and 16px gap: 3 columns at 1920, 2 at 1440, 1 on phones.
  - Each card shows category, title, key, language chip, status (plus "From Meta" for synced templates) and a star.
  - Then an in-card WhatsApp preview (fixed height, internal scroll, time marked "Preview · illustrative time"), then a full-width *Use template* (or *Edit draft*; *Submit for Meta review* when connected).
  - The external preview pane is removed on this page. Pointing at or focusing inside a card shows what its variables mean, in that card only. Contact-field names are shown for named variables, safe examples for numbered ones. Leaving restores the placeholders. A touch toggle keeps the meanings shown.

## Real persistent fields
- Existing fields: `name` and `timezone`.
- New fields from migration 036: `industry`, `team_size`, `country`, `phone` and `website`. They are additive with empty defaults and validated by the API:
  - industry and team size come from fixed lists;
  - country is ISO 3166;
  - phone is E.164;
  - website must be http(s) with no credentials; `javascript:` is refused.
- Admins only (`permit(settings)`). Negative tests: sales and reader get 403; another tenant is isolated.

## Fonts actually loaded
- Computed `font-family` on the pilot title: `"IBM Plex Sans Arabic", Inter, …` in Arabic and `Inter, "IBM Plex Sans Arabic", …` in English.
- `document.fonts.check` is true for both (asserted in `ux-pilot.spec`).

## Checks run
| Check | Result |
|---|---|
| `tests/browser/ux-pilot.spec.cjs` (12 tests) | Chromium 12/12, WebKit 12/12 locally; all three CI engines green |
| Geometry | rail 56px; menu 224–248px; General stack 704–760px, centred within 16px at 1440 and 1920 (measured 216/216 and 456/456px); single column at 390; no horizontal scroll at 390/768/1440/1920 |
| Persistence | save, reload, values retained; refused website shown on the field; Discard restores |
| Library regression (fails on the rejected version) | no `.tpl-lib-stage`/`.tpl-phone`; hover and focus change placeholders in that card only; width, height and position unchanged within 1px; scroll unchanged; rest state restored; touch toggle |
| Library behaviour | category counts equal the cards shown; search, clear, favourite survives a reload, starred filter; *Use template* creates a local draft |
| axe WCAG 2.2 AA at rest | both pilot pages, light and dark: 0 violations |
| Affected existing specs | navigation, settings-ia, workspace-controls, org-timezone, template-library, template-library-layout, duplicate-drafts: pass |
| LTEES gate at `e6f95d6` | checks, Python 470 OK (37 skipped), Node, Chromium browser 225 passed |
| Python | `test_organization_profile` (persistence, validation, roles, tenants, suggestions), OpenAPI contract regenerated |

## Not run, limitations, missing functions
- **Signed-in journeys on the Preview: pending** (Vercel SSO plus the staging login). This is the owner's visual acceptance.
- Firefox runs in CI only; it is not installed locally.
- **CTWA** has no feature in the product, so it is not in the menu.
- **Not added:** country flags and industry icons (optional in the contract).
- **Tooltips:** the rail uses native `title` tooltips.
- **Library categories** follow Meta's categories. The industry filter stays a filter.
- **Starters:** they use numbered variables, so hover shows safe example values rather than field labels. Named variables show their Labbily field name.
- **Dialogs and toasts** opened from the pilot pages, such as the draft editor, keep the current styling. They are outside the pilot scope.
- **WhatsApp templates** (`section=templates`) keeps the previous library layout with its preview pane until the rollout.

## Addendum: owner corrections F01–F05 (2026-12-10)
Source: `PILOT-OWNER-FEEDBACK.md`. Code `e76ec2b` plus spec fixes `5ae11c1`. Protected Preview `dpl_GfvT2pkiNoYUAXAN1my3RjZWr8VN` at `5ae11c1` (target preview, READY). The URL is given in chat only.

| Item | What changed | Evidence |
|---|---|---|
| F01 country and dialling code | Country and code menus are searchable, with bundled flag SVGs keyed by ISO code (flag-icons 7.8.0, MIT, `static/labbily/flags/`). Names come from `Intl.DisplayNames` and can be searched in either language, by ISO code or by digits. The closed field shows `+966` only. Shared codes (+1, +7, +44) keep the chosen country. Choosing a country fills the code until the user picks a code or types a number. | `pilot-corrections.spec` F01: flags, search, shared codes, neutral default, save and reload in ar and en |
| F02 blank workflow menu | Cause: the shared select enhanced a hidden backing `<select name="active">` whose options had no text. Fixed in two places: hidden selects are no longer enhanced, and the options now have labels. | The regression test failed 2/2 before the fix and passes after. Option text is readable in other consumers, light and dark. |
| F03 template library | Sector rail with counts. Meta category and language (All, Arabic, English) are separate filters. Active filter chips and a clear action. The card has a sector pill, an AR/EN chip and a category chip, a beige `#EFEAE2` canvas, and a white bubble with its buttons inside. "Use template" is `#202020`. The "show variable meanings" link is removed. Placeholders turn from amber to green labels on hover or focus, with one pulse that is off under reduced motion and a touch toggle; geometry stays within 1px. Thirteen new bilingual scenarios bring the library to 57 starters. "Use" keeps the footer and buttons. | `pilot-corrections.spec` F03a–d, `ux-pilot.spec`, `test_template_starters.cjs` (5/5) |
| F04 canvases | Inbox light theme: white surfaces, conversation canvas `#EFEAE2`, white incoming bubbles. Pilot canvas `#FFFFFF`. Dark theme unchanged. | `pilot-corrections.spec` F04/F05 light and dark; axe `qa:a11y` inbox and workflows 24/24 |
| F05 Tajawal | Self-hosted Tajawal 400/500/700 (OFL, `static/labbily/fonts/`) for Arabic on the pilot pages and the inbox, with Inter for Latin. Marketing keeps IBM Plex. | Computed font family and `document.fonts.check` in `pilot-corrections.spec` and `ux-pilot.spec` |

### Checks run
- **LTEES gate `pilot-corrections-gate` at `e76ec2b`:** passed. Node 8/8; Chromium browser 239 passed, 1 skipped. This was a static-only change, so no Python suites were selected.
- **LTEES `pilot-corrections-specfix` at `5ae11c1`:** passed (15 browser tests). The spec fixes were repeated 6/6 on WebKit mobile.
- **CI at `5ae11c1`:**
  - run 48554498854 "Labbily checks": green, all 9 checks, three engines;
  - Visual evidence 48554498809: green.
  - Run 48550288722 at `e76ec2b` had failed on two spec synchronisation issues: a sector menu hidden on narrow screens, and a library reload race. Both are fixed in `5ae11c1`.
- **Preview at `5ae11c1`:**
  - health 200 with a database transaction;
  - organization API 401 when signed out;
  - asset hashes equal local (workspace-controls, components, template-library, workspace-settings, studio-directory);
  - flags and Tajawal fonts served;
  - no runtime errors from this deployment.

### Remaining issues
- **Phone country is not stored.** A +1, +7 or +44 number whose organization country differs reloads as the main country for that code (US, RU, GB).
- **Touch toggle test skipped on Firefox.** Playwright's Firefox has no touch emulation; Chromium and WebKit run the test.
- **Signed-in Preview journeys are not walked** (Vercel SSO and staging login). They remain the owner's acceptance.
- **No migration:** staging stays at v35.

State: PILOT_AWAITING_OWNER_APPROVAL. `ROLLOUT.md` not read; P11 not started.
