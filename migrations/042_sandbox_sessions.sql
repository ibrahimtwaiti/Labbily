CREATE TABLE channel_sandbox (
 workspace_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, account_id TEXT NOT NULL,
 session_id TEXT UNIQUE NOT NULL, recipient TEXT NOT NULL, expires_at BIGINT NOT NULL,
 activated_at BIGINT, grant_version INTEGER NOT NULL,
 FOREIGN KEY(account_id,tenant_id) REFERENCES channel_bindings(account_id,tenant_id) ON DELETE CASCADE
);
INSERT INTO schema_migrations(version,applied_at) VALUES(41,CURRENT_TIMESTAMP);
