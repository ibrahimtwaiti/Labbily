ALTER TABLE workspace_teams ADD COLUMN manager_id TEXT REFERENCES users(id);
ALTER TABLE workspace_teams ADD COLUMN routing TEXT NOT NULL DEFAULT 'none';
ALTER TABLE workspace_teams ADD COLUMN accepts_chats INTEGER NOT NULL DEFAULT 1;
ALTER TABLE workspace_teams ADD COLUMN rr_cursor TEXT NOT NULL DEFAULT '';
ALTER TABLE workspace_team_members ADD COLUMN available INTEGER NOT NULL DEFAULT 1;
CREATE TABLE workspace_channel_grants (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id), account_id TEXT NOT NULL,
 subject_type TEXT NOT NULL CHECK(subject_type IN ('user','team')), subject_id TEXT NOT NULL, created_at BIGINT NOT NULL,
 UNIQUE(account_id,subject_type,subject_id), FOREIGN KEY(account_id,tenant_id) REFERENCES service_accounts(id,tenant_id)
);
CREATE INDEX workspace_channel_grant_subject ON workspace_channel_grants(tenant_id,subject_type,subject_id);
CREATE TABLE workspace_tags (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id), name TEXT NOT NULL, name_key TEXT NOT NULL,
 color TEXT NOT NULL DEFAULT 'neutral', position INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
 created_at BIGINT NOT NULL, UNIQUE(tenant_id,name_key)
);
ALTER TABLE notifications ADD COLUMN kind TEXT NOT NULL DEFAULT 'general';
ALTER TABLE notifications ADD COLUMN dedupe_key TEXT;
ALTER TABLE notifications ADD COLUMN silent INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX notifications_dedupe ON notifications(user_id,dedupe_key) WHERE dedupe_key IS NOT NULL;
ALTER TABLE inbox_preferences ADD COLUMN muted_until BIGINT NOT NULL DEFAULT 0;
CREATE TABLE password_resets (
 user_id TEXT PRIMARY KEY REFERENCES users(id), token_hash TEXT NOT NULL UNIQUE, expires_at BIGINT NOT NULL, created_at BIGINT NOT NULL
);
ALTER TABLE email_jobs ADD COLUMN kind TEXT NOT NULL DEFAULT 'verification';
INSERT INTO schema_migrations(version,applied_at) VALUES(22,CURRENT_TIMESTAMP);
