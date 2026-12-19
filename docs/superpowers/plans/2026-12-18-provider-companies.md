# Provider companies page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Companies list and company page for the provider (P15.3 A).
**Architecture:** New `labbily/provider_companies.py` with two provider-only GET endpoints on the shared `service_api.router`; `providerTenantsView` in `provider-console.js` rewritten to render list or detail; CSS in `service.css` (`.pc-*`).
**Tech stack:** FastAPI, SQLite/PostgreSQL portable SQL, vanilla JS, Playwright.
**Spec:** docs/superpowers/specs/2026-12-18-provider-companies-design.md

## Global constraints
- CSP: no inline `style=`; strings through `sv(ar,en)`; Latin digits (`pdLocale`); RTL/LTR; dark theme; reduced motion.
- Timestamps: tenants/agent_meter ISO text, service_messages epoch seconds, support_tickets ms.
- Provider only; 404 for unknown company; no payloads or secrets.

## Review focus
- Unknown company id → 404, not 500. Admin of tenant A → 403 on both endpoints.
- Company with no subscription, channels, messages or AI rows → zeros and empty lists.
- `estimated_usd` NULL or '' → counted as 0.
- Search with no match → empty state row; tabs keep counts.
- Back link from company page returns to the list without a full reload error.

### Task 1: Endpoints
Files: create `labbily/provider_companies.py`, `tests/test_provider_companies.py`; modify `labbily/main.py` import list; regenerate `docs/openapi.json`.
- `GET /api/admin/companies` → `{summary:{total,active,setup,suspended,attention,new_month}, companies:[{id,name,status,created_at,subscription,plan,channels,users,messages,series(30),ai_cost,last_activity,attention:[codes],support}]}`.
- `GET /api/admin/companies/{tid}` → `{company{id,name,status,created_at,owner}, subscription{status,plan,message_limit}, kpis{messages{value,previous}, open_conversations, ai_cost, ai_runs{used,limit}, seats{used,limit}, month_messages}, channels[{id,channel,label,state,source}], visibility{meta,zernio}, events[{action,created_at,actor_name}]}`.
- Tests: roles 403; empty shapes; seeded aggregates (channels, attention codes, cost NULL/''); 404; detail does not include another tenant's channels; events only provider actions.
- Run: `python -m unittest discover -s tests -p test_provider_companies.py`.

### Task 2: UI
Files: modify `labbily/static/provider-console.js`, `labbily/static/service.css`, `labbily/static/route-loader.js` (tenants route loads channel-catalog), `tests/browser/provider-console.spec.cjs`; create `tests/browser/provider-companies.spec.cjs`.
- List and detail as in the spec; tabs are buttons with `aria-pressed` (list) and a `role=tablist` with `aria-selected` (detail).
- Tests: en/ar list renders summary + tabs + rows, search filters, tab filters, opening a company shows header and tabs, users tab opens members dialog, axe clean, no horizontal scroll.
- Run: Playwright chromium-desktop on provider-companies, provider-console, provider-dashboard, workspace-design.

### Task 3: Records
STATE.md and P15 progress; commit; push.
