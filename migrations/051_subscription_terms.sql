CREATE TABLE service_subscription_terms(tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly')));
INSERT INTO schema_migrations(version,applied_at) VALUES(50,CURRENT_TIMESTAMP);
