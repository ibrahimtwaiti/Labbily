-- UX reset rollout (R03): the country the organization chose for its phone number, kept apart from the organization's
-- country, because several countries share one dialling code (+1, +7, +44). Additive with an empty default: existing
-- organizations keep their E.164 phone and show the country only where the code is not shared. ISO 3166 alpha-2,
-- validated by the API against the stored phone's code (workspace_controls.py).
ALTER TABLE tenants ADD COLUMN phone_country TEXT NOT NULL DEFAULT '';
INSERT INTO schema_migrations(version,applied_at) VALUES(36,CURRENT_TIMESTAMP);
