# P15.3 B step 2: provider subscriptions table and change-plan dialog

Date: 2026-12-19. Status: built, owner review. Approved mockup: subscriptions table plus change-plan dialog with a billing cycle choice (owner "نعم").

## Intent
The provider needs to see, in one place, which plan every company is on, how close each company is to its limits, and to change a plan safely. Sandbox only: no gateway, no charge, no tax invoice.

## What was built
- **Subscriptions tab** on "Plans and subscriptions": one row per company with plan, sandbox price and cycle, status, meters for messages this month, seats and channels, last change, and a "Change plan" / "Assign plan" button. Meters are amber from 80% and red at the limit. "Older version" shows when the company's frozen plan snapshot differs from the current plan on the fields that matter (`VERSION_FIELDS`).
- **Filters**: all, trial, paused, near limits, no plan; search by name or ID; plan filter. Clicking a company name opens its existing sandbox billing section below the table.
- **Change-plan dialog**: plan options with a "Current" badge, a comparison table (used now, current limit, new limit, result), billing cycle (yearly only when the plan has a yearly price), status after the change, and the new sandbox price. The submit is disabled while seats, channels or Meta accounts exceed the new plan; messages over the limit show "Stops at the limit", matching the server (`plan_below_current_usage` is raised only for the blocking counts).
- **API**: `GET /api/admin/commerce/subscriptions` (provider only) uses grouped queries for every count, so the page costs a fixed number of queries. `PUT /api/admin/commerce/subscriptions/{tenant}` accepts `billing_cycle` (`monthly`/`yearly`, default monthly) and refuses yearly without a yearly price (422 `yearly_price_missing`).
- **Data**: migration `051_subscription_terms.sql` (version 50) adds `service_subscription_terms(tenant_id, billing_cycle)`. A separate table because code and tests insert into `service_subscriptions` positionally. It is deleted with the tenant (`privacy.py`).

## Approaches considered
1. Column on `service_subscriptions`: simplest read, but breaks positional inserts. Rejected.
2. **Separate terms table** (chosen): additive, no change to existing writes.
3. Cycle inside the frozen snapshot JSON: hides a provider choice inside a copy of the plan. Rejected.

## Builder calls
- The open tab is remembered across the re-render that follows a saved dialog.
- The removed "Assign plan" header button is replaced by the per-row button; companies without a plan show "Assign plan".
- The workspace billing details stay below the table instead of becoming a separate page.

## Tests
`tests/test_subscriptions_table.py`, `tests/test_postgres.py::test_p15_subscriptions_table_on_postgresql`, `tests/browser/subscriptions.spec.cjs` (flow, blocked state, yearly, filters, axe ar/en, page width), `tests/browser/commerce.spec.cjs` updated.

## Deploy note
Migration 051 must be applied by the operator on production before this code ships.
