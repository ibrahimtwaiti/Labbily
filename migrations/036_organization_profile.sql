-- UX reset pilot: the organization's profile on Settings > Organization > General. Additive columns with empty
-- defaults, so existing organizations and older code are unaffected. Values are validated by the API
-- (workspace_controls.py): industry and team size from fixed lists, ISO 3166 country, E.164 phone, http(s) website.
ALTER TABLE tenants ADD COLUMN industry TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN team_size TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN country TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN website TEXT NOT NULL DEFAULT '';
INSERT INTO schema_migrations(version,applied_at) VALUES(35,CURRENT_TIMESTAMP);
