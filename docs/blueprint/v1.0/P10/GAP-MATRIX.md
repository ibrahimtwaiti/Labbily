# P10.9 — Blueprint gap matrix and development backlog

Scope: the 99 features in `contracts/feature-catalog.json` (specs 01–07), checked against the code on
`docs/blueprint-v1.0` and the delivery records in `STATE.md` (P1–P10.8). The catalog still says
"Not verified — blueprint only" for every row; this matrix replaces that column. It does not repeat
the P10.1 architecture audit (`ARCHITECTURE-AUDIT.md`) or the spec 09 acceptance matrix in
`RELEASE-READINESS.md` (T01–T34), which it cites.

Status:
- **Verified**: implemented, with automated tests named in the workpack record.
- **Partial**: implemented in part; the gap is named.
- **Gated**: needs something outside engineering: Meta app review or eligibility, a payment provider,
  commercial approval, owner credentials, or an owner decision on a paid model.
- **Missing**: not implemented.

Priority (for the non-gated rows): **P1** high user impact and no external dependency, **P2** useful,
contained, **P3** later or large.

## Summary
| Area | Verified | Partial | Gated | Missing |
|---|---|---|---|---|
| Workspace (WS, 13) | 11 | 1 | 1 | 0 |
| Inbox (IN, 17) | 14 | 2 | 1 | 0 |
| CRM (CRM, 9) | 7 | 1 | 1 | 0 |
| Channels (CH, 14) | 7 | 1 | 6 | 0 |
| AI agents (AI, 16) | 8 | 6 | 0 | 2 |
| Automation (AU, 13) | 12 | 1 | 0 | 0 |
| Campaigns (CA, 6) | 6 | 0 | 0 | 0 |
| Reports (RP, 4) | 2 | 2 | 0 | 0 |
| Billing (BL, 6) | 2 | 2 | 2 | 0 |
| Support (SU, 1) | 1 | 0 | 0 | 0 |
| **Total (99)** | **70** | **16** | **11** | **2** |

## Matrix
| ID | Feature | Status | Evidence | Gap | Priority |
|---|---|---|---|---|---|
| WS-01 | App shell | Verified | P1, P8d shell, org switch (ADR-001), T19 | — | — |
| WS-02 | Sign-up/login | Gated | P1: signup, verify, reset (D5), rate limits | Google OAuth deferred by the owner (2026-12-04) | owner |
| WS-03 | Onboarding | Verified | P1 (`workspace-setup`, migration 020) | — | — |
| WS-04 | Checklist | Verified | P1: checklist from real events | — | — |
| WS-05 | Organizations | Verified | D1 multi-organization, T19; P10.7 organization timezone | — | — |
| WS-06 | Members | Verified | invitations only (owner decision), deactivation hand-over (D6) | — | — |
| WS-07 | Teams | Verified | P1b routing at capacity (PostgreSQL concurrency test) | — | — |
| WS-08 | Channel grants | Verified | D4 single access policy, two-tenant tests (T14) | — | — |
| WS-09 | Activity log | Verified | T31: filters, outcome, correlation, redaction | — | — |
| WS-10 | Quick replies & tags | Verified | P1; P10.8 saved replies fill contact fields | — | — |
| WS-11 | Notifications | Partial | T31 in-app: dedupe, mute, quiet hours (P10.7: member's organization zone), bell | No e-mail or push delivery of notifications | P2 |
| WS-12 | Support | Verified | T31, D6 | — | — |
| WS-13 | Provider admin | Verified | provider console, plans, limits, agent policy, brand | Feature flags and change preview are BL-03 | — |
| IN-01 | Three-pane inbox | Verified | P2, P8e, P10.4 | — | — |
| IN-02 | List/filter | Verified | P2 quick filters, saved views | — | — |
| IN-03 | Advanced filters | Partial | P2: assignee, tag, stage, date, saved views; P10.9 campaign filter, saved with the view (`test_inbox_campaign_filter`, `service.spec`) | No country or custom-field filters; no OR groups (filters combine with AND) | P2 |
| IN-04 | Timeline | Verified | P2 keyed pages; P10.4 ordering (MESSAGE-ORDERING.md) | — | — |
| IN-05 | Compose | Verified | P2 server drafts; P10.4 composer | — | — |
| IN-06 | Audio | Verified | P10.4 voice notes: record in the browser (Opus/Ogg), upload, send as audio (`inbox-composer.spec` "a recorded voice note is uploaded and sent as audio") | — | — |
| IN-07 | Message states | Verified | P2 monotonic status | — | — |
| IN-08 | Message actions | Partial | P2 reply quote, jump, WhatsApp context | Reactions, edit and delete not offered: remote support not verified | P3 |
| IN-09 | Conversation lifecycle | Verified | P2 archive rules | — | — |
| IN-10 | Assignment | Verified | P1b/P2 capacity routing | — | — |
| IN-11 | Bulk actions | Verified | P2, 100 cap, partial report | — | — |
| IN-12 | New conversation | Verified | P6b `22c7e18`; P10.8 template sender reopens a closed window | — | — |
| IN-13 | CRM sidebar | Verified | P2, P9-R | — | — |
| IN-14 | Real-time | Verified | SSE with access recheck; P10.4 reconciliation | — | — |
| IN-15 | WhatsApp groups | Gated | — | Meta eligibility | external |
| IN-16 | Human/AI handoff | Verified | T08, T16 | — | — |
| IN-17 | Media | Verified | signed media | — | — |
| CRM-01 | Contacts | Verified | P2 stage board with revision check | — | — |
| CRM-02 | Custom fields | Verified | P1/P2 | — | — |
| CRM-03 | Stages | Verified | P2 | — | — |
| CRM-04 | Tags/segments | Verified | P1/P2 | — | — |
| CRM-05 | Import | Partial | reviewed CSV import (≤100 rows) | No XLSX, no resumable large import | P2 |
| CRM-06 | Export | Verified | P2 formula escaping, audit | — | — |
| CRM-07 | Notes | Verified | P2 | — | — |
| CRM-08 | Tasks | Verified | P2, P9-R5 advanced tasks, P10.7 organization zone | — | — |
| CRM-09 | Ad attribution | Gated | — | Meta ads data access | external |
| CH-01 | Channel directory | Verified | P3, P10.6; P10-R R5 grouped cards with brand marks and states (`channel-cards.spec`, `test_channel_cards`) | — | — |
| CH-02 | Meta Embedded Signup | Gated | code path exists | Meta app review, owner credentials (T23) | external |
| CH-03 | WhatsApp coexistence | Gated | — | Meta eligibility | external |
| CH-04 | Account health | Gated | token checks, reauthorization alert (P6b) | Live health needs Meta access | external |
| CH-05 | Templates | Verified | P10.8 library, named/positional, submit examples, META-CONTRACT.md; P10-R R2 readable card grid with inline previews | — | — |
| CH-06 | Policy engine | Verified | T22 boundary tests; P10.8 interactive window | — | — |
| CH-07 | Messenger/Instagram | Gated | adapters exist | Meta app review | external |
| CH-08 | Website widget | Verified | P6b web chat, P9-R7 WhatsApp widget; P10-R R6 builder page, phone field required/optional/off, once-per-visit auto-open (`wa-widget-builder.spec`, `test_wa_widget`) | — | — |
| CH-09 | Social comments | Gated | — | Meta permissions | external |
| CH-10 | API keys | Verified | P3, T25 | — | — |
| CH-11 | Webhooks | Verified | P3, T25 | — | — |
| CH-12 | Integrations | Partial | n8n and others through the public API and webhooks | No `http_request`/connector workflow nodes | P2 |
| CH-13 | Ads | Gated | — | Meta ads access | external |
| CH-14 | Meta errors | Verified | P3 `meta_errors.py` | — | — |
| AI-01 | Agents overview | Verified | list, search, create, pause/archive (P5); P10.9 duplicate as an untested draft with its scenarios (`test_duplicate_drafts`, `duplicate-drafts.spec`); P10-R R7 card layout (`flow-agent-cards.spec`) | — | — |
| AI-02 | Identity | Partial | name, description, language, avatar | No agent type (sales, support, booking …) | P3 |
| AI-03 | Model | Partial | provider-level agent policy and model routing | No per-agent model choice or fallback chain: needs an owner decision on models and cost | owner |
| AI-04 | Instructions | Verified | P5 playbook instructions, rules, handover terms, T28 | — | — |
| AI-05 | Behaviour | Partial | tone, language | No length, emoji or avoided-phrase settings | P3 |
| AI-06 | Advanced | Partial | webhook domain allowlist, SSRF guard | No per-agent link and attachment rules | P3 |
| AI-07 | Knowledge | Verified | PDF/DOCX/TXT and URL import, approval, reindex, T32 | XLSX/CSV and sitemap crawl are not supported | P3 |
| AI-08 | Facts | Missing | — | No reviewed fact cards with provenance | P3 |
| AI-09 | Context & memory | Partial | conversation context, summaries | Erasure propagation to summaries not tested | P2 |
| AI-10 | Tools | Verified | follow-up, availability, order, webhook, workflow tools with approval (T06) | — | — |
| AI-11 | CRM auto-actions | Missing | — | Agents cannot fill a missing name, add a tag or move a stage | P2 |
| AI-12 | Channels | Verified | deployment per account, modes suggest/internal/auto/hybrid | — | — |
| AI-13 | Human handoff | Verified | T08, handover terms | — | — |
| AI-14 | Playground | Verified | playground and saved scenarios, test before publish | — | — |
| AI-15 | Versioning | Verified | publish creates a version, runs pinned (T05); an earlier version is restored as a draft, compared with the current draft, then tested and published | Rollback goes through a test on purpose: no direct pointer switch | — |
| AI-16 | Analytics | Partial | reports: AI outcomes; agent costs | No per-agent, per-version breakdown | P3 |
| AU-01 | Workflows overview | Verified | list, search, state filter, versions; P10.9 duplicate as an inactive draft (`test_duplicate_drafts`, `duplicate-drafts.spec`); P10-R R7 two-line titles, compact state, primary Open (`flow-agent-cards.spec`) | — | — |
| AU-02 | Canvas | Verified | P4b, T33 | — | — |
| AU-03 | Node inspector | Verified | P4b | — | — |
| AU-04 | Conditions | Verified | P4a typed DSL, P4b nested builder | — | — |
| AU-05 | Expressions | Verified | P4a fail-closed templates, allowlisted paths | — | — |
| AU-06 | Drafts | Verified | P4b autosave, revision conflict | — | — |
| AU-07 | Versions | Verified | P4b publish, rollback | — | — |
| AU-08 | Templates/import | Verified | P4b | — | — |
| AU-09 | Test | Verified | P4b dry run; P10.8 template node | — | — |
| AU-10 | Runs | Verified | P4a run history, cancel, replay | — | — |
| AU-11 | Scheduler | Partial | delay, wait for reply with timeout | No scheduled trigger or "wait until" node | P2 |
| AU-12 | Simple flows | Verified | linear editor kept (P4b) | — | — |
| AU-13 | Graph runtime | Verified | T09–T13, T16 | — | — |
| CA-01 | Campaign list | Verified | P6a, search and filters | — | — |
| CA-02 | Create campaign | Verified | P6a; P10.8 named values | — | — |
| CA-03 | Schedule/launch | Verified | P6a, P10.7 organization zone | — | — |
| CA-04 | Sequence | Verified | P6a | — | — |
| CA-05 | Status & reporting | Verified | P6a | — | — |
| CA-06 | Cancel/retry | Verified | P6a | — | — |
| RP-01 | Analytics | Verified | P6b | — | — |
| RP-02 | SLA | Verified | P6b; P10.7 business hours in the organization zone | — | — |
| RP-03 | Attribution | Partial | source and stage conversion | Ad attribution is CRM-09 (gated) | external |
| RP-04 | Operations | Partial | automation runs, AI usage | No per-version latency | P3 |
| BL-01 | Plan view | Verified | P6b sandbox plan, honest "no payment collection" | — | — |
| BL-02 | Usage ledger | Partial | atomic reservations, usage counters (T27) | Not an append-only ledger reconciled with vendor usage | P3 |
| BL-03 | Provider admin | Partial | plans, limits, agent policy | No feature flags or change preview | P3 |
| BL-04 | Payment adapter | Gated | — | Payment provider and commercial approval | external |
| BL-05 | Cost categories | Verified | P6b | — | — |
| BL-06 | Referral | Gated | — | Commercial approval | external |
| SU-01 | Support & notifications | Verified | T31, P6b | — | — |

## Development backlog (ordered by priority and impact)
1. **AU-01 / AI-01 duplicate as draft** (P1): copy a workflow or an agent into a new draft in the same
   organization, never active, references re-checked; two-tenant negative tests. *Done in P10.9 (`flows.duplicate`, `agent_api.duplicate_agent`, shared `duplicateDialog`).*
2. **AI-11 CRM auto-actions** (P2): per-agent switches to fill a missing name or e-mail, add an
   existing tag, move a stage; never overwrite what a person entered; every change audited.
3. ~~AI-15 agent rollback~~: already covered by "restore as draft", which keeps the test-before-publish rule. Kept as is (better than a direct switch, which would skip the knowledge re-check).
4. **IN-03 advanced filters** (P2): campaign *done in P10.9*; country (from the phone's calling code) and custom fields next, in the same query that feeds the list.
   list and export, with a parity test.
5. **AU-11 scheduler** (P2): scheduled trigger and "wait until" in the organization timezone, with a DST test.
6. **CRM-05 large import** (P2): XLSX and resumable jobs on the existing worker.
7. **AI-09 erasure** (P2): erasing a contact also clears agent summaries; test.
8. **WS-11 notification e-mail** (P2): reuse `email_jobs`; needs a configured e-mail provider (G).
9. **CH-12 HTTP request node** (P2): reuses `egress.py` (SSRF guard).
10. P3 items above (IN-06 was listed as missing in the first draft; it shipped in P10.4); gated items stay with the owner (Meta review, payments, Google OAuth, models).

## Traceability after P10.14 (2026-12-09)
- **Matrix rows:** no row changed status after P10.9. The counts stay 70 verified, 16 partial, 11 gated and 2 missing.
  The P10.10–P10.14 workpacks changed infrastructure, quality and deployment, not catalogued features.
- **P10.12 quality gate (`2fec078`):** every "Verified" row's tests ran in the full gate (`QUALITY-GATE.md`). The gate
  found one defect, which is now fixed (QUALITY-AUDIT row 15, IN/template sender and the library).
- **Staging (`788c670`, protected Preview, schema v33):** the build serves the same code as the gated candidate (asset
  hashes match). The staging database carries migration 034, so the template favourites (CH/template rows of P10.8)
  have their table there. Checked on staging without signing in: health and database, auth boundaries, the inbox
  shell, isolation, role privileges. The signed-in journeys of the P10 rows are the owner's acceptance step
  (`COMPLETION-REPORT.md` §21): IN notes and times, template library and favourites, AU-01/AI-01 duplicate as draft,
  the date picker, and the cross-tenant check.
- **Backlog:** unchanged from the list above. It is the next development plan once the owner decides on the release.

## Traceability after P10-R (2026-12-10)
- **Rows:** no status changed; the counts stay 70 verified, 16 partial, 11 gated and 2 missing. P10-R refined CH-01,
  CH-05, CH-08, AU-01 and AI-01 (evidence column) and reorganised Settings (R3) without changing catalogued scope.
- **Added outside the catalogue:** Lead Forms (R4, `P10-R/LEAD-FORMS.md`, migration 035): tenant-scoped forms,
  versions and submissions, a five-step resumable wizard and hardened public ingestion. It sits with CRM contact capture
  and CH-11 webhooks but has no catalogue row; add one when `contracts/feature-catalog.json` is next revised.
- **Staging (`b0525c1`, protected Preview, schema v34):** migration 035 applied once; same checks as P10.14 without
  signing in. The P10-R signed-in journeys are the owner's acceptance step (`P10-R/REPORT.md`).

