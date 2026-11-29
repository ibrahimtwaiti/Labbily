# Architecture and code map

## 29 November workspace transformation

FastAPI serves public HTML, two authenticated workspace entries and the same-origin REST API. The browser retains the authenticated sidebar and header, verifies identity and renders the active outlet. The route loader resolves feature dependencies. Public static assets can use content-addressed URLs. Scoped browser reads and one stream for the selected ticket share the existing domain and worker boundaries. Consult the ADRs before introducing another runtime, queue or service. [Target and ADRs](../../LABBILY_TARGET_ARCHITECTURE.md) · [Data flow](../../LABBILY_DATA_CACHING_STRATEGY.md) · [Events](../../LABBILY_REALTIME_ARCHITECTURE.md)

## Earlier record

## Observed in main
FastAPI/Python 3.12+ with `index.py` as Vercel entrypoint; `labbily/main.py` app, routing, auth integration. Browser app: HTML/JS/CSS under labbily/static (SPA), no npm runtime frontend framework per package.json. npm tooling for development/checks and Playwright. Requirements include FastAPI, Uvicorn, httpx, psycopg, cryptography, boto3 and PDF processing. Docker/Compose for local persistent alternative. Do not redesign as Next.js or microservices without a migration decision.
- Persistence: `db.py`, SQL migrations, PostgreSQL/Neon in deployed environment; SQLite supported locally. `saas.py`, `entitlements.py`, `security.py`, `privacy.py`, `email_verification.py`, `runtime_configuration.py`, `provider_console.py` handle tenant/business controls.
- Service: `service.py`, `service_api.py`, `service_channels.py`, `service_oauth.py`, `service_templates.py`, `service_media.py`, `service_lifecycle.py`, `service_health.py`, `inbox_workspace.py`; Meta modules `meta_onboarding.py`, `meta_lifecycle.py`, `meta_data.py`, `meta_pages.py`, `page_posts.py`, `messenger_metrics.py`.
- AI: `agent_api.py`, `agent_engine.py`, `agent_jobs.py`, `agent_knowledge.py`, `agent_retrieval.py`; browser agents.js/css. Jobs and worker (`jobs.py`, `worker.py`), Neon function drain/index.mjs. Webhook persisted before ACK; worker processes with retry/dead-letter/idempotency. Verify each path rather than assuming uniform behavior.
- Ops: backup/restore and monitoring scripts; R2 private media and independent backups documented. Vercel production and separate staging; actual project framework fastapi observed. 
## Pending branch (#41)
New customer_workspace.py, flows.py, flow_runtime.py, workspace_controls.py, workspace_operations.py; JS for customers, workflows, calendar, templates, workspace settings and controls. SQL 017–019. Not present on main. At d1a9ff8f the full export covers 214 API paths. V1.3 adds no application framework or hosted service. The scheduled drain uses the existing worker cursor. See the [acceptance matrix](V13_ACCEPTANCE_MATRIX_AR.md).
## Data flow
Channel -> signed webhook -> tenant resolution -> durable event -> worker -> normalized ticket/message -> inbox or eligible agent/flow -> policy, quota, ownership checks -> outbound queue -> provider -> status webhook. Retrieval uses tenant-scoped approved knowledge; actions require authorization and approval where appropriate. Failures must be visible, never fake delivery. This is the documented design, not a proof every path is live.
References: [architecture](../ARCHITECTURE_AR.md), [Meta architecture](../meta/AUDIT_ARCHITECTURE_AR.md), [Agent Studio](../AGENT_STUDIO_AR.md), [V1.3 OpenAPI](https://github.com/ibrahimtwaiti/Labbily/blob/d1a9ff8fc2f53abffa5b73eac680b33364ea1eca/docs/openapi.json).
