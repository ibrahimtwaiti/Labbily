-- CA-02..CA-06: a launched campaign snapshots its audience into durable recipient rows.
-- Each step send goes through the existing service outbox with a deterministic request key.
ALTER TABLE workspace_campaigns ADD COLUMN account_id TEXT;
ALTER TABLE workspace_campaigns ADD COLUMN steps TEXT NOT NULL DEFAULT '[]';
ALTER TABLE workspace_campaigns ADD COLUMN stop_on_reply INTEGER NOT NULL DEFAULT 1;
ALTER TABLE workspace_campaigns ADD COLUMN run_state TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE workspace_campaigns ADD COLUMN launch_at BIGINT;
ALTER TABLE workspace_campaigns ADD COLUMN launched_at BIGINT;
ALTER TABLE workspace_campaigns ADD COLUMN launched_by TEXT;
CREATE TABLE campaign_recipients (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 campaign_id TEXT NOT NULL REFERENCES workspace_campaigns(id) ON DELETE CASCADE,
 contact_id TEXT NOT NULL, identity_id TEXT, name TEXT NOT NULL DEFAULT '',
 step INTEGER NOT NULL DEFAULT 0, attempt INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', due_at BIGINT NOT NULL,
 message_id TEXT, updated_at BIGINT NOT NULL,
 UNIQUE(campaign_id,contact_id)
);
CREATE INDEX campaign_recipients_due ON campaign_recipients(state,due_at);
CREATE INDEX campaign_recipients_identity ON campaign_recipients(identity_id,state);
CREATE TABLE campaign_sends (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 recipient_id TEXT NOT NULL REFERENCES campaign_recipients(id) ON DELETE CASCADE,
 step INTEGER NOT NULL, attempt INTEGER NOT NULL, message_id TEXT NOT NULL, created_at BIGINT NOT NULL,
 UNIQUE(recipient_id,step,attempt)
);
INSERT INTO schema_migrations(version,applied_at) VALUES(29,CURRENT_TIMESTAMP);
