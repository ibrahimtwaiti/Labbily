# Provider dashboard (home) — design

Date: 2026-12-18 · Owner approval: layout mockup approved in session ("نعم موافق").
Reference: 21st.dev "Admin Dashboard Cards" (structure only; Labbily tokens, fonts and colours kept).

## Intent
The Labbily service provider opens the console and needs to know, in one screen, what needs action now,
how the platform is trending, and which companies to look at. Today the overview is three counters and
eight link cards with no trend or attention signal.

## Goals
- Attention strip: broken channels, failed queue work, pending registrations + open support, paused subscriptions; each links to its page.
- Four KPI cards with icon, value, change against the previous period, and a sparkline: active companies, new companies, messages, AI cost.
- Period switch: 7 / 30 / 90 days (default 30).
- Message trend chart (current vs previous period) and a ring of companies by subscription state.
- Compact companies table ordered by last activity (status, channels, plan, last activity, open link) and an operations-health card.
- Side menu for the provider in four labelled groups: Companies; Channels & integrations; Billing; Operations & audit.

## Non-goals
- Inner pages (companies, operations, plans) — later, one at a time.
- Revenue: there is no paid billing yet (subscriptions are `trial`/`paused` sandbox), so no revenue figure is invented.
- No charting library, no new dependencies.

## Anti-goals
- Any tenant data reachable by a non-provider; any payload or secret in the response.
- Numbers that are made up or not derivable from stored data.

## Constraints
- Vanilla JS SPA, CSP (no inline style attributes; SVG attributes are fine), AR/EN via `sv()`, RTL/LTR, dark theme, reduced motion.
- SQLite and PostgreSQL: no dialect-specific date functions; bucket by integer division (`created_at/86400`) for epoch columns and `substr(created_at,1,10)` for ISO text. Days are UTC.

## Approaches
1. **One provider-only aggregation endpoint `GET /api/admin/dashboard?days=N` + rebuilt `providerOverview`** (chosen):
   one round trip, SQL aggregates only, testable server-side.
2. Compose the home from existing endpoints (`/admin/tenants`, `/admin/operations`, `/admin/commerce`) in the browser:
   no trends possible without new data, several round trips, raw rows sent to the browser.
3. Client-side charts with a library: adds a dependency and CSP surface for a handful of sparklines.

## Data (all provider-only, aggregates only)
- Companies: `tenants` (status setup/active/suspended, created_at ISO). Active value = status active; series = cumulative total per day.
- New companies: daily count of `tenants.created_at`; previous = count in the previous period.
- Messages: `service_messages` (created_at epoch seconds, direction in/out; notes excluded).
- AI cost: `agent_meter.estimated_usd` summed per day; top company by cost in the period.
- Subscription ring: tenants grouped as trial / paused / none / suspended (suspended wins).
- Attention: `service_accounts.state='reauthorize'`; queue items needing review from `platform_queue_counts`
  (states dead, failed, unknown, blocked, blocked_hold, rejected); `service_registrations.status='pending'`;
  `support_tickets.status IN ('open','in_progress')`; `service_subscriptions.status='paused'`.
- Companies table: top 8 by last message activity, then newest.

## Left to the builder
Icon choice from the existing icon set, exact spacing, empty states copy (via ux-copy rules).
