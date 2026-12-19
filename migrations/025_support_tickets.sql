CREATE TABLE support_tickets(id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id), requester_id TEXT NOT NULL REFERENCES users(id), reference TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('problem','improvement','feature')), subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','waiting_customer','resolved','closed')), revision INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, UNIQUE(id,tenant_id));
CREATE INDEX support_tickets_tenant ON support_tickets(tenant_id,updated_at);
CREATE INDEX support_tickets_status ON support_tickets(status,updated_at);
CREATE TABLE support_messages(id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, tenant_id TEXT NOT NULL, author_id TEXT REFERENCES users(id), side TEXT NOT NULL CHECK(side IN ('customer','provider')), body TEXT NOT NULL, created_at BIGINT NOT NULL /* milliseconds */, FOREIGN KEY(ticket_id,tenant_id) REFERENCES support_tickets(id,tenant_id));
CREATE INDEX support_messages_ticket ON support_messages(ticket_id,created_at);
CREATE TABLE support_attachments(id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, tenant_id TEXT NOT NULL, message_id TEXT NOT NULL REFERENCES support_messages(id), content TEXT NOT NULL, size_bytes INTEGER NOT NULL, created_at BIGINT NOT NULL, FOREIGN KEY(ticket_id,tenant_id) REFERENCES support_tickets(id,tenant_id));
CREATE INDEX support_attachments_ticket ON support_attachments(ticket_id);
INSERT INTO schema_migrations(version,applied_at) VALUES(24,CURRENT_TIMESTAMP);
