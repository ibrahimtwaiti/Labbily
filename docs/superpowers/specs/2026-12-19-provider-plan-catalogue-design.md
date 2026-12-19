# Provider plan catalogue (P15.3 B, step 1 of "plans")

Approved by the owner on 2026-12-19 from the mockup "plans catalogue + plan editor" (sample data). The 21st.dev structure references are [Pricing Plan Toggle](https://21st.dev/@emiralbayrak038/components/pricing-plan-toggle), chosen by the owner, and the owner's "Flexible plans" image. Structure only, Labbily tokens.

## Intent
The provider's billing page was an unstyled table with modal forms. It becomes "Plans and subscriptions", with a plan catalogue that shows each plan the way companies will see it. Sandbox only: no payment collection, no tax invoices.

The owner's approved order for the whole area is:
1. The catalogue (this step).
2. A subscriptions table with a change-plan dialog.
3. Add-on packages.
4. A summary strip.

## Behaviour

**Page layout**
- Tabs: Plans, Subscriptions, Registrations.
- Subscriptions holds the existing "Assign plan" action and the per-workspace billing snapshot, unchanged until step 2. `?workspace=` opens it.
- A sandbox note sits above the tabs.

**Monthly / yearly switch**
- The switch appears only when at least one active plan has a yearly price below its monthly price.
- Its badge reads "Save up to N%", where N is the best saving.

**Plan cards**
- Each card shows:
  - name and description;
  - the number of subscribed companies;
  - the price;
  - four limits: messages, seats, channels, AI agents;
  - the features;
  - Edit and Archive.
- In yearly mode the card shows the yearly price per month, the monthly price struck through, and the amount billed yearly.
- One plan at most is "Most popular". It is a dark, inverted card with a badge.

**Archive and restore**
- Archiving asks for confirmation.
- An archived plan:
  - leaves the public plan list and can no longer be assigned or chosen;
  - keeps its current subscribers, each with its own copy;
  - is listed under "Archived plans" with a Restore button.

**Editor**
- A wide dialog with a live preview of the card.
- Prices are entered in major units. The yearly price per month is optional and may not exceed the monthly price.
- All eight limits are editable.
- Features are entered as chips: at most 12, each 1–80 characters.
- Currency is a choice between Saudi riyal (SAR) and US dollar (USD), added at the owner's request on 2026-12-19. USD prices show as "$". An older plan with another code keeps that code in the list.
- A "Most popular" switch.
- For a plan with subscribers:
  - a warning that saving creates a new version;
  - an optional switch, "Move current companies to the new version".

## Data and API
- Migration `050_plan_catalogue.sql` (schema version 49) adds the table `service_plan_catalogue(plan_id, description, yearly_monthly_minor, features_json, featured)`. A plan without a row reads as empty, so existing plans are unchanged.
- The `Plan` model gains:
  - `description` (≤160 characters);
  - `yearly_monthly_minor` (null or ≤ the monthly price);
  - `features` (≤12 items, each 1–80 characters);
  - `featured`.
- `PATCH` also accepts `migrate_subscribers`.
- New endpoint: `POST /api/admin/commerce/plans/{id}/active {active}`, provider only. Archiving also clears `featured`.
- **Moving subscribers:** the snapshot is refreshed only for companies whose current usage fits the new limits. The others keep their copy (`moved` / `kept` counts). Status never changes.
- `GET /api/admin/commerce` adds a `subscribers` count per plan. `/api/public/plans` adds the catalogue fields but not the counts. Plans are ordered by monthly price.

## Decisions taken by the builder
- **Feature lists:** "Everything in X, plus" is not used. Plans are not guaranteed to be cumulative, so each card lists its own features under "Included features".
- **Visibility:** there is no "visible to new companies" switch in the editor. Archive and Restore on the card do that.
- **Editor preview:** the preview shows the yearly price whenever the plan has a yearly saving.

## Tests
- `tests/test_plan_catalogue.py` (8 tests):
  - fields round trip;
  - defaults;
  - one featured plan;
  - validation;
  - archive keeps subscribers and blocks new assignment;
  - moving subscribers, including companies kept on their copy;
  - companies are refused.
- `tests/test_postgres.py`: `test_p15_plan_catalogue_on_postgresql`.
- `tests/browser/plan-catalogue.spec.cjs`:
  - the editor flow, the yearly switch, archive and restore;
  - axe on the page and the editor in Arabic and English;
  - page width.
- `tests/browser/commerce.spec.cjs`: updated to the new page.
