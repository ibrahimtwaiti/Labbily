-- New observations only. Never seed missing historical actors from current assignments.
CREATE TABLE report_ticket_events (
 tenant_id TEXT NOT NULL,
 ticket_id TEXT NOT NULL, revision INTEGER NOT NULL, kind TEXT NOT NULL,
 occurred_at BIGINT NOT NULL, actor_id TEXT, assignee_id TEXT, team TEXT NOT NULL,
 actor_type TEXT NOT NULL, source TEXT NOT NULL,
 PRIMARY KEY(ticket_id,revision),
 FOREIGN KEY(ticket_id,tenant_id) REFERENCES service_tickets(id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX report_events_period ON report_ticket_events(tenant_id,occurred_at,ticket_id);
CREATE TABLE report_contact_events (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, previous_stage TEXT, stage TEXT, source TEXT,
 ticket_id TEXT REFERENCES service_tickets(id) ON DELETE SET NULL, account_id TEXT,
 actor_id TEXT, assignee_id TEXT, occurred_at BIGINT NOT NULL, recorded_at TEXT NOT NULL
);
CREATE INDEX report_contacts_period ON report_contact_events(tenant_id,occurred_at,contact_id);
CREATE INDEX report_contacts_history ON report_contact_events(tenant_id,contact_id,kind,recorded_at);
CREATE TABLE report_dispatch (
 message_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, origin TEXT NOT NULL,
 template_name TEXT, category TEXT, accepted_at BIGINT,
 FOREIGN KEY(message_id,tenant_id) REFERENCES service_messages(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE report_campaign_events (
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 campaign_id TEXT NOT NULL REFERENCES workspace_campaigns(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL, state TEXT NOT NULL, occurred_at BIGINT NOT NULL,
 PRIMARY KEY(campaign_id,revision,state)
);
CREATE INDEX report_campaign_period ON report_campaign_events(tenant_id,occurred_at,campaign_id);
CREATE INDEX report_message_time ON service_messages(tenant_id,occurred_at,ticket_id);
CREATE INDEX report_reply_context ON service_messages(tenant_id,reply_to_id,account_id);
CREATE INDEX report_campaign_messages ON campaign_sends(tenant_id,message_id);
CREATE TABLE report_preferences (
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 settings TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,user_id)
);
INSERT INTO schema_migrations(version,applied_at) VALUES(38,CURRENT_TIMESTAMP);
