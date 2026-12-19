# Provider Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the provider overview with an attention strip, KPI sparklines, trend chart, subscription ring, companies table and grouped side menu.
**Architecture:** New `labbily/provider_dashboard.py` exposes `GET /api/admin/dashboard`; `provider-console.js` renders it with inline SVG from a small `provider-charts` helper in the same file.
**Tech Stack:** FastAPI, SQLite/PostgreSQL, vanilla JS, Playwright Test.
**Spec:** docs/superpowers/specs/2026-12-18-provider-dashboard-design.md

## Global Constraints
- Provider only (`provider(u)`), 403 for every other role. Aggregates only; no payloads, emails or secrets.
- `days` ∈ {7,30,90}; anything else → 30.
- No new dependencies; CSP-safe (no `style=` attributes in markup).
- All copy through `sv(ar,en)`.

## Review Focus
- Empty platform (no tenants/messages): every series is all zeros of length `days`, no division by zero in deltas.
- `estimated_usd` NULL or '' rows do not break the cost sum (PostgreSQL cast).
- RTL: charts keep time flowing left→right (`dir=ltr` on SVG).
- Non-provider roles cannot read the endpoint.
- Narrow screens: KPI grid and tables collapse without horizontal page scroll.

### Task 1: Aggregation endpoint
**Files:** Create `labbily/provider_dashboard.py`; register import where provider_console is imported; Test `tests/test_provider_dashboard.py`.
**Produces:** `GET /api/admin/dashboard?days=30` →
`{period:{days,start,end}, kpis:{companies:{value,previous,total,series}, new_companies:{value,previous,series}, messages:{value,previous,series}, ai_cost:{value,previous,series,top:{id,name}|null}}, trend:{inbound,outbound,previous}, subscriptions:{trial,paused,none,suspended}, attention:{channels:{count,tenants}, failures:{count}, registrations:{count}, support:{count}, paused:{count,tenants}}, companies:[{id,name,status,subscription,plan,channels,last_activity}], operations:[{queue,state,count}]}`
- [ ] Tests: provider-only (403 for admin/sales/reader), empty-shape lengths, counts from seeded rows (tenant created today, messages in/out, meter cost incl. NULL, reauthorize account, pending registration, open ticket, paused subscription, dead event), days clamp, no payload text in response.
- [ ] Run RED, implement, run GREEN, regenerate OpenAPI, commit.

### Task 2: Grouped provider menu
**Files:** `labbily/static/app.js` (`navigationGroups` provider sections). Test: extend `tests/browser/provider-dashboard.spec.cjs`.
- [ ] Sections: `['', ['overview']]`, Companies `['tenants','requests','support','projects']`, Channels & integrations `['integrations','metadata','agentpolicy']`, Billing `['commerce']`, Operations & audit `['operations','privacyops','audit','content']`.

### Task 3: Dashboard UI
**Files:** `labbily/static/provider-console.js` (`providerOverview`), `labbily/static/service.css`; Test `tests/browser/provider-dashboard.spec.cjs`.
- [ ] Browser tests: attention strip links, four KPI cards with sparkline SVG, period switch refetches with `days=7`, companies table rows link to tenants page, axe clean, 390px no horizontal scroll, Arabic + English.
- [ ] Implement, screenshot desktop/mobile/dark, commit.

### Task 4: Gate
- [ ] Affected Python + Playwright suites, `/simplify`, STATE.md note, push.
