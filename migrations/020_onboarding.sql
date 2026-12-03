CREATE TABLE workspace_onboarding (
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL CHECK (revision > 0),
 payload TEXT NOT NULL,
 PRIMARY KEY(tenant_id,user_id)
);
INSERT INTO schema_migrations(version,applied_at) VALUES(19,CURRENT_TIMESTAMP);
