-- P9-R7 WhatsApp website widget. Separate from webchat, with no service account and no visitor sessions.
-- A widget opens wa.me after the visitor leaves a phone number. The public key is an identifier, not a secret.
CREATE TABLE wa_widgets (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 public_key TEXT NOT NULL UNIQUE, label TEXT NOT NULL, config TEXT NOT NULL, origins TEXT NOT NULL DEFAULT '[]',
 active INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL
);
CREATE INDEX wa_widgets_tenant ON wa_widgets(tenant_id,created_at);
-- Daily counters only: no visitor identifiers, IP addresses or page URLs are kept for analytics.
CREATE TABLE wa_widget_stats (
 widget_id TEXT NOT NULL REFERENCES wa_widgets(id) ON DELETE CASCADE, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 day TEXT NOT NULL, event TEXT NOT NULL CHECK(event IN ('impression','open','click','phone','redirect','contact')),
 count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(widget_id,day,event)
);
-- One row per phone submission: the CRM contact it matched or created, the button and the page path (no query string).
CREATE TABLE wa_widget_leads (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 widget_id TEXT NOT NULL REFERENCES wa_widgets(id) ON DELETE CASCADE, contact_id TEXT NOT NULL,
 button_id TEXT NOT NULL, page_path TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT 'ar',
 created_contact INTEGER NOT NULL DEFAULT 0, consented_at BIGINT NOT NULL, created_at BIGINT NOT NULL
);
CREATE INDEX wa_widget_leads_widget ON wa_widget_leads(widget_id,created_at);
CREATE INDEX wa_widget_leads_contact ON wa_widget_leads(tenant_id,contact_id);
INSERT INTO schema_migrations(version,applied_at) VALUES(32,CURRENT_TIMESTAMP);
