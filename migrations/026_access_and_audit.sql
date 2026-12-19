ALTER TABLE service_accounts ADD COLUMN grants_restricted INTEGER NOT NULL DEFAULT 0;
UPDATE service_accounts SET grants_restricted=1 WHERE id IN (SELECT account_id FROM workspace_channel_grants);
ALTER TABLE audit ADD COLUMN outcome TEXT NOT NULL DEFAULT 'success';
ALTER TABLE audit ADD COLUMN correlation_id TEXT NOT NULL DEFAULT '';
INSERT INTO schema_migrations(version,applied_at) VALUES(25,CURRENT_TIMESTAMP);
