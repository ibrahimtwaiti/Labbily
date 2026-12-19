# Follow-up analytics and operating budgets
Use existing P11 report facts and permissions, additive metric namespace. Do not change prior report definitions or duplicate underlying message counts. Deduplicate facts by scoped enrollment/step/provider event. Use exact date range and IANA tenant display timezone; retain UTC. Keep query bounds and pagination.

| Metric | Definition |
|---|---|
| Enrolled | distinct enrollment IDs created in selected cohort |
| Accepted | distinct step occurrences accepted by provider, not delivered |
| Delivered | distinct accepted step occurrences with verified delivered/read receipt |
| Replied | distinct enrolled contacts/enrollments with qualifying reply after first accepted follow-up and before termination or configured attribution limit; report enrollment-based denominator |
| Goal achieved | distinct enrollments with trusted goal event within attribution limit; dedupe by event ID |
| Reply rate | replied enrollments / enrollments with >=1 accepted follow-up in same mature cohort |
| Goal rate | goal-achieved enrollments / eligible enrolled cohort; show attribution window and pending count |
| Blocked/failed/unknown | distinct step occurrences classified by reason, separately from cancellations |
| Cost | estimated reservation vs actual provider/Meta charges reconciled when authorized; never present estimate as invoice |

Report reply/conversion association, not proof of causal lift. Defaults: attribution up to sequence expiry (72h proposed); display cohort maturity and denominator; zero denominator => N/A. Preserve contact deletion/anonymization and access restrictions. Audit exports.

Quota: reserve atomically at dispatch before transport, count accepted/in-flight/unknown conservatively until reconciled, release only documented non-acceptance. Existing global/account/tenant/contact cap and marketing consent wins. Prevent campaign/workflow/follow-up overlap via shared dispatch policy. Paid templates and AI calls disabled without budget. Add `followup` purpose/source to existing usage ledger if supported; no separate billing service. Per-tenant kill switch, operator alerts on unknown outcome/backlog, no PII in telemetry.

Performance targets (proposed; verify controlled baseline): 10k synthetic mixed events / 100 tenants, p95 due-to-claim <= max(2 configured worker polling intervals, 5s) under declared available worker capacity; record polling and queue lag separately from provider latency. At overload document backlog and bounded recovery; no fabricated real-world throughput. No duplicate dispatch effects, no cross-tenant reads, no lost durable accepted events in test. Compare CPU/SQL and existing P12 UX before/after under same workload. External sandbox tests only within separately authorized limits.
