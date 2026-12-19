ALTER TABLE service_tickets ADD COLUMN archived_at BIGINT;
ALTER TABLE service_messages ADD COLUMN reply_to_id TEXT;
CREATE TABLE inbox_drafts(
 tenant_id TEXT NOT NULL, ticket_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL DEFAULT '', direction TEXT NOT NULL DEFAULT 'out' CHECK(direction IN ('out','note')), reply_to_id TEXT,
 updated_at BIGINT NOT NULL, PRIMARY KEY(ticket_id,user_id),
 FOREIGN KEY(ticket_id,tenant_id) REFERENCES service_tickets(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE contact_notes(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 parent_id TEXT REFERENCES contact_notes(id) ON DELETE CASCADE, author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 body TEXT NOT NULL, created_at BIGINT NOT NULL
);
CREATE INDEX contact_notes_contact ON contact_notes(tenant_id,contact_id,created_at,id);
ALTER TABLE contact_stages ADD COLUMN position INTEGER NOT NULL DEFAULT 100;
ALTER TABLE tasks ADD COLUMN contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN closed_at TEXT;
CREATE INDEX tasks_contact ON tasks(tenant_id,contact_id);
CREATE INDEX service_tickets_archive ON service_tickets(tenant_id,archived_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(26,CURRENT_TIMESTAMP);
