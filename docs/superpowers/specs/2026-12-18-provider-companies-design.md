# Provider companies page (P15.3 A): design

Approved by the owner on 2026-12-18 from the mockup "companies list + company page" (sample data, 21st.dev structure references: Orders Table #48046, Tabs with Count Badges #24959, Statistic 2 #30001; structure only, Labbily tokens).

## Intent
The provider manages companies from one page: see every company's state, channels, subscription, users, 30-day messages and AI cost; spot companies that need action; open a company page with everything about it in tabs.

## Goals
- List: four summary cards (all, active, setting up, needs action); tabs with counts (all, active, setting up, needs action, suspended); search by name or ID; plan filter; sort (last activity, messages, AI cost, name, newest). Rows: avatar, name, ID or attention reason, status chip, plan and subscription, channel logos, active users, 30-day messages with a sparkline, 30-day AI cost, last activity. A red edge marks companies that need action.
- Company page (`/provider/tenants?company=<id>`): header (name, status, ID, created, plan, owner) with actions (change status, audit log); four figures (messages 30 days with change, open conversations, AI cost 30 days, users vs seats); tabs: overview, users and roles, channels, subscription and usage, AI, audit.
- "+ Add company" stays (it already exists and works).

## Non-goals
- CSV export (no backend; deferred).
- A new AI dollar limit: AI limits are runs per month (agent policy), so the page shows runs used vs limit and the cost as a figure.
- Any change to tenant-scoped audit visibility.

## Anti-goals
- No message bodies, contact data, tokens or secrets in the new endpoints.
- No cross-tenant leak: the detail endpoint only reads the requested company; non-providers get 403.

## Approaches
1. **Two provider-only aggregate endpoints + one client view (chosen).** `GET /api/admin/companies` (list with per-company aggregates in a few grouped queries) and `GET /api/admin/companies/{id}` (detail). Tabs that already have endpoints (members, billing, agent policy) reuse them. Cheap, testable, matches the dashboard pattern.
2. Client-side joins of existing endpoints (`/admin/tenants` + per-company billing/members): N+1 requests per list load; rejected.
3. Server-rendered page: breaks the SPA pattern; rejected.

## Decisions (builder's calls, recorded)
- Needs action = a channel in `reauthorize`, a paused subscription, or open support tickets.
- Channel source: `provider_id` starting `z:` is Zernio; WhatsApp/Instagram/Messenger otherwise are direct Meta; anything else is "direct".
- Visibility per company: Meta from `channel_visibility.meta_visible`, Zernio from an enabled `channel_profiles` row.
- Events on the company page are the provider's own audit actions on that company (`audit.tenant_id IS NULL AND (entity_id=id OR detail=id)`), the same scope `/api/audit` already gives the provider. Only action, time and actor name are returned.
- Message limit bar shows when the plan has `message_limit > 0`; seats come from the plan snapshot limits over `entitlements.DEFAULT`.
- The old row buttons (Users, Billing, AI limits) move into the company page (users tab, subscription tab, AI tab); existing dialogs and links are reused.
