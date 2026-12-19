CREATE TABLE channel_phone_links (
 tenant_id TEXT NOT NULL UNIQUE, account_id TEXT NOT NULL PRIMARY KEY, grant_version INTEGER NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('cloud','coexistence')), phone_hash TEXT NOT NULL UNIQUE,
 waba_hash TEXT NOT NULL, health TEXT NOT NULL, checked_at BIGINT NOT NULL, history TEXT NOT NULL,
 FOREIGN KEY(account_id,tenant_id) REFERENCES channel_bindings(account_id,tenant_id) ON DELETE CASCADE
);
ALTER TABLE channel_items ADD COLUMN send_origin TEXT;
CREATE INDEX phone_source ON channel_items(tenant_id,account_id,send_origin,occurred_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(47,CURRENT_TIMESTAMP);
