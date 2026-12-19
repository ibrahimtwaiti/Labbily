CREATE TABLE workspace_invitations (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id), email TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','supervisor','sales','marketing','services','reader')),
 token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','revoked')),
 invited_by TEXT NOT NULL REFERENCES users(id), accepted_user_id TEXT REFERENCES users(id),
 sent_count INTEGER NOT NULL DEFAULT 1, expires_at BIGINT NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX workspace_invitation_pending ON workspace_invitations(tenant_id,email) WHERE status='pending';
CREATE INDEX workspace_invitation_scope ON workspace_invitations(tenant_id,status,created_at);
CREATE INDEX notifications_user_unread ON notifications(user_id,read,created_at);
CREATE INDEX audit_actor_scope ON audit(tenant_id,actor_id,created_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(21,CURRENT_TIMESTAMP);
