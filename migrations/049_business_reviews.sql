CREATE TABLE channel_locations (
 tenant_id TEXT NOT NULL, account_id TEXT PRIMARY KEY, location_ref TEXT NOT NULL UNIQUE,
 slot TEXT NOT NULL, UNIQUE(tenant_id,slot), UNIQUE(tenant_id,account_id,location_ref),
 FOREIGN KEY(account_id,tenant_id) REFERENCES channel_bindings(account_id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE channel_reviews (
 tenant_id TEXT NOT NULL, account_id TEXT NOT NULL, location_ref TEXT NOT NULL,
 review_ref TEXT NOT NULL, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), content TEXT NOT NULL,
 created_at BIGINT NOT NULL, changed_at BIGINT NOT NULL, owner_reply TEXT, replied_at BIGINT,
 source TEXT NOT NULL, version INTEGER NOT NULL, uncertain INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(tenant_id,location_ref,review_ref),
 FOREIGN KEY(tenant_id,account_id,location_ref) REFERENCES channel_locations(tenant_id,account_id,location_ref) ON DELETE CASCADE
);
CREATE INDEX channel_review_page ON channel_reviews(tenant_id,account_id,created_at,review_ref);
INSERT INTO schema_migrations(version,applied_at) VALUES(48,CURRENT_TIMESTAMP);
