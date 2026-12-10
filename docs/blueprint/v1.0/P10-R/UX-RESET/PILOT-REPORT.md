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
