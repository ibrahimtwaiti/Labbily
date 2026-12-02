ALTER TABLE workspace_flows ADD COLUMN draft_gate TEXT NOT NULL DEFAULT '{}';
ALTER TABLE workspace_flows ADD COLUMN published_gate TEXT NOT NULL DEFAULT '{}';
ALTER TABLE workspace_flow_runs ADD COLUMN owns_reply INTEGER NOT NULL DEFAULT 0;
ALTER TABLE workspace_flow_runs ADD COLUMN inbound_id TEXT;
ALTER TABLE workspace_flow_runs ADD COLUMN replied_inbound_id TEXT;
ALTER TABLE workspace_flow_runs ADD COLUMN early_answer_id TEXT;
ALTER TABLE workspace_flow_runs ADD COLUMN trace TEXT NOT NULL DEFAULT '[]';
ALTER TABLE contact_creation_runs ADD COLUMN trace TEXT NOT NULL DEFAULT '[]';
INSERT INTO schema_migrations(version,applied_at) VALUES(20,CURRENT_TIMESTAMP);
