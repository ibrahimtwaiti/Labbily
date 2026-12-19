-- No bodies, contact identifiers or raw provider events. Erasure follows the owning run.
CREATE TABLE followup_facts (
 tenant_id TEXT NOT NULL, run_id TEXT NOT NULL, step INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('reply','goal','blocked')), reason TEXT NOT NULL,
 event_hash TEXT NOT NULL, occurred_at BIGINT NOT NULL,
 PRIMARY KEY(tenant_id,run_id,step,kind),
 UNIQUE(tenant_id,kind,event_hash),
 FOREIGN KEY(tenant_id,run_id) REFERENCES followup_runs(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX followup_cohort ON followup_runs(tenant_id,created_at,account_id);
CREATE INDEX followup_recent ON followup_runs(tenant_id,identity_id,expires_at);
CREATE INDEX followup_budget ON followup_occurrences(state,accepted_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(46,CURRENT_TIMESTAMP);
