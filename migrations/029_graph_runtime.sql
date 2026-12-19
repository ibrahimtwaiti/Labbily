-- P4a durable graph workflow runtime (spec 05): immutable published versions, runs, node steps
-- with leases and fencing, and receipts for side effects keyed by a stable intent id.
CREATE TABLE workflow_versions(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 flow_id TEXT NOT NULL, version INTEGER NOT NULL, graph TEXT NOT NULL, graph_hash TEXT NOT NULL,
 created_by TEXT, created_at BIGINT NOT NULL,
 UNIQUE(flow_id,version), UNIQUE(id,tenant_id),
 FOREIGN KEY(flow_id,tenant_id) REFERENCES workspace_flows(id,tenant_id) ON DELETE CASCADE
);
CREATE TABLE workflow_runs(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, flow_id TEXT NOT NULL, version_id TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued', trigger_type TEXT NOT NULL, event_key TEXT NOT NULL,
 ticket_id TEXT, contact_id TEXT, correlation_id TEXT NOT NULL DEFAULT '', parent_run_id TEXT, parent_step_id TEXT,
 depth INTEGER NOT NULL DEFAULT 0, reply_owner INTEGER NOT NULL DEFAULT 0, steps_used INTEGER NOT NULL DEFAULT 0, context TEXT NOT NULL DEFAULT '{}',
 result TEXT NOT NULL DEFAULT '{}', error TEXT NOT NULL DEFAULT '',
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, finished_at BIGINT,
 UNIQUE(flow_id,event_key), UNIQUE(id,tenant_id),
 FOREIGN KEY(flow_id,tenant_id) REFERENCES workspace_flows(id,tenant_id) ON DELETE CASCADE,
 FOREIGN KEY(version_id,tenant_id) REFERENCES workflow_versions(id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX workflow_runs_page ON workflow_runs(tenant_id,flow_id,created_at,id);
CREATE INDEX workflow_runs_ticket ON workflow_runs(ticket_id,state);
-- T16: at most one live run per conversation may send replies.
CREATE UNIQUE INDEX workflow_reply_owner ON workflow_runs(ticket_id) WHERE reply_owner=1 AND state IN ('queued','running','waiting');
CREATE TABLE workflow_steps(
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, run_id TEXT NOT NULL, node_id TEXT NOT NULL,
 iteration INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'ready', attempt INTEGER NOT NULL DEFAULT 0,
 due_at BIGINT NOT NULL DEFAULT 0, lease_until BIGINT NOT NULL DEFAULT 0, fence INTEGER NOT NULL DEFAULT 0,
 wait_kind TEXT NOT NULL DEFAULT '', wait_key TEXT NOT NULL DEFAULT '', input TEXT NOT NULL DEFAULT '{}',
 output TEXT NOT NULL DEFAULT '{}', port TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '',
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 UNIQUE(run_id,node_id,iteration),
 FOREIGN KEY(run_id,tenant_id) REFERENCES workflow_runs(id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX workflow_steps_due ON workflow_steps(state,due_at,id);
CREATE INDEX workflow_steps_wait ON workflow_steps(wait_kind,wait_key,state);
CREATE INDEX workflow_steps_run ON workflow_steps(run_id,created_at);
CREATE TABLE workflow_effects(
 intent_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, run_id TEXT NOT NULL, node_id TEXT NOT NULL,
 receipt TEXT NOT NULL DEFAULT '{}', created_at BIGINT NOT NULL,
 FOREIGN KEY(run_id,tenant_id) REFERENCES workflow_runs(id,tenant_id) ON DELETE CASCADE
);
INSERT INTO schema_migrations(version,applied_at) VALUES(28,CURRENT_TIMESTAMP);
