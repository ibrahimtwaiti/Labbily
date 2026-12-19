# 09 | Acceptance, verification & release gates
R: S9 §26 and work rules; P: additional workspace criteria. All statuses initially Not Verified — design only. Every implementation references feature ID and exact test command/result/commit. Unit + integration + E2E based on risk; deterministic fixtures allowed in tests only, not product UI substitute. Live services require approved sandbox/account permissions.

| ID | Scenario | Pass evidence |
|---|---|---|
| T01 | Linear automation no AI | trigger->condition->send/update, expected state, zero OpenAI calls |
| T02 | Branching | true/false/default paths typed, only eligible branch executes |
| T03 | Parallel/join | two branches, retry/dedup, merge exactly once |
| T04 | Standalone AI | published agent eligible channel, knowledge-backed result, single response |
| T05 | Workflow -> agent | pinned version, typed result, no direct duplicate send |
| T06 | Agent -> workflow | tool allowlist + schema + approval where needed |
| T07 | Sub-workflow | parent correlation, budget and depth, typed return |
| T08 | Human handoff | take over increments epoch, late send rejected, summary/notification |
| T09 | Wait/reply | persist waiting state, match correct reply, resume once, timeout branch |
| T10 | Transient failure | bounded retry with backoff, idempotency key preserved |
| T11 | Worker loss | restart after checkpoint, no duplicate irreversible effect |
| T12 | Duplicate delivery | identical inbound event twice, one message/run |
| T13 | Recursion | static circular dependency invalid and runtime depth/cost guard |
| T14 | Tenant isolation | two tenants, denial across API, query, WS, job, RAG, file, logs |
| T15 | Entitlements | limit enforced server-side atomically under concurrent requests |
| T16 | Conflict | human/AI/two workflows race, only authorized send owner |
| T17 | Traditional workflow | verify OpenAI client invocation count 0 |
| T18 | Regression | preserve all existing valid features and recent commits |
| T19 | Auth/org switch | invite, expiry, role, cached tenant state purge, deep link denied |
| T20 | Inbox | list/filter/unread/search/pagination/drafts, provider status out of order |
| T21 | CRM | import mapping/duplicates/partial result/export injection, stage/tag updates |
| T22 | Channel policy | window boundary, template validation, blocked/opt-out, disconnected, capability mismatch |
| T23 | Meta sandbox | connect verified account, webhook auth, inbound/outbound, delivery, revoke/reconnect; blocked if external approval absent |
| T24 | Campaign | snapshot audience, opt-out recheck, scheduled/dedup, sequence stop-on-reply |
| T25 | API/webhook | auth scope, rate, signature/replay, stable idempotency and bounded retries |
| T26 | UI | keyboard navigation, RTL/LTR, dark/light, responsive, loading/empty/error, no marketing CSS regressions |
| T27 | Billing | usage reserve/settle/reconcile, no double charge, payment webhook if approved |
| T28 | Security | prompt injection, SSRF redirects, upload validation, secrets redacted, role downgrade |
| T29 | Migrations | staging snapshot backfill, counts/constraints, reversible compatible rollout, restore test |
| T30 | Performance | same dataset/scenario metrics from 08; CPU/DB/queue idle before/after; no unwarranted polling |
| T31 | Support/settings | role-scoped tickets/log/notifications, quiet hours, settings persisted |
| T32 | Knowledge | reindex unchanged skip, deleted data inaccessible, tenant-specific chunks, source failure old version retained |
| T33 | Automation UI | graph editing keyboard/pan/zoom/undo/copy/paste, typed edges, import validates, version rollback |
| T34 | Marketing guard | baseline public paths/assets/content/layout unaffected; compare targeted diff and screenshots/smoke when shared components changed |

## Gate checklist
P0: record latest SHA/open PRs/AGENTS/current modules/commands and scope exclusions; map existing/partial/not implemented; confirm no obsolete branch. P1–P6: per feature IDs, unit/contract + affected integration/browser tests, migration safety, build/lint/types, no unresolved critical bugs. P7: full cross-module suite once on latest integrated candidate, staged real provider gates, performance/idle/backup/rollback/security; list residual external blockers explicitly. Do not deploy until owner approves, do not overwrite newer commits. Merge/release instructions must reference actual commit, no blanket claim "done".

## Evidence format
Feature ID | status (Implemented & Verified / Implemented but Not Verified / Partially Implemented / Blocked / Not Implemented) | code path | test/result | SHA | limitation. Use short logs; link actual CI rather than pasting logs. If an external test isn't available, mark Blocked/Not Verified and continue independent work; no bypassing security. Tests failing -> fix root cause; no removal of assertion to pass. Avoid repeated full suites on tiny edits; targeted first, gate suite when meaningful integration changes, final full suite once on release candidate.
