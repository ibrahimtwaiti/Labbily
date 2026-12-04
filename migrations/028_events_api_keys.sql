CREATE TABLE api_keys(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, name TEXT NOT NULL,
 prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, scopes TEXT NOT NULL, created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 created_at BIGINT NOT NULL, last_used_at BIGINT, revoked_at BIGINT
);
CREATE INDEX api_keys_tenant ON api_keys(tenant_id,created_at);
CREATE TABLE outbox_events(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, event_type TEXT NOT NULL,
 resource_id TEXT NOT NULL, payload TEXT NOT NULL, correlation_id TEXT NOT NULL DEFAULT '', occurred_at BIGINT NOT NULL
);
CREATE INDEX outbox_events_tenant ON outbox_events(tenant_id,occurred_at,id);
CREATE TABLE webhook_subscriptions(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, url TEXT NOT NULL,
 events TEXT NOT NULL, include_content INTEGER NOT NULL DEFAULT 0, secret_ciphertext TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1, consecutive_failures INTEGER NOT NULL DEFAULT 0, deactivated_reason TEXT NOT NULL DEFAULT '',
 created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at BIGINT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, UNIQUE(id,tenant_id)
);
CREATE TABLE webhook_deliveries(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, subscription_id TEXT NOT NULL, event_id TEXT NOT NULL REFERENCES outbox_events(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt BIGINT NOT NULL DEFAULT 0, claimed_at BIGINT,
 response_status INTEGER, error TEXT NOT NULL DEFAULT '', created_at BIGINT NOT NULL, delivered_at BIGINT,
 UNIQUE(subscription_id,event_id), FOREIGN KEY(subscription_id,tenant_id) REFERENCES webhook_subscriptions(id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX webhook_deliveries_due ON webhook_deliveries(state,next_attempt);
INSERT INTO schema_migrations(version,applied_at) VALUES(27,CURRENT_TIMESTAMP);
