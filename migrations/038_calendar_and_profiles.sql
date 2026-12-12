-- R11: Google Calendar integration (per organization and per member), member profile fields and conversation
-- availability. Additive only. Every new column has a default that keeps current behaviour, and no existing row
-- changes meaning.
--
-- Tasks imported from a member's Google calendar are private to that member (visibility='private'), and every existing
-- task stays 'shared'. Members accept conversations by default (accepting=1), as routing behaves today.
ALTER TABLE tasks ADD COLUMN visibility TEXT NOT NULL DEFAULT 'shared';
ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN phone_country TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN job_title TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN locale TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN conversation_limit INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN accepting INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN accept_on_login TEXT NOT NULL DEFAULT 'keep';
ALTER TABLE users ADD COLUMN primary_account_id TEXT;
-- Applications an organization has turned on. Turning one on authorizes nobody's external account.
CREATE TABLE tenant_apps (
 tenant_id TEXT NOT NULL REFERENCES tenants(id), app TEXT NOT NULL CHECK(app IN ('google_calendar')),
 enabled INTEGER NOT NULL DEFAULT 0, updated_by TEXT, updated_at BIGINT NOT NULL, PRIMARY KEY(tenant_id,app)
);
-- Single-use OAuth state bound to the session, member and organization, the PKCE verifier is encrypted.
CREATE TABLE calendar_oauth_states (
 state_hash TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id),
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, session_hash TEXT NOT NULL, verifier TEXT NOT NULL,
 return_to TEXT NOT NULL DEFAULT '', expires_at BIGINT NOT NULL, consumed_at BIGINT
);
-- One connection per member of one organization. ciphertext holds the encrypted refresh and access tokens,
-- subject_hash is a digest of the verified Google account id (never the token or the address in clear).
CREATE TABLE calendar_connections (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id),
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, subject_hash TEXT NOT NULL,
 account_hint TEXT NOT NULL DEFAULT '', calendar_id TEXT NOT NULL DEFAULT 'primary', calendar_name TEXT NOT NULL DEFAULT '',
 ciphertext TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'connected' CHECK(status IN ('connected','reauth','error','paused')),
 import_enabled INTEGER NOT NULL DEFAULT 0, export_default INTEGER NOT NULL DEFAULT 0, share_details INTEGER NOT NULL DEFAULT 0,
 sync_token TEXT NOT NULL DEFAULT '', last_sync_at BIGINT, last_error TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0,
 next_sync_at BIGINT NOT NULL DEFAULT 0, requested_at BIGINT, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 UNIQUE(tenant_id,user_id)
);
CREATE INDEX calendar_connections_due ON calendar_connections(status,next_sync_at);
-- Task <-> event mapping and the export outbox. A link outlives a deleted task (task_id NULL, op 'delete') until
-- the event is removed, version/synced_version make replays idempotent.
CREATE TABLE calendar_links (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id),
 connection_id TEXT NOT NULL REFERENCES calendar_connections(id) ON DELETE CASCADE,
 task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL, event_id TEXT NOT NULL, etag TEXT NOT NULL DEFAULT '',
 origin TEXT NOT NULL CHECK(origin IN ('labbily','google')), op TEXT NOT NULL DEFAULT 'upsert' CHECK(op IN ('upsert','delete','none')),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','synced','error','removed','read_only')),
 version INTEGER NOT NULL DEFAULT 1, synced_version INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at BIGINT NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '', html_link TEXT NOT NULL DEFAULT '',
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, UNIQUE(connection_id,event_id)
);
CREATE UNIQUE INDEX calendar_links_task ON calendar_links(task_id) WHERE task_id IS NOT NULL;
CREATE INDEX calendar_links_due ON calendar_links(state,next_attempt_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(37,CURRENT_TIMESTAMP);
