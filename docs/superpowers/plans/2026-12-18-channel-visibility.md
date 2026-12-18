# Channel visibility and channels redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the service provider choose, per company, whether Meta direct and Zernio channel options are shown, and rebuild the company channels screen (fan + unified rows) and the simulated connect flow (destination cards → consent → success).

**Architecture:** One backend module `labbily/channel_visibility.py` reads/writes four platform settings in the existing encrypted `provider_configuration` store and guards the tenant-side Meta connect endpoints. Zernio keeps `channel_profiles.enabled` as its per-company truth; a provider save synchronises those rows, and mode `all` enables new companies lazily. Frontend: a new `channel-catalog.js` holds pure renderers (logos, fan, rows); `channel-directory.js` composes them and keeps all existing handlers; the provider console gets a visibility card.

**Tech Stack:** FastAPI + SQLite/PostgreSQL, vanilla JS static SPA, CSS in `workspace.css`, unittest, Playwright Test (chromium/firefox/webkit).

**Spec:** `docs/superpowers/specs/2026-12-18-channel-visibility-design.md` (mockup alongside).

## Global Constraints
- Hiding Meta blocks only new Meta connections; existing Meta accounts keep receiving/replying and stay listed (owner choice (a)).
- Zernio remains simulation-only (`simulation.allowed()`); no live provider call, send, charge, production change, merge or deploy.
- No DB migration (preview DB stays v48).
- Settings keys: `LABBILY_META_VISIBILITY`, `LABBILY_META_VISIBLE_TENANTS`, `LABBILY_ZERNIO_VISIBILITY`, `LABBILY_ZERNIO_VISIBLE_TENANTS`; mode values exactly `all`, `selected`, `none`; default Meta `all`, Zernio `selected` (today's behaviour).
- CSP: no inline `style=`; per-item values via data attributes. Arabic and English copy via `sv(ar,en)`. RTL/LTR, dark theme, `prefers-reduced-motion` (fan cards straight, no rotation/transition), 390px (fan becomes a horizontal scroller), keyboard (fan cards are buttons, Escape returns focus).
- Old card-grid markup/CSS for this screen removed, not restyled (P8 amendment 1). Tests updated to the new structure without weakening behaviour assertions; visual baselines refreshed only for this intended change, with before/after screenshots.

## Review Focus
1. Meta hidden + company already has a Meta WhatsApp account → inbox keeps working; row shows "Accounts · n", no setup action; `POST /api/v2/meta/whatsapp/start` returns 403 `meta_hidden`. (Task 1, Task 3)
2. Mode `selected` with an empty company list → nobody sees the provider; saving `selected` with an unknown tenant id → 422. (Task 1)
3. Zernio `all` then a new company is created → its admin sees the Zernio rows without a provider action. (Task 2)
4. Provider pauses one company via the legacy per-workspace toggle while Zernio is `all` → that company is hidden and mode becomes `selected`. (Task 2)
5. Both providers hidden for a company → fan shows only channels that still have a linked account; page never renders an empty fan frame. (Task 3)

---

### Task 1: Visibility settings, provider API and Meta guard

**Files:**
- Create: `labbily/channel_visibility.py`
- Modify: `labbily/provider_console.py` (two routes), `labbily/meta_onboarding.py`, `labbily/meta_pages.py`, `labbily/service_oauth.py`, `labbily/service_api.py` (`create_account`)
- Test: `tests/test_channel_visibility.py`

**Interfaces:**
- Produces: `MODES=('all','selected','none')`; `meta_visible(tenant_id:str)->bool`; `require_meta(tenant_id:str)->None` (raises `HTTPException(403,'meta_hidden')`); `settings(db)->dict` returning `{'meta':{'mode':str,'tenants':[str]}, 'zernio':{'mode':str,'tenants':[str],'available':bool}}`; `save(db, actor, data:dict)->dict` (same shape).
- Routes: `GET /api/admin/channel-visibility`, `PUT /api/admin/channel-visibility` body `{'meta':{'mode','tenants'}, 'zernio':{'mode','tenants'}}` (either key optional), provider only, audited `provider.channel_visibility`.

- [ ] Step 1: failing tests: default `meta_visible('a')` true; after PUT meta `selected`/`['b']` → tenant a `POST /api/v2/meta/whatsapp/start`, `/api/v2/meta/pages/start`, `/api/v2/meta/instagram/start` and `POST /api/v2/accounts` with channel whatsapp return 403 `meta_hidden`, tenant b not 403-meta_hidden; existing account of tenant a still listed by `GET /api/v2/accounts` and `meta.visible` is false there; `none` hides both; invalid mode or unknown tenant → 422; non-provider → 403; empty `selected` list accepted and hides everyone.
- [ ] Step 2: run `python -m pytest tests/test_channel_visibility.py -q` → FAIL (module missing).
- [ ] Step 3: implement module; store values encrypted exactly like `provider_console.configure` does (`cipher().encrypt`, upsert into `provider_configuration`); tenant list comma-joined, validated against `tenants.id`. Insert `require_meta(u['tenant_id'])` first in the Meta start/exchange/connect/complete endpoints and in `create_account` when channel ∈ {whatsapp,instagram,messenger}. Reauthorisation of an existing account (`/accounts/{ident}/oauth/start|refresh`) is not guarded. Add `'meta':{'visible':meta_visible(tid)}` to the accounts response.
- [ ] Step 4: rerun → PASS; also `tests/test_meta_onboarding.py tests/test_meta_pages.py tests/test_provider_console.py tests/test_channel_cards.py`.
- [ ] Step 5: commit.

### Task 2: Zernio visibility synchronisation

**Files:** Modify `labbily/channel_visibility.py`, `labbily/zernio.py` (`configure`, new `ensure_enabled`), `labbily/zernio_connect.py` (`directory`, `profile`). Test: `tests/test_channel_visibility.py`.

**Interfaces:**
- Produces: `zernio.ensure_enabled(db, tenant_id:str)->bool` (inserts/enables the `channel_profiles` row when mode is `all` and simulation allowed; returns enabled).
- Consumes: Task 1 `save`.

- [ ] Step 1: failing tests (with `LABBILY_LOCAL_ONLY=1`): PUT zernio `all` → `GET /api/v2/accounts` for tenants a and b has `simulation`; a tenant created afterwards also gets it; PUT `selected` `['a']` → b has no `simulation` and b's phone links are `paused`; legacy `PUT /api/admin/workspaces/b/zernio {enabled:false}` while `all` → mode reads `selected` without b; without simulation allowed, PUT zernio → 403 `simulation_only` and GET reports `available:false`.
- [ ] Step 2: run → FAIL.
- [ ] Step 3: implement: `save` applies the Zernio part by setting `channel_profiles.enabled` for every tenant (reusing the SQL in `configure`, pausing phone links when disabling, one audit per changed tenant); `settings` derives Zernio tenants from enabled rows; `directory`/`profile` call `ensure_enabled` before their SELECT; `configure` disabling while mode `all` writes mode `selected`.
- [ ] Step 4: rerun + `tests/test_zernio_connect.py tests/test_zernio_gateway.py tests/test_preview_simulation.py` → PASS.
- [ ] Step 5: commit.

### Task 3: Channels screen — logos, fan and unified rows

**Files:**
- Create: `labbily/static/channel-catalog.js`
- Modify: `labbily/static/route-loader.js` (add `'channel-catalog'` before `'channel-directory'`), `labbily/static/channel-directory.js` (lines building cards/groups/simulation tiles, search, `showApps`), `labbily/static/workspace.css` (replace the `.app-groups…app-card-foot` block), `labbily/static/en.js`/i18n only if new keys are required.
- Test: `tests/browser/channel-cards.spec.cjs`, and selector updates in `service.spec.cjs`, `studio-operations.spec.cjs`, `account-profile.spec.cjs`, `p13-operator.spec.cjs`.

**Interfaces:**
- Produces (globals in `channel-catalog.js`): `channelLogo(key:string)->string` (colour SVG from 21st/svgl for whatsapp, instagram, messenger, telegram, x, tiktok, googlebusiness, snapchat, webchat; `aria-hidden`); `channelFan(items:[{key,title,state,stateLabel}])->HTMLElement` (`<div class="channel-fan" role="group">` of `<button class="fan-card" data-fan="key" data-i="-3..3">`); `catalogRow({app,logo,title,text,state:[code,label,tone],providers:[{id:'meta'|'zernio',label,action}],actions})->string` (`<article class="app-row" data-app data-state>`).
- Kept hooks: `data-app`, `data-state`, `.status`, `[data-connect]`, `[data-simulate]`, `[data-linked]`, `[data-usage-open]`, `[data-gcal-toggle]`, `#wa-widget-builder`, `#wa-link-tool`, `#app-search` in `.channel-apps header`, `section[aria-labelledby=apps-<group>]`, existing button labels.

Rules: one row per channel key (order whatsapp, instagram, messenger, telegram, x, tiktok, snapchat, then reviews: googlebusiness); provider chips = Meta (if `meta.visible` or the channel has Meta accounts) and Zernio (if `simulation.channels` contains it). Primary action: provider with a linked account, else Meta if visible, else Zernio; Meta hidden + Meta accounts → only "Accounts · n". Groups: Messaging, Reviews, Site tools, Integrations; tabs filter groups; search filters rows. Fan: up to 7 channels that have a provider or a linked account, WhatsApp at index 0, alternate sides; click = row primary action; hidden when empty. Summary pills: connected / needs attention / available counts. Usage button moves to the toolbar.

- [ ] Step 1: rewrite `channel-cards.spec.cjs` cases to the row structure (same states and labels, logo inside `.app-row .channel-logo`, no clipping, search narrows rows and groups, axe on `.app-groups`) and add: fan has a WhatsApp button at `data-i="0"` whose click opens the same panel as the row; with `meta.visible=false` (route mock) Instagram/Messenger rows have no `[data-connect]` and WhatsApp shows `[data-linked]`; reduced motion → `.fan-card` computed `transform` has no rotation; 390px no horizontal page overflow.
- [ ] Step 2: `npx playwright test tests/browser/channel-cards.spec.cjs --project=chromium-desktop --trace off` → FAIL.
- [ ] Step 3: implement renderers, composition and CSS (old card CSS removed; fan uses motion tokens; `@media (prefers-reduced-motion:reduce)` and `max-width:760px` rules).
- [ ] Step 4: rerun on chromium, firefox-tablet, webkit-mobile + the four updated specs → PASS.
- [ ] Step 5: commit.

### Task 4: Simulated connect flow

**Files:** Modify `labbily/static/channel-directory.js` (`simulatedConnector` render steps 0–2), `labbily/static/workspace-controls.css` (`.connection-steps` → progress bar + new `.connect-*` rules). Test: `tests/browser/p13-connect.spec.cjs` (+ `p13-workspace`, `p13-phone`, `p13-baseline` if they touch step 0).

**Interfaces:** Consumes `channelLogo` (Task 3). Keeps `[data-steps]` (now a 3-segment progress bar with `aria-current="step"` on the active item and visually-hidden labels), `[data-stage]`, `[data-progress]`, `[data-choice=start|back|deny|allow|sandbox|simulate]`, `[data-nav]`.

- [ ] Step 1: update `p13-connect.spec.cjs`: destination is a radio group (`getByRole('radio',{name:'Shared inbox'|'صندوق الوارد المشترك'})`); Continue without a choice → alert and focus on the first radio; after Back the same radio is checked; consent step shows `.connect-bridge` with Labbily mark and the X logo and a permissions table; Allow → success panel heading contains the account label and a button "Open inbox" linking to `/app/inbox`.
- [ ] Step 2: run on chromium → FAIL.
- [ ] Step 3: implement: step 0 radio cards (`name=team`, values `all` + team ids) + `details` "How does this work?" kept; step 1 bridge + permission rows per channel (private messages, public replies with confirmation, posting not requested, destination); step 2 keeps every existing panel (sandbox, phone, transfer, reviews, history) and prepends a success header only on the render that follows Allow.
- [ ] Step 4: run `p13-connect p13-workspace p13-phone p13-baseline p13-social p13-reviews p13-tiktok p13-transfer p13-usage` on the three projects → PASS.
- [ ] Step 5: commit.

### Task 5: Provider console visibility card

**Files:** Modify `labbily/static/provider-console.js` (`renderProviderIntegrations`), `labbily/static/service.css` or `workspace.css` (`.visibility-*`). Test: `tests/browser/provider-visibility.spec.cjs` (new).

**Interfaces:** Consumes Task 1/2 routes. Uses `viewSwitch` for the three modes and a checkbox list with search for companies.

- [ ] Step 1: failing test: provider opens `/provider/integrations`, card "Channel visibility" shows rows Meta direct and Zernio with logos; choose Meta → "Selected companies" → tick "Service QA" → Save → toast; reload shows the same; company admin then sees no Meta setup action; Zernio row disabled with a note when simulation is not allowed (route mock `available:false`).
- [ ] Step 2: run → FAIL.
- [ ] Step 3: implement card above the KPIs; Save sends only changed providers; errors via `serviceError`.
- [ ] Step 4: run on three projects → PASS.
- [ ] Step 5: commit.

### Task 6: Gate, evidence and handover

- [ ] Run Python: `python -m pytest tests -q -x` (or the repo's unittest runner) — all pass.
- [ ] Run `npm run qa:a11y` and `npm run qa:visual`; refresh only channels/provider baselines with `npm run qa:visual:baseline` after checking the diff is this redesign; save before/after AR/EN 1440/390 shots to `qa-reports/`.
- [ ] `/simplify` on the diff, `/security-review` (provider route, tenant guard), rerun affected tests.
- [ ] Add a row to `docs/blueprint/v1.0/p8/EVALUATION.md` and a dated section at the top of `docs/blueprint/v1.0/STATE.md` (P13 owner-review feedback; Preview not updated).
- [ ] Commit and `git push -u origin ccr-57f14b11-ulx8mw`; check CI.
