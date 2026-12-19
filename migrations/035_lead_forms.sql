-- P10-R R4 Lead Forms. A form is a tenant-owned ingestion point for website forms and server-to-server posts.
-- The draft config is edited by the five-step wizard. Activation snapshots it into lead_form_versions, and
-- ingestion only ever reads the activated version. The URL key is revocable and the server credential is sealed.
CREATE TABLE lead_forms (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused')),
 step INTEGER NOT NULL DEFAULT 1, config TEXT NOT NULL DEFAULT '{}', ingest_key TEXT NOT NULL UNIQUE,
 secret_ciphertext TEXT NOT NULL DEFAULT '', sample TEXT NOT NULL DEFAULT '', sample_at BIGINT,
 version INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1, submissions INTEGER NOT NULL DEFAULT 0,
 last_received_at BIGINT, last_error TEXT NOT NULL DEFAULT '', created_by TEXT,
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, UNIQUE(tenant_id,name)
);
CREATE INDEX lead_forms_tenant ON lead_forms(tenant_id,updated_at);
CREATE TABLE lead_form_versions (
 form_id TEXT NOT NULL REFERENCES lead_forms(id) ON DELETE CASCADE, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 version INTEGER NOT NULL, config TEXT NOT NULL, activated_by TEXT, activated_at BIGINT NOT NULL, PRIMARY KEY(form_id,version)
);
-- One row per accepted or rejected delivery. Values are not kept here: the contact holds the data.
CREATE TABLE lead_form_submissions (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 form_id TEXT NOT NULL REFERENCES lead_forms(id) ON DELETE CASCADE, version INTEGER NOT NULL, dedup_key TEXT NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('created','updated','unchanged','rejected')), contact_id TEXT,
 error TEXT NOT NULL DEFAULT '', via TEXT NOT NULL DEFAULT 'browser' CHECK(via IN ('browser','server')),
 created_at BIGINT NOT NULL, UNIQUE(form_id,dedup_key)
);
CREATE INDEX lead_form_submissions_form ON lead_form_submissions(form_id,created_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(34,CURRENT_TIMESTAMP);
