-- P10.8 template library. Synced templates keep Meta's category, drafts keep their header, footer and buttons as
-- Meta-shaped components beside the body, and each member can star templates. Starter templates stay in the client.
ALTER TABLE service_templates ADD COLUMN category TEXT NOT NULL DEFAULT '';
ALTER TABLE wa_template_drafts ADD COLUMN components TEXT NOT NULL DEFAULT '[]';
CREATE TABLE template_favorites (
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 template_key TEXT NOT NULL, created_at BIGINT NOT NULL, PRIMARY KEY(tenant_id,user_id,template_key)
);
INSERT INTO schema_migrations(version,applied_at) VALUES(33,CURRENT_TIMESTAMP);
