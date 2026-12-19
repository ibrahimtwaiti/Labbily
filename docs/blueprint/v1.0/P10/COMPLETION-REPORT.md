# P10 — completion report

Branch `docs/blueprint-v1.0`, PR #51 open and not merged; `main` unchanged at `4a2bf5f`. Nothing was deployed to
production and no production database was migrated. The scope and order are in `MASTER-ORIGINAL.md` and
`workpacks.json`; `progress.json` records the verified checkpoints. Each line below links to the record that holds the
full evidence, so this report does not repeat it.

## 1. Workpacks completed
| Workpack | Checkpoint (gated code) | Record |
|---|---|---|
| P10.0 intake | `2a42f0f` → `35a3038` | `INTAKE.md` |
| WP-00 LTEES | `a3af572` | `docs/development/AI-TOOLCHAIN.md` "P10 — LTEES", `tools/ai-engineering/README.md` |
| P10.1 architecture audit | ADR-002/003/004 | `ARCHITECTURE-AUDIT.md` |
| P10.10 infrastructure evaluation | ADR-005 | `INFRA-EVALUATION.md` |
| P10.2–3 design system and typography | `7a9973b` | ADR-003, ADR-006 |
| P10.5 components and mentions | `3a824b5` | STATE.md P10 |
| P10.6 navigation and lifecycle | `8cc5735` | STATE.md P10 |
| P10.4 inbox | `1915a7a` | `MESSAGE-ORDERING.md`, STATE.md P10 |
| P10.7 date and time picker, organization timezone | `671e59a` | STATE.md P10 |
| P10.8 template library | `d9e2aba` | `META-CONTRACT.md` |
| P10.9 functional development | `10fffc4` | `GAP-MATRIX.md` |
| P10.10 infrastructure implementation | `c89d95e` | ADR-005 |
| P10.12 quality, security, performance | `2fec078` (+ `788c670`) | `QUALITY-GATE.md` |
| P10.14 staging | `788c670` deployed | "Staging" below |

P10.11 (skills, agents, tools) and P10.13 (automatic progression) are working rules, not separate deliverables:
section 18 and LTEES cover them.

## 2. Problems found
Engineering, each fixed with a regression test (`QUALITY-AUDIT.md` rows 13–16):
- messages created in the same second could reorder (row 13);
- a late webhook repeated day separators (row 14);
- a resting pointer took the template preview away from keyboard focus after a repaint (row 15);
- the inbox time test compared the list with the first note instead of the latest, and failed across a minute boundary (row 16, a test defect).

Design and architecture (from `ARCHITECTURE-AUDIT.md`):
- Channels CLS was 0.297;
- workspace CSS was 305 KB per screen, against 144 KB before P8;
- 55 legacy `modal()` dialogs;
- the public stylesheet's 65 px heading and 12 px field padding leaked into the workspace;
- 2 database connections were opened per authenticated call;
- a collapsed mention field, caused by `contain:inline-size` in a flex row.

## 3. Architecture decisions
| ADR | Decision | Reason |
|---|---|---|
| ADR-002 | Evolve the frontend in place: ES modules and esbuild, safe `html` templating, one component system. No framework rewrite. | Measured: the screens are API-bound, not framework-bound. A rewrite would replace 100+ browser specs at once. |
| ADR-003 | A workspace stylesheet set without the marketing sheets, `@layer`, and one token source. | Overrides between the public and workspace sheets caused the size and padding leaks. |
| ADR-004 | Keep the FastAPI monolith, with typed request models. Measure connection cost before changing data access. | The monolith is not the bottleneck; connection churn is. |
| ADR-005 | Keep Vercel and Neon. Reuse one connection per worker thread and report it in `Server-Timing`. | The move gave −20 connections per inbox screen and 2× throughput at the same backends. No new service and no cost. |
| ADR-006 | Two variable type families scoped to the workspace, one type scale from 11 to 22 px, and 32/36 px controls. | It cut the number of type sizes per screen from 11 to 7. Marketing pages load none of the new fonts, which is tested. |

## 4. Technologies added or replaced
Added:
- Noto Sans Arabic and Plus Jakarta Sans, as variable subsets (ADR-006);
- `Server-Timing` responses;
- the LTEES tooling (`tools/ai-engineering/`: index, test selection, reports, checkpoints, policy guard);
- `type_scale.py`, `arch_metrics.py`, `request_profile.py`, `route_latency.cjs`.

Replaced:
- the legacy `modal()`/`openFormDialog` markup → V3 dialogs;
- per-call database connections → per-thread reuse;
- random message ids → time-ordered ids.

No framework, service or vendor change.

## 5. Visual and functional improvements
- **Inbox:** the composer is 141 → 73 px; the thread header is 64 → 56 px.
- **Navigation:** a route placeholder at the final heading size, and a skeleton after 120 ms.
- **Pickers:** a compact date and time picker.
- **Selects and mentions:** a clearable select and a searchable people picker for mentions and assignees.
- **Templates:** a template library with favourites, filters and preview.
- **Duplicates:** workflows and agents can be duplicated as drafts.
- **Inbox filters:** an inbox campaign filter.
- **Timezone:** the organization timezone drives reports, quiet hours, SLA and recurring tasks.

## 6. Design system and identity
The Signal tokens and colours are kept. P10 replaced the type, density and stylesheet architecture: ADR-003 and ADR-006.
The marketing site and its files were not changed.

## 7. Old components replaced
- `modal()` and `openFormDialog` → V3 dialog: header, scrolling body, footer, phone bottom sheet, unsaved-changes guard, focus return.
- Native selects in shared forms → V3 select and `peopleSelect()`.
- The bare in-flight `<h1>` and the 140 px spinner → heading placeholder and skeleton.
- The old date picker → the compact picker.

## 8. Fonts and sizes
- Type scale: 11, 12, 13, 14, 16, 18, 20 and 22 px, checked by `type_scale.py --check`.
- Controls: 32/36 px, and 40/44 px on touch.
- Layout: topbar 48 px, rail 232 px, card padding 16 px.
- Families: Noto Sans Arabic and Plus Jakarta Sans.
- Before/after metrics are in ADR-006.

## 9. Conversation space, before → after
| Measure | Before | After |
|---|---|---|
| Messages' share of the viewport, 1440 px | 72 % | 77 % |
| Messages' share of the viewport, 390 px | 65–67 % | 73 % |
| Composer, one line, desktop | 141 px | 73 px |
| Thread header | 64 px | 56 px |

## 10. Template library
- **One library** for synced, starter and draft templates, with named or positional variables.
- **Browsing:** favourites (migration 034), industry and account filters, keyboard preview, and "Use as a draft".
- **Meta submission:** sends named examples for body, header and URL (`META-CONTRACT.md`).
- **Where approved templates appear:** in the inbox sender, which reopens a closed 24-hour window, and in automations and campaigns.

## 11. Functions and systems developed
- Duplicate as draft, for workflows and agents.
- A campaign filter in saved inbox filters.
- The organization timezone (`db.tenant_zone`).
- A stable message order, documented in `MESSAGE-ORDERING.md`.
- Template favourites.

`GAP-MATRIX.md` classifies all 99 catalogued features: 70 verified, 16 partial, 11 gated and 2 missing.

## 12. Infrastructure changes
- Per-thread PostgreSQL connection reuse. Setting `LABBILY_DB_REUSE=0` rolls it back.
- `Server-Timing` on API responses.
- Migration 034, which is additive, was applied to the staging database only.
- No new service, environment variable, project setting, domain or plan.

## 13. Architecture and security improvements
- **Duplicate endpoints:** two-tenant and role negative tests (other organization 404, sales 403), and the agent cap is checked under the organization lock.
- **Mentions:** a mention of another tenant, an unknown, inactive or ineligible user, or a non-assignee from sales returns 422 and changes nothing.
- **Security review:** the review of P10.8–P10.10 found no blocking issue.
- **Policy guard:** fails closed. It now asks the owner only for one exactly scoped Preview deployment: this project, this branch, the CI-verified SHA, and the committed `staging-authorization.json`. Production, environment, alias, domain, protection, deletion and billing writes stay denied (35 cases in `tests/test_ltees.py`).

## 14. Performance, before → after
Same machine; Lighthouse median of 3 runs on 13 screens; baseline `ee41464` against `2fec078`.

| Metric | Before | After |
|---|---|---|
| Lighthouse score | 98 | 98 |
| Channels CLS | 0.297 | 0 |
| LCP | 1068 ms | 1071 ms |
| Requests | 40 | 40 |
| JS | 285 KB | 298 KB |
| CSS | 305 KB | 337 KB |

Server, local PostgreSQL:

| Metric | Before | After |
|---|---|---|
| New connections per inbox screen | 20 | 0 |
| Median latency | 11.9 ms | 3.4 ms |
| Throughput, 8 callers | 131 requests/s | 253 requests/s |

Not measured: INP, memory, DOM size.

## 15. Load tests
No load test against a hosted environment was run, because it would cost compute and staging is shared. The local
concurrency bench (8 parallel callers, ADR-005) is the only throughput evidence.

## 16. Cost impact
None added. Staging reused the existing Neon staging project and the existing Vercel project's Preview deployments.
`INFRA-EVALUATION.md` records the production trade-off for the owner: the every-minute Neon trigger keeps compute awake.

## 17. Tests and actual results
The full gate on `2fec078` (`QUALITY-GATE.md`):

| Suite | Result |
|---|---|
| Python | 454 |
| Node | 22/22 |
| Chromium | 171 |
| Firefox | 165 |
| WebKit | 160 |
| axe | 168/168 |
| Visual | 168/168 |
| PostgreSQL | 36 with reuse on, 28 with reuse off |

- **CI** was green in all nine jobs on `2fec078` and on `788c670`.
- **Staging gate** on `d3a9a8d`: LTEES 37/37 and the inbox conversation spec 11/11.

## 18. Skills used and added
**Used, by CLAUDE.md routing:**
- frontend-design, design-critique, design-system, accessibility-review and ux-copy;
- the labbily-ui, rtl, saas-security, quality-engineering and token-efficiency skills;
- code-review and security-review;
- the Playwright Test agents.

**Added or changed in P10:**
- LTEES (WP-00) and its policy-guard hook in `.claude/settings.json`;
- two new known-cause rows in `labbily-quality-engineering`: hover refresh, and the clock-boundary extension.

## 19. Commits and PRs
- **PR:** P10 opened no PR; all work is on PR #51.
- **Checkpoint commits:** listed in section 1 and in `progress.json`.
- **Staging commits:**
  - `781637c`: STATE;
  - `d3a9a8d`: guard and authorization record;
  - this report's commit.

## 20. Before/after screenshots
- **Type, density and components:** 140 before/after pairs (ADR-006).
- **Visual baselines:** rebuilt at `2fec078` after a side-by-side review against `ee41464` (166/168 differ by 2–8 %, all intended).
- **Where the images live:** screenshots stay in `qa-reports/` and CI artifacts, not in Git.

## 21. Staging
Protected Preview of the exact candidate `788c670e15a8fd9245884492ec2d4bce483249e0`, deployment `dpl_FXfALe3mZ1oAwtwwPUa6RZD13nFc`. The URL is given in chat only.

- **Authorization:**
  - The owner approved on 2026-12-09.
  - The guard asked, and the owner confirmed the exact request.
  - The guard was checked live:
    - the exact request → ask;
    - `target=production` → deny;
    - another SHA → deny.
- **Deployment:**
  - State READY.
  - Commit SHA `788c670`, ref `docs/blueprint-v1.0`, target preview.
  - Only the branch's own alias. Production domains are unchanged.
  - Vercel SSO protection is on for previews.
- **Database:**
  - `labbily_p9_preview` on the staging project `wasla-v2-staging`, at schema v33.
  - Migration 034 ran once, before the deployment, and was not repeated.
  - 128 tables, identical to the local `migrate()`.
  - Synthetic data only: 2 tenants, 7 users.
- **Isolation:**
  - The deployment's health request opened one session, as the DML-only `labbily_p9_runtime` on `labbily_p9_preview`.
  - That role cannot truncate, create schemas or elevate.
  - `db.pg_url()` accepts this pair only for this branch, and hosted deployments refuse `migrate()`.
- **Runtime:**
  - `/api/health/ready` → 200, version `2.0.0-rc.4`, with a database round trip in `Server-Timing`.
  - CSP, HSTS, `noindex` and `X-Frame-Options DENY` are present.
  - Signed out, `/api/me` and `/api/v2/template-favorites` → 401.
  - `/app/inbox` → 200.
  - Served asset hashes equal the candidate's (template engine, sender and library; service).
  - No runtime errors on this deployment.
- **Not run from this session:** the signed-in journeys.
  - They need a session behind SSO, and an SSO bypass is a protection change the guard keeps denied.
  - Journeys for the owner, with the synthetic demo users:
    - sign in;
    - inbox notes and times;
    - template favourites (034) and the library;
    - duplicate a workflow or agent as a draft;
    - the date picker;
    - a cross-tenant check with `demo-isolation`.

## 22. Rollback plan
| Change | Rollback |
|---|---|
| Connection reuse | `LABBILY_DB_REUSE=0`; no code change |
| Migration 034 (staging) | Additive only: table `template_favorites`, columns `service_templates.category` and `wa_template_drafts.components` with defaults. Drop them and delete `schema_migrations` row 33 to return to v32 (code before `d9e2aba` ignores them, so leaving them is also safe). Nothing in production. |
| Staging preview | Redeploy the previous preview, or delete this deployment; the production deployment is untouched |
| Frontend, design, components | Revert the workpack's commits on the branch (each checkpoint is self-contained); the visual baselines of `ee41464` are rebuilt from that commit |
| Policy guard | Revert `d3a9a8d`: the guard returns to deny for every Vercel MCP write |
| Release | Nothing is merged; `main` and production stay at `4a2bf5f` |

## 23. Remaining work and next plan
Owner decisions:
1. Accept the staging preview through the journeys listed in section 21.
2. Merge PR #51.
3. Run production migrations 022–034 (D3).
4. Production deployment.
5. Review the production database endpoint: `OPERATIONS-OBSERVATIONS.md`, 2026-12-09.

Before merge:
- remove the branch-scoped preview pair in `db.pg_url()` and the preview variables (STATE.md P9).

Engineering backlog:
- `GAP-MATRIX.md` "Development backlog": AI-11, IN-03, AU-11, CRM-05, AI-09, WS-11, CH-12;
- fold the P8 CSS layers (−CSS KB);
- make the 200-favourite cap atomic;
- an INP, memory and DOM lab harness.

P11 has not been started.
