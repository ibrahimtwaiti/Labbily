# P10-R R4 — Lead Forms

Owner feedback 2: a separate "Lead forms" page under **Settings → Contacts**, built in a five-step wizard. The Meta catalogue, lead ads and ad reports page left the workspace rail. It is now **Settings → Integrations and developers → Meta catalogue and ads**. The route, tables, webhooks and credentials behind it are unchanged.

## What was built
| Part | Where |
|---|---|
| Schema (additive, version 34) | `migrations/035_lead_forms.sql`: `lead_forms`, `lead_form_versions`, `lead_form_submissions` |
| Admin API (`settings` permission, tenant from session) | `labbily/lead_forms.py`: `/api/v2/lead-forms[/{id}[/activate, pause, rotate, secret, sample]]` |
| Public ingestion (write-only) | `POST /api/public/lead-forms/{key}`, `OPTIONS` for CORS |
| Wizard and list | `labbily/static/lead-forms.js` (lazy chunk), styles in `workspace.css` |
| Tests | `tests/test_lead_forms.py` (8), `test_postgres.py` concurrency, `tests/browser/lead-forms.spec.cjs` (journey, rail move, fit + axe at 390/1440 in ar/en) |

## The five steps
Every step is saved to the server with its number, so a reload or a later visit resumes the form at the right step (`?section=lead-forms&form=…&step=…`).
1. **Settings.** Name, existing-contact policy (fill empty fields by default; leave unchanged; replace), allowed https sites, source, tags, and "signed server requests only".
2. **Integration.** The ingestion URL (copy, replace), the HTML form snippet with a honeypot, JavaScript `fetch`, and Zapier/Make instructions with the server credential. A sample can be received and checked again or cleared.
3. **Field mapping.** Incoming field to name, phone, email, stage, tags or a custom field, with "required" and the unmapped-field policy. Phone is the identity and must be mapped and required.
4. **Answer mapping.** Incoming answers to contact stages, with a default and an unknown-answer policy.
5. **Review.** All problems from every step, the transformed sample, the latest submissions, and Activate. Activate stays disabled while any problem remains, and the server refuses invalid configs (`422 lead_form_invalid`).

## Security model
- **Tenant:** taken from the form record selected by the unguessable URL key. A client never sends a tenant. Admin routes use `get(db,'lead_forms',id,u)`, so another tenant's form is a 404.
- **Authentication:** an allowed `Origin` only scopes browser CORS; it is not a credential. Server-to-server posts must carry the form credential. That is either `Authorization: Bearer lfsec_…` or an HMAC `X-Labbily-Signature: v1=…` over `timestamp.body` with a 5-minute window. Both are compared in constant time. A request with no `Origin` and no credential is refused (401). "Signed only" turns browser posts off.
- **Revocation:** replacing the URL stops the old key at once. Issuing a credential revokes the previous one. The credential is sealed with the existing Fernet key and shown once. Pausing returns 404.
- **Limits:**
  - body ≤ 16 KB;
  - ≤ 52 fields;
  - field names `[A-Za-z0-9_.-[] ]{1,64}`;
  - values ≤ 2000 characters;
  - no nested objects;
  - JSON, urlencoded or text/plain only;
  - 30 requests per 10 minutes per client address and form;
  - 3000 requests per hour per form;
  - a honeypot `_gotcha` field.
- **Idempotency and deduplication:**
  - An `Idempotency-Key` header (or `_id` field) wins; otherwise a digest of the canonical payload is used. `UNIQUE(form_id,dedup_key)` makes a retry a `200 duplicate`.
  - The contact is `INSERT … ON CONFLICT(tenant_id,phone) DO NOTHING`.
  - `contact.created` and "Contact created" workflows run only for a contact the submission actually created. They run in the same transaction, through the existing outbox, with source `lead_form`.
- **Sample capture:** while the form is a draft, a delivery is stored only as the wizard's sample. It creates no contact, writes no submission, emits no event and starts no workflow.
- **Data and logs:** submissions keep the outcome, error code, contact link and channel, not the values. Request bodies and credentials are never logged. Error replies are stable codes. The HTML reply is static text under the app CSP.
- **Meta lead ads** stay with the existing Meta integration. The wizard points to it and makes no approval claim.

## Verification (local, this workpack)
| Suite | Result |
|---|---|
| `tests/test_lead_forms.py` | 8/8 |
| PostgreSQL suite (migrations 1–35 on a disposable local PostgreSQL 16) | 29/29, including concurrent deliveries: one contact, one `contact.created` |
| Lead Forms, settings, design, navigation and Meta browser specs | Chromium and WebKit; results are in the R4 gate report |
| Security review of the public path (2026-12-09, by hand against the `/security-review` checklist; the command needs an `origin/HEAD` this clone lacks) | No finding. The tenant comes from the key row. 401 and 404 carry no CORS origin. Credentials are compared in constant time. Body, field-count and nesting limits apply, plus per-client and per-form rates. The dedup claim is held by a unique constraint. Every echoed value is escaped. |
| WebKit `Page crashed` on reload | Engine assertion in Playwright's WebKit when a page reloaded from a `pushState` entry is left. The spec resumes with `goto`, and the class is recorded in QUALITY-AUDIT #18. |
