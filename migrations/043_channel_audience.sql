ALTER TABLE channel_items ADD COLUMN author_ref TEXT;
CREATE INDEX channel_timeline ON channel_items(tenant_id,account_id,surface,occurred_at,thread_id);
CREATE TABLE channel_public_grants (
 tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, thread_id TEXT NOT NULL, parent_ref TEXT NOT NULL,
 author_ref TEXT NOT NULL, grant_version INTEGER NOT NULL, expires_at BIGINT NOT NULL,
 PRIMARY KEY(tenant_id,account_id,thread_id,parent_ref),
 FOREIGN KEY(tenant_id,account_id,thread_id) REFERENCES channel_threads(tenant_id,account_id,id) ON DELETE CASCADE
);
CREATE TABLE channel_confirmations (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, actor_id TEXT NOT NULL,
 digest TEXT NOT NULL, expires_at BIGINT NOT NULL, state TEXT NOT NULL,
 FOREIGN KEY(account_id,tenant_id) REFERENCES channel_bindings(account_id,tenant_id) ON DELETE CASCADE
);
INSERT INTO schema_migrations(version,applied_at) VALUES(42,CURRENT_TIMESTAMP);
