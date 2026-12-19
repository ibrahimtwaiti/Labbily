-- Keep provider identifiers out of service_accounts and tenant-facing API responses.
CREATE TABLE channel_profiles (
 tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 workspace_id TEXT NOT NULL, profile_id TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1,
 UNIQUE(workspace_id,profile_id), UNIQUE(tenant_id,workspace_id,profile_id)
);
CREATE TABLE channel_bindings (
 account_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL,
 workspace_id TEXT NOT NULL, profile_id TEXT NOT NULL, external_account TEXT NOT NULL,
 grant_version INTEGER NOT NULL, permissions TEXT NOT NULL, verified_at BIGINT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('active','paused','revoked','expired')),
 UNIQUE(workspace_id,external_account), UNIQUE(account_id,tenant_id),
 FOREIGN KEY(tenant_id,workspace_id,profile_id) REFERENCES channel_profiles(tenant_id,workspace_id,profile_id) ON DELETE CASCADE,
 FOREIGN KEY(account_id,tenant_id) REFERENCES service_accounts(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE channel_threads (
 tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, surface TEXT NOT NULL,
 external_thread TEXT NOT NULL, id TEXT NOT NULL,
 PRIMARY KEY(tenant_id,account_id,surface,external_thread),
 UNIQUE(tenant_id,account_id,id),
 FOREIGN KEY(account_id,tenant_id) REFERENCES channel_bindings(account_id,tenant_id) ON DELETE CASCADE
);
INSERT INTO schema_migrations(version,applied_at) VALUES(39,CURRENT_TIMESTAMP);
