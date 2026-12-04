# ADR-001 — Multi-organization membership

- **Status:** Accepted by the owner (2026-12-04). Implemented on `docs/blueprint-v1.0` (migration 024, schema v23).
- **Context:** Blueprint D1, which blocked WS-05 (organization switch) and the WS-01 switcher. Before this change `users.email` was globally unique and each user row belonged to exactly one tenant, so a person could not join a second organization. Invitations to registered emails were refused with 409, which also told the inviting admin that the email was registered.

## Decision
1. **Identity = person.** A new `identities` table holds `email` (unique), `name`, `password_hash` and `last_tenant_id`. Login, password change, password reset and the CLI reset all act on the identity.
2. **`users` row = membership.** Each row is one identity's membership in one organization, with its own `id`, `role` and `active` flag, and `identity_id` points to the person. Uniqueness is now `(identity_id, tenant_id)` and `(tenant_id, email)`; email is no longer globally unique on `users`. A provider identity has a single row with `tenant_id IS NULL`, and provider identities never join a customer organization.
3. **Why not a separate membership table?** About 60 tenant-scoped queries across more than 20 modules join `users` with `tenant_id` and `role`. Keeping the membership in the same row means none of those queries had to change, and a membership id can never span two organizations. Isolation therefore depends on the code that already existed and was already tested, not on a new filter added to every query.
4. **A session is bound to one membership.** `POST /api/auth/switch-workspace {tenant_id}`:
   - checks that the identity has an active membership in an organization that is not suspended (anything else returns a uniform 404);
   - deletes the current session and issues a new token and CSRF value bound to the target membership, keeping the original `issued_at` and `expires_at` so a switch never extends a session;
   - records `last_tenant_id` and writes an audit entry in both organizations.

   `GET /api/v2/workspace/memberships` lists the identity's active memberships.
5. **Client isolation.**
   - The switch goes through the existing `/auth/*` path in `api()`. That path calls `clearWorkspaceIdentity()`, which clears the read cache, aborts reads, closes streams and drops drafts through `labbily:identitychange`, and broadcasts `identity` to other tabs, which then reload.
   - The cache scope key already includes `tenant_id`, `id` and `role`. After switching, the page loads `/app` again.
6. **Invitations to registered emails.**
   - Creating an invitation answers the same way whether or not the email is registered, so the inviting admin learns nothing.
   - Only the holder of the one-time link sees `account: existing|new`. An email with an active account must confirm that account's password; a wrong password returns 403 and attaches nothing.
   - An email with no active membership, such as an unverified signup, is proven by the link itself and sets the password, which is equivalent to a reset.
7. **Direct creation** (`POST /api/team` with a password) never links an existing person. A registered email returns `409 email_requires_invitation`. This is limited to 30 attempts per tenant per hour and is the one remaining disclosure, available only to tenant admins (see Risks).
8. **Deletion.**
   - Deleting a user's data retires only that membership: the row is anonymized and moved to a tombstone identity.
   - The person's identity is removed when no membership remains.
   - A tenant purge prunes identities that are left with no memberships.

## Migration (024)
- **PostgreSQL:**
  1. Drop the single-column unique constraint on `users.email`, found by catalog lookup.
  2. Add `identity_id`.
  3. Copy each user into `identities` with `id = users.id`, the same email and the same password hash.
  4. Add the unique indexes, set `NOT NULL` and add the foreign key.
- **SQLite:** rebuild `users` with the same columns and checks plus `identity_id`; ids are unchanged, so every reference stays valid. Integrity is checked before commit, and the migration rolls back if the check fails.
- **Additive and repeatable.** No rows are deleted. The old `users.password_hash` copies stay for rollback compatibility and are cleared for an identity on its next password change or reset.
- **Production:** run the operator migrations 022, 023 and 024 (`labbily.cli init` with the unpooled URL) **before** deploying the code. The schema gate requires v23. This needs owner approval and has not been run.

## Security tests
- **Unit (`tests/test_memberships.py`, `test_workspace_members.py`):**
  - inviting a registered vs a new email gives the same response;
  - a wrong-password accept attaches nothing;
  - roles are independent per organization;
  - switch isolation: data, team list, a new CSRF value, the old token rejected, the old CSRF value rejected, and session lifetime not extended;
  - switching to a foreign, unknown, deactivated or suspended organization, or as provider, returns 404;
  - a password change revokes the sessions of every membership;
  - a provider identity cannot join an organization;
  - direct creation does not link an existing person;
  - retiring a membership keeps the other memberships, and orphaned identities are pruned;
  - a password reset is filed once per identity;
  - the SQLite upgrade preserves ids, passwords, sessions and foreign keys, and can be repeated.
- **PostgreSQL:**
  - concurrent invitations from two organizations to one new email produce exactly one identity;
  - a separate upgrade script, run on a disposable database at v22 with existing rows, produced identities equal to the users, `identity_id NOT NULL` and rejection of duplicate memberships.
- **Browser (`organizations.spec.cjs`):**
  - an existing account accepts with its password, and a wrong password is shown as incorrect;
  - the switcher lists both organizations in Arabic and English;
  - switching changes the organization and role, and another open tab reloads.

## Risks and follow-ups
- Direct creation can still reveal that an email is registered to a tenant admin; it is rate limited. Disabling direct creation in favour of invitations only is an owner product decision.
- WS-05 per-organization preferences beyond the existing organization settings are unchanged.
- Realtime streams reconnect only after the page loads again; there is no live migration of streams across organizations, by design.
