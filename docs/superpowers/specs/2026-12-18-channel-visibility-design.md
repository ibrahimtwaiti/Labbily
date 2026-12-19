# Channel visibility, channels directory and simulated connect flow — design

Approved by the owner on 2026-12-18 (P13 owner review feedback). Mockup: `2026-12-18-channels-mockup.html` in this folder.

## Intent
The service provider decides which channel provider each company sees, so companies are not shown duplicate WhatsApp/Instagram/Messenger entries. The channels screen and the simulated connect flow must look modern and branded instead of a plain card grid and a dropdown wizard.

## Goals
1. **Provider visibility (provider console).** Two rows, Meta direct and Zernio, each `all` / `selected` (company picker) / `none`. Enforced on the server, not only hidden in the UI.
   - Meta hidden for a company: no new Meta connection (UI options hidden, connect/setup endpoints refuse). Existing Meta accounts keep receiving and replying and stay listed. (Owner choice (a).)
   - Zernio shown for a company: equivalent to today's per-company `channel_profiles.enabled`; Zernio remains simulation-only (`simulation.allowed()`), so "all" never means live.
2. **Channels screen (company).** Fan of channel cards at the top (21st "Integrations Fan Cards" reference), official colour logos (21st/svgl), WhatsApp centred; status dot; click opens that channel's connect flow. Below: title, three summary pills (connected / needs attention / available), filter tabs + search, then one framed list of rows grouped by Messaging, Reviews, Site tools, Integrations. Each channel appears once with provider chips (Meta direct, Zernio), state and one action.
3. **Connect flow (simulation).** Three steps with a progress bar: destination (choice cards instead of a dropdown, short "how it works" note), consent (Labbily mark ↔ channel logo bridge, permission table, Back / Decline / Allow), success (check, linked account, Open inbox / Manage). Errors and declines stay in the panel.

## Non-goals / anti-goals
- No live provider connection, sends, charges, production change, merge or deploy.
- No removal or disabling of existing Meta accounts or data.
- No new DB migration (preview DB stays at v48): visibility lives in the existing platform configuration store.
- Not a cosmetic reskin of the old grid: markup is rebuilt and old card-grid CSS for this screen removed (P8 amendment 1).
- Do not weaken P13 tests; update selectors/expectations to the new structure and keep behaviour assertions.

## Constraints
- Vanilla JS static SPA, CSP (no inline style attributes), RTL/LTR, dark mode, reduced motion (fan cards straight, no rotation), mobile (fan becomes horizontal scroller), keyboard (cards are buttons, Escape returns focus).
- Brand marks come from `channelRegistry`/`channelBadge()` in `ui-components.js`; extend it with colour logos and add telegram, x, googlebusiness.
- Single writer on this session branch; P13 evidence and checkpoints untouched.

## Approaches
- **A. Platform config keys + server guard + rebuild of existing files (chosen).** Store `META_VISIBILITY`/`META_VISIBLE_TENANTS` and `ZERNIO_VISIBILITY`/`ZERNIO_VISIBLE_TENANTS` with existing settings; one helper decides per tenant; directory/connect endpoints consult it. No migration, minimal surface.
- B. New table per tenant/provider: cleaner querying but needs v49 migration and another owner-approved hosted migration.
- C. UI-only hiding: cheapest but not enforced; rejected (security, owner asked to prevent new connections).

## Left to the builder
Exact key names, endpoint shapes, how the Zernio "all" mode composes with per-company `channel_profiles` (rule: visible if mode=all, or mode=selected and listed, or legacy per-company toggle on), copy wording in both languages, motion timings within the existing motion tokens.
