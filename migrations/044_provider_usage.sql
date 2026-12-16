CREATE TABLE channel_cost_limits (
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 period TEXT NOT NULL, cap_micros BIGINT NOT NULL CHECK(cap_micros>=0),
 suspended INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(tenant_id,period)
);
CREATE TABLE channel_usage (
 tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, period TEXT NOT NULL,
 operation_id TEXT NOT NULL, resource TEXT NOT NULL, units BIGINT CHECK(units>=0),
 rate_version TEXT NOT NULL, reserved_micros BIGINT NOT NULL CHECK(reserved_micros>=0),
 confirmed_micros BIGINT CHECK(confirmed_micros>=0),
 state TEXT NOT NULL CHECK(state IN ('simulation','reserved','uncertain','confirmed','released')),
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 PRIMARY KEY(tenant_id,operation_id),
 FOREIGN KEY(account_id,tenant_id) REFERENCES channel_bindings(account_id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX channel_usage_period ON channel_usage(tenant_id,period,account_id,resource);
INSERT INTO schema_migrations(version,applied_at) VALUES(43,CURRENT_TIMESTAMP);
