-- CH-08: website chat. Each widget owns a service account (channel webchat) so conversations use the normal inbox.
-- The public key is an identifier, not a secret. Visitor tokens are stored as SHA-256 hashes only.
CREATE TABLE webchat_widgets (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 account_id TEXT NOT NULL UNIQUE, public_key TEXT NOT NULL UNIQUE,
 origins TEXT NOT NULL DEFAULT '[]', greeting TEXT NOT NULL DEFAULT '', offline_message TEXT NOT NULL DEFAULT '',
 color TEXT NOT NULL DEFAULT '#1f3fbf', position TEXT NOT NULL DEFAULT 'end', language TEXT NOT NULL DEFAULT 'auto',
 whatsapp_number TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1,
 created_at BIGINT NOT NULL,
 FOREIGN KEY(account_id,tenant_id) REFERENCES service_accounts(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE webchat_visitors (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 widget_id TEXT NOT NULL REFERENCES webchat_widgets(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE, created_at BIGINT NOT NULL, last_seen BIGINT NOT NULL
);
CREATE INDEX webchat_visitors_widget ON webchat_visitors(widget_id,created_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(30,CURRENT_TIMESTAMP);
