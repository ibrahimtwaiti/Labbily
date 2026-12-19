CREATE TABLE channel_receipts (
 workspace_id TEXT NOT NULL, event_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
 outcome TEXT NOT NULL, received_at BIGINT NOT NULL, job_id TEXT,
 PRIMARY KEY(workspace_id,event_id)
);
CREATE TABLE channel_items (
 tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, surface TEXT NOT NULL,
 thread_id TEXT NOT NULL, platform_id TEXT NOT NULL, external_id TEXT NOT NULL,
 direction TEXT NOT NULL, occurred_at BIGINT NOT NULL, imported INTEGER NOT NULL,
 preview_text TEXT, parent_id TEXT, status TEXT NOT NULL,
 PRIMARY KEY(tenant_id,account_id,surface,platform_id),
 UNIQUE(account_id,surface,external_id),
 FOREIGN KEY(tenant_id,account_id,thread_id) REFERENCES channel_threads(tenant_id,account_id,id) ON DELETE CASCADE
);
CREATE TABLE channel_sync (
 tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, surface TEXT NOT NULL,
 grant_version INTEGER NOT NULL, cursor_value TEXT NOT NULL, updated_at BIGINT NOT NULL,
 PRIMARY KEY(tenant_id,account_id,surface,grant_version),
 FOREIGN KEY(account_id,tenant_id) REFERENCES channel_bindings(account_id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE channel_control (
 tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, thread_id TEXT NOT NULL,
 owner TEXT NOT NULL, changed_at BIGINT NOT NULL,
 PRIMARY KEY(tenant_id,account_id,thread_id),
 FOREIGN KEY(tenant_id,account_id,thread_id) REFERENCES channel_threads(tenant_id,account_id,id) ON DELETE CASCADE
);
CREATE TABLE channel_queue_turns (tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE, last_turn BIGINT NOT NULL);
CREATE INDEX service_event_fairness ON service_events(account_id,state,processed_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(40,CURRENT_TIMESTAMP);
