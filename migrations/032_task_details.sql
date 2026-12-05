-- P9-R5 advanced tasks. Additive only: existing tasks keep working without a details row.
-- task_series holds a recurrence rule and the template copied into each occurrence; occurrences are ordinary tasks.
CREATE TABLE task_series (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 rule TEXT NOT NULL, template TEXT NOT NULL,
 starts_at TEXT NOT NULL, generated_until TEXT NOT NULL, ended INTEGER NOT NULL DEFAULT 0,
 created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL
);
CREATE INDEX task_series_due ON task_series(ended,generated_until);
CREATE TABLE task_details (
 task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 kind TEXT NOT NULL DEFAULT 'todo' CHECK(kind IN ('todo','call','meeting','follow_up','email','visit')),
 body TEXT NOT NULL DEFAULT '', duration_minutes INTEGER NOT NULL DEFAULT 0,
 series_id TEXT REFERENCES task_series(id) ON DELETE SET NULL, occurrence_at TEXT,
 overdue_notified INTEGER NOT NULL DEFAULT 0
);
-- One task per series occurrence: regenerating after a worker restart or a retry never duplicates.
CREATE UNIQUE INDEX task_occurrence ON task_details(series_id,occurrence_at);
CREATE TABLE task_reminders (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 minutes_before INTEGER NOT NULL, remind_at TEXT NOT NULL, sent_at TEXT,
 UNIQUE(task_id,minutes_before)
);
CREATE INDEX task_reminders_due ON task_reminders(sent_at,remind_at);
CREATE TABLE task_mentions (
 task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(task_id,user_id)
);
CREATE INDEX tasks_open_due ON tasks(status,due_at);
INSERT INTO schema_migrations(version,applied_at) VALUES(31,CURRENT_TIMESTAMP);
