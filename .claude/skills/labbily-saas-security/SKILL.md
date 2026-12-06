---
name: labbily-saas-security
description: Multi-tenant SaaS security checks for Labbily (tenant isolation, RBAC, IDOR, XSS, SSRF, CSRF, CSP, uploads, rich text, public widget endpoints, visitor privacy, audit logs, safe migrations). Use whenever an endpoint, query, upload, public route, mention, notification, rich-text field or migration is added or changed.
---
# Labbily SaaS security
Rules already exist; apply them, do not invent a parallel mechanism: `AGENTS.md` invariants, `labbily/access_policy.py` (D4 scope rule), `labbily/security.py` (CSRF, rate limits), `labbily/egress.py` (SSRF-safe outbound), `docs/blueprint/v1.0/specs/08-security-performance-design.md`.
Checklist per change:
1. Every query filters by the session's `tenant_id`; object ids from the client are re-checked server-side (IDOR).
2. Role checked on the server for each verb; sales/marketing limits match the role menu.
3. Output escaped (`esc()`); stored HTML sanitized by allowlist; no inline scripts/styles (CSP).
4. Uploads: size, magic-byte type, private storage, signed short-lived URLs.
5. Public endpoints: no tenant id from the client, rate limit, origin allowlist, minimal response, no PII echo.
6. Writes audited (`audit` with outcome); no secrets or PII in logs or Git.
7. Migrations additive and repeatable; PostgreSQL and SQLite.
Prove it with negative tests: two tenants (A cannot read/write B's ids) and at least two roles. Run `/security-review` on the diff for sensitive surfaces.
