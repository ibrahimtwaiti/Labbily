# Workspace transformation release review

## Result

The candidate changes the authenticated tenant and provider workspaces from repeated document bootstraps to persistent same-origin navigation. It is available in draft PR #43, stacked on the reviewed V1.3 code. The independent V1.3 knowledge and reconciliation record remains in #42. The transformation uses the existing FastAPI application, browser JavaScript, Vercel, Neon and R2 subscriptions. No database migration was added to schema 18.

| Before at V1.3 | Delivered change | Evidence |
|---|---|---|
| All workspaces arrived with the same eager scripts and navigation replaced the document | Persistent shell, replaceable outlet, direct links, Back/Forward, role-filtered routes, lazy features and intent-based asset prefetch. Provider entry has its own guarded route. | app.js, route-loader.js, static_assets.py, navigation and asset browser tests. |
| Session bootstrap and reads were repeated on tab changes | Scoped and bounded in-memory reads, cancellation, mutation invalidation, cursor loading and rollback of a failed optimistic read receipt. | workspace-data.js, customer and inbox renderers, Node and browser regression suites. |
| Ticket updates had weak lifecycle coupling to the route | Active ticket stream checks role and assignment, reconciles changes and closes when the route or authority changes. | service_api.py, service.js, stream boundary tests and native EventSource benchmark. |
| Workspace visual patterns duplicated controls and symbols | Shared workspace tokens, semantic icons, reduced motion, localized pending/error states and a unified contact directory. Customer status is a filter. Provider administration has separate entry and navigation. | Design, icon and information architecture reports and bilingual mobile/desktop tests. |
| Broad no-store responses and mutable static URLs | Fingerprinted public assets with immutable caching, conditional public catalog and branding, private response isolation and scoped query improvements. | HTTP validator tests, security audit and saved OpenAPI contract. |

## Measured outcome

Across 48 real internal clicks per revision, HTML reloads fell from 48 to zero and both original chrome elements survived all 48 candidate transitions. API requests fell from 216 to 96 and local database statements from 480 to 156. Mean cold decoded JavaScript fell from 380,190 to 144,978 bytes. Sequential local p75 transition time fell from 482 to 87.8 ms. Local app CPU fell from 1,184.9 to 514.5 ms across the measured transitions and peak RSS changed from 212.1 to 211.3 MiB. In a busier rehearsal, first-visit p75 reached 507.9 ms and exceeded the 500 ms target. Cost and capacity projections for hundreds of tenants require a representative hosted pilot. [Raw evidence and method](LABBILY_PERFORMANCE_COMPARISON.md)

Backend regression, database restore, keyboard interaction, role-aware navigation, Arabic/English layout and synthetic workload evidence are recorded in the testing report. Commercial approval, real Meta and model-provider operations, field Web Vitals, assistive-technology acceptance and representative hosted cost remain open. Original private Work files and the raw Flovoo HAR/Wappalyzer exports were unavailable. [Testing report](LABBILY_TESTING_REPORT.md) · [Requirements and residual gaps](docs/project-knowledge/TRANSFORMATION_ACCEPTANCE.md)

## Decision requested

Review the staging experience and paired benchmark, accept or defer the operating gates, and approve the release order and rollback window separately. External sends, real collection and production changes require explicit owner direction. [Deployment and rollback](LABBILY_DEPLOYMENT_READINESS.md)

Vercel also returned hosted observations. Over the first five hours per preview, #41 served 139 invocations using 3,991 ms total CPU and up to 227 MB. The #43 preview served 31 invocations using 947 ms and up to 226 MB. Mean CPU per invocation was 28.7 and 30.5 ms respectively. Different incidental workloads prevent attributing this difference to the code change. [Performance evidence](LABBILY_PERFORMANCE_COMPARISON.md)

The protected staging candidate accepted both synthetic role logins and returned the expected identities. The tenant could read its own directory and received 403 at the provider entry. The provider could open its own account page. Both sign-outs succeeded. Staging access for the fixtures was disabled afterward. The application and schema are ready for owner review. A production deployment or real upstream operation is a separate decision. [Staging evidence and release sequence](LABBILY_DEPLOYMENT_READINESS.md)

Hosted Chromium verified the tenant’s Arabic mobile contacts-to-calendar journey with zero document requests and the original sidebar intact. The hosted provider browser attempt stopped before form submission. Its authenticated HTTP entry and local end-to-end flows passed. The follow-up on bf0ad7b completed the provider’s hosted English sign-in and rendered the authenticated account page with the expected identity. The reserved provider fixture was disabled afterward. Physical Safari’s combined history/reload sequence remains open.
