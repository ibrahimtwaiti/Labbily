---
name: labbily-task-engineering
description: Labbily task system engineering (task drawer, scheduling, durations, calendar/list/board views, recurrence rules, reminders, @mentions, rich text, attachments, statuses, CRM links). Use whenever tasks, reminders, recurrence, task notifications or the tasks screen change, even small fixes to the task form.
---
# Labbily task engineering
Existing system: API in `labbily/main.py` (`/api/tasks…`, `task_*` helpers), worker in `labbily/worker.py` / `labbily/jobs.py`, notifications via the existing `notifications` table (dedupe key per user), UI in `labbily/static/calendar.js` and the tasks screen. Extend these; do not add a parallel task store or a new long-running worker.
- Time: store UTC; compute occurrences and reminders in the organization timezone (DST-safe); show 12-hour ص/م.
- Recurrence: store the rule on the series; materialise the next occurrence idempotently (unique key series+occurrence time) so a worker retry or two workers never duplicate tasks or reminders.
- Reminders/mentions/assignment: one notification per (user, dedupe_key); respect mute and quiet hours (STATE D5).
- Mentions resolve only to active members of the same organization the author can see.
- Rich text: allowlist sanitize on the server (tags b,i,u,a[href http/https/mailto],ul,ol,li,p,br,span.mention); never trust client HTML.
- Attachments: reuse private storage and the scanning path of `service_media.py`; when storage is not configured, return 503 with a translated message.
- Migrations additive; old tasks keep working with defaults.
Negative tests with two tenants and roles via `labbily-saas-security`.
