CREATE TABLE identities(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, last_tenant_id TEXT, created_at TEXT NOT NULL);
INSERT INTO identities(id,email,name,password_hash,created_at) SELECT id,email,name,password_hash,created_at FROM users;
UPDATE users SET identity_id=id;
CREATE UNIQUE INDEX users_identity_tenant ON users(identity_id,tenant_id);
CREATE UNIQUE INDEX users_tenant_email ON users(tenant_id,email);
CREATE UNIQUE INDEX users_provider_identity ON users(identity_id) WHERE tenant_id IS NULL;
CREATE INDEX users_identity ON users(identity_id);
INSERT INTO schema_migrations(version,applied_at) VALUES(23,CURRENT_TIMESTAMP);
