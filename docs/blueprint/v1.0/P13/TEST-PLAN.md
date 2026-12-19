# Test plan
Mandatory local: unit/contract tests for each adapter, raw HMAC incl wrong secret and modified whitespace, duplicate/out-of-order events, unknown account, event ID conflict, oversized body, malformed JSON, OAuth callback replay/expiry/cross-tenant, scoped key errors, quota/402, 429 Retry-After, ambiguity/5xx, outage/restart, DLQ redrive, media SSRF/MIME/size, history suppress triggers, bot handoff/echo, opt-out/24h/template gating, duplicate send reservation, permission and reports, disconnect/cutover fencing. Verify DB migrations/restore on SQLite and disposable PG; simulate concurrent duplicate insert and cross-tenant ownership race. Assert no real network by default.

| Test | Dataset | Acceptance |
|---|---|---|
| Duplicate/reorder | 10k events incl 20% duplicates and 10% reordered statuses (fixed seed) | 0 lost valid events, 0 duplicate logical effects, no status regression |
| Tenant isolation | 100 synthetic tenants, deliberately colliding external IDs in separate scopes | 0 cross-tenant read/write/job/realtime leakage |
| Fairness | 1 noisy tenant 50% events, remaining share | bounded queue age; no starvation; compare P12 baseline |
| Recovery | worker kill before/after durable commit, DB transient failure, provider 429/5xx | durable recovery, unknown send not blindly retried |
| Channel E2E | synthetic accounts for all seven channel families, including X and the Google review surface | permitted actions, policy, UI and reports match each surface |
| Browser | existing suite + P13 journeys | no new unexplained failures; AR/EN, RTL, mobile, a11y |
| Live sandbox (optional) | owner-authorized single test number | <=10 messages/run, observed inbound/outbound and receipts; otherwise BLOCKED |

Use actual CI scripts: Python unittest, dedicated PostgreSQL suite, Node test, i18n, npm check, Playwright Chromium/Firefox/WebKit, accessibility and visual comparisons. Confirm exact selectors and environment from repository. Do not count skipped as pass; record preexisting failures with exact matched baseline. Run final clean candidate full gate. Never use live API for load or stress. Evidence template in evidence/TEMPLATE.md.

## Smart Follow-ups mandatory scope
Run FOLLOWUP-TEST-MATRIX.md at new workpacks and final P13.20, including negative policy tests, PG cancellation and idempotency races, AI validation, quota and reports, browser accessibility and mixed load. Separate live evidence from local proof.

## Revision 1.2
Run assigned X scenarios from P13.1 onward, and channel scenarios in P13.17–P13.19 and rerun it with FOLLOWUP-TEST-MATRIX.md at P13.20. Verify X01–X14 plus D01–D10 from EXPERIENCE-TESTS.md, including capability denials; no external test without authorization. Record test counts and conditional live blockers separately.

Each gate covers its workpack-specific UI, UX and motion slice. Include fixture or browser evidence per EXPERIENCE-TESTS.md and MOTION-DESIGN.md. At P13.20 rerun CHANNEL-TEST-MATRIX.md in full with the candidate. P13.21 verifies evidence and open risks.
