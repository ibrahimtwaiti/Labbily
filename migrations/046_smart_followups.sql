-- A missing tenant setting is disabled. Existing ticket reminders are never converted to sends.
CREATE TABLE followup_settings (
 tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 daily_limit INTEGER NOT NULL CHECK(daily_limit BETWEEN 0 AND 100),
 revision INTEGER NOT NULL
);
CREATE TABLE followup_sequences (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, account_id TEXT NOT NULL,
 draft TEXT NOT NULL, revision INTEGER NOT NULL, published INTEGER, active_trigger TEXT,
 archived INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL,
 UNIQUE(tenant_id,id,account_id), UNIQUE(tenant_id,account_id,active_trigger),
 FOREIGN KEY(account_id,tenant_id) REFERENCES service_accounts(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE followup_versions (
 tenant_id TEXT NOT NULL, sequence_id TEXT NOT NULL, account_id TEXT NOT NULL, revision INTEGER NOT NULL,
 spec TEXT NOT NULL, binding TEXT NOT NULL, author_id TEXT NOT NULL, published_at BIGINT NOT NULL,
 PRIMARY KEY(tenant_id,sequence_id,account_id,revision),
 FOREIGN KEY(tenant_id,sequence_id,account_id) REFERENCES followup_sequences(tenant_id,id,account_id) ON DELETE CASCADE
);
CREATE TABLE followup_runs (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, sequence_id TEXT NOT NULL, account_id TEXT NOT NULL,
 version INTEGER NOT NULL, identity_id TEXT NOT NULL, ticket_id TEXT NOT NULL, recipient_hash TEXT NOT NULL,
 event_id TEXT NOT NULL, anchor BIGINT NOT NULL, due_at BIGINT NOT NULL, expires_at BIGINT NOT NULL,
 step INTEGER NOT NULL DEFAULT 0, fence INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL, reason TEXT NOT NULL,
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,sequence_id,account_id,event_id),
 FOREIGN KEY(tenant_id,sequence_id,account_id,version) REFERENCES followup_versions(tenant_id,sequence_id,account_id,revision) ON DELETE CASCADE,
 FOREIGN KEY(ticket_id,tenant_id) REFERENCES service_tickets(id,tenant_id) ON DELETE CASCADE,
 FOREIGN KEY(identity_id,tenant_id) REFERENCES service_identities(id,tenant_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX followup_one_active ON followup_runs(tenant_id,account_id,identity_id,sequence_id) WHERE state IN ('active','paused');
CREATE INDEX followup_due ON followup_runs(state,due_at,id);
CREATE INDEX followup_by_ticket ON followup_runs(tenant_id,ticket_id,state);
CREATE TABLE followup_occurrences (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, run_id TEXT NOT NULL, step INTEGER NOT NULL, fence INTEGER NOT NULL,
 due_at BIGINT NOT NULL, state TEXT NOT NULL, message_id TEXT, claimed_at BIGINT, accepted_at BIGINT,
 reason TEXT NOT NULL DEFAULT '', updated_at BIGINT NOT NULL,
 UNIQUE(tenant_id,run_id,step), UNIQUE(tenant_id,message_id),
 FOREIGN KEY(tenant_id,run_id) REFERENCES followup_runs(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX followup_quota ON followup_occurrences(tenant_id,claimed_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(45,CURRENT_TIMESTAMP);
