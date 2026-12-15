# Quality gates · P13_REVISION
All gates require actual candidate SHA, commands/counts, scope and evidence; external tests stay separate and blocked when unauthorized. No passed gate from prose alone. Every gate requires the assigned experience check, its UI, UX and motion evidence and any listed X cases. Run the scoped slice at its producer and rerun end to end at Z-Q21. Use evidence/TEMPLATE.md.

| Gate | Pack | Evidence needed | Experience and channel cases |
|---|---|---|---|
| Z-Q01 | P13.0 | Native runner unit tests, phase history diff and package validation; no external operations. | Z097 · Baseline and task inventory · D01 D03 D08 |
| Z-Q02 | P13.1 | Source ledger, capability contract, baseline test summary and commercial blocker register. | Z098 · Capability truth · D01 D02 · X01 X02 |
| Z-Q03 | P13.2 | Adapter contract tests, migration upgrade/restore, existing direct-provider regressions, tenant negative tests. | Z099 · State contract · D02 D03 |
| Z-Q04 | P13.3 | Mocked onboarding, CSRF/state replay, cross-tenant account spoof, disconnect and recovery; browser tests. | Z100 · Connection wizard · D01 D02 · X01 X02 X03 |
| Z-Q05 | P13.4 | Signed fixture contract, malformed/replay/cross-tenant attacks, PG concurrency and 10k synthetic event test at final gate. | Z101 · Event timeline · D03 · X04 X05 |
| Z-Q06 | P13.5 | Offline mock/contract tests mandatory; optional authorized sandbox evidence separately recorded, zero real sends by default. | Z102 · WhatsApp reply · D03 D04 |
| Z-Q07 | P13.6 | Mocked signup/template/media/campaign tests; capability parity matrix; no actual WABA or spend. | Z103 · Templates and media · D04 D05 |
| Z-Q08 | P13.7 | Per-platform fixtures and capability-negative tests, mock OAuth lifecycle, dedupe history and tenant grants. | Z104 · Channel identity · D02 D03 D06 · X05 X06 X07 X08 X09 |
| Z-Q09 | P13.8 | Playwright journeys, accessibility, visual evidence compared with accepted P12 baseline; no marketing changes. | Z105 · Everyday workspace · D01 D02 D03 D04 D06 · X03 X08 X10 |
| Z-Q10 | P13.9 | Deterministic workflow and AI stub tests, race/handoff, double-send and cross-tenant retrieval tests. | Z106 · Human handoff · D04 D07 |
| Z-Q11 | P13.10 | Pricing boundary/unit tests, ledger reconciliation, report parity and tenant filtering; compare estimates vs provider usage only if authorized. | Z107 · Usage clarity · D05 D09 · X11 X12 |
| Z-Q12 | P13.11 | Disposable PG load report, controlled baseline comparison, restart/chaos tests and metrics redaction review. | Z108 · Degraded service · D03 D08 |
| Z-Q13 | P13.12 | Mock cutover/rollback race tests, portable export and restore evidence; explicit unverified migration caveats. | Z109 · Migration and recovery · D02 D08 |
| Z-Q14 | P13.13 | Disposable PostgreSQL/SQLite migration and policy table tests; cross-tenant denial, draft/publish validation, DST, 24-hour boundary and opt-out tests. | Z110 · Eligibility · D05 D07 |
| Z-Q15 | P13.14 | Concurrent PG worker tests with duplicate/out-of-order events, reply-versus-send, opt-out, restart, ambiguous timeout and kill-switch races; no external calls. | Z111 · Dispatch lifecycle · D07 D08 |
| Z-Q16 | P13.15 | Playwright AR/EN light/dark desktop/tablet/mobile; axe/focus, cross-tenant actions, mock malformed AI output, manual fallback and no auto-publish/send. | Z112 · Follow-up builder · D04 D05 D07 |
| Z-Q17 | P13.16 | Analytics fixture reconciliation, concurrent quota tests, full follow-up matrix, mixed workload report, rollback rehearsal; live readiness explicitly unverified unless authorized and observed. | Z113 · Insights · D09 |
| Z-Q18 | P13.17 | Mock QR/onboarding and refusal paths; concurrent PG echo/history/live race and handoff tests; cross-tenant denial; phone disconnect with valid token; rebind recovery and policy tests. Authorized eligible live pilot separately, no claim of full history or commercial approval. | Z114 · Coexistence · D01 D02 D03 D07 |
| Z-Q19 | P13.18 | Mock eligible and ineligible OAuth, account replacement, 48h and 10-message boundaries, simultaneous sends, comment versus DM authorization, opt-out and no proactive initiation; AR/EN browser and cost tests. | Z115 · TikTok eligibility · D04 D06 D08 |
| Z-Q20 | P13.19 | Mock multi-location grants and revocation, new/update duplicate events, pagination and public reply/delete, negative DM/follow-up tests, AI draft-only, metric reconciliation and X public/private separation tests; verify full channel matrix before integrated gate. | Z116 · Review workspace · D06 D09 |
| Z-Q21 | P13.20 | Full candidate reports and requirement coverage; 0 unresolved critical/high security issues and 0 new unexplained regressions. | Z117 · Integrated experience · D01 D02 D03 D04 D05 D06 D07 D08 D09 D10 · X01 X02 X03 X04 X05 X06 X07 X08 X09 X10 X11 X12 X13 X14 |
| Z-Q22 | P13.21 | Closure report and SHA-bound evidence, native status, no unauthorized external actions. | Z118 · Operational acceptance · D10 |

Final stop: local verification is not commercial release. Record each live/commercial blocker and exact conditions. Root policy remains binding.
