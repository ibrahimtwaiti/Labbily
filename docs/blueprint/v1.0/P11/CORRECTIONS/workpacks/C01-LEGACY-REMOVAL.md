# P11-C01 — Remove obsolete report UI

Audit route/chunk/API callers using deps before deletion. Remove old service, CRM and Messenger panels and obsolete Overview panels/duplicate filters/cards/tables/renderers/listeners/initializers/styles/requests/navigation. Six reports only (lifecycle, users, messages, conversations, responses, campaigns); four dashboards only (executive, operations, CRM/sales, AI/automation). No CSS hiding. Retain shared backend/services/consumers and history. Complete AR/EN. Measure request and decoded/gzip JS changes; test absence plus preservation of needed routes/contracts.

Required gates: C-Q02. Record actual SHA, evidence, tests, limitations and handover. Use mapped files only; advance after technical success.
