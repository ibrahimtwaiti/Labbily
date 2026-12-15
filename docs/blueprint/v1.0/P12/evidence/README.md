# P12 evidence and rollback index

[Owner review](../OWNER-REVIEW.md) · [Native checkpoints](../progress.json) · [Decisions and fixed protocol](../decisions/ADR-001-boundaries.md)

The [requirements matrix](../REQUIREMENTS-MATRIX.json) keeps the authored criteria unchanged for LTEES. Its `closure` section records the final owner decision for each requirement. [Final approval and limitations](../CLOSURE.md) cover all rows and corrections. Use progress.json for checkpoint revisions, gate reports and digests.

| Requirements | Workpack / gate | Revision | Evidence and decision | Rollback boundary |
|---|---|---|---|---|
| A01 A02 A03 | P12.0 / E-Q01 | 4de9b4d | [LTEES](../../../../../tools/ai-engineering/README.md), intake cfd859e, P11 closure and guard tests including 153031c | Suspend via phase pointer only after stopping active work. Preserve native progress, historical graphs and guards |
| A04 A05 A06 | P12.1 / E-Q02 | 02e1e43 | [Inventory, gaps and controlled baseline](baseline.md) | Retire inventory script independently, preserve measurements |
| A07 A08 A09 | P12.2 / E-Q03 | d2f4ac0 | [Service input, consent and tenant policy](service-policy.md) | Keep grant enforcement and denial tests if replacing the settings parser or reverting UI text |
| A10 A11 A12 | P12.3 / E-Q04 | e127649 | [Oracle, SQL plans, connection and migration exercise](data.md) | Restore previous aggregate reader, compare oracle, CSV and PG plans |
| A13 A14 A15 | P12.4 / E-Q05 | 3482797 | [Claims, recovery and fairness](queues.md) | Stop workers before switching. Reconcile sending and unknown states, retain fences and live grant checks |
| A16 A17 A18 | P12.5 / E-Q06 | adfabf3 | [Provider policy and failure tests](integrations.md) | Revert circuit with its send adapter. Preserve local denial and ambiguous outcomes |
| A19 A20 A21 | P12.6 / E-Q07 | 5f9af7f | [Authorized stream, fallback and timing](realtime.md) | Restore periodic snapshot path and matching client together. Recheck revocation |
| A22 A23 A24 | P12.7 / E-Q08 | 1db334c | [Component ownership, search pilot and CSS](pilot.md) | Restore component roots, callers and shell CSS inclusion together after dependent UI |
| A25 A26 A27 | P12.8 / E-Q09 | df43f4e | [Navigation, inbox, tasks and chart behavior](core.md) | Restore handlers, responsive drawer and chart renderer as a unit. Rerun polish |
| A28 A29 A30 | P12.9 / E-Q10 | 55e8b53 | [Editor and administration journeys](complex.md) | Roll back affected route modules. Retain safe selection checks and missing-limit semantics |
| A31 A32 A33 | P12.10 / E-Q11 | 57a4c8c | [Resources, timing and cost ledger](resources.md) | Reunite eager renderers, asset map, loader and translation scan. Verify cold navigation |
| A34 A35 A36 | P12.11 / E-Q12 | eb24156 | [Diagnostics, failover and recovery](operations.md) | Restore health projection and metric hooks together. Retain redaction and audits |
| A37 A38 A39 | P12.12 / E-Q13 | 0db1f44 | [Exact CI, stress, regressions and comparison](integrated.md) | Revisit period-row style with its layout check. Repeat responsive QA against saved originals |
| A40 A41 A42 | P12.13 / E-Q14 | See native checkpoint | [Review package and release limits](../OWNER-REVIEW.md) | Correct documentation by follow-up. Keep tested SHA and evidence immutable |

Rollback is a separate operational decision. For coupled changes use reverse dependency order, a reviewed forward fix for security or correctness issues, and the same affected gates. No migration, down migration, new index, paid service or scheduler change was introduced. Schema 37 → 38 and failed DDL were exercised on disposable fixtures only. Never reset branch history, delete audit records or replay uncertain provider effects to roll back code.

LTEES context output across 14 workpacks totals 33,467 characters. This counts generated context only. Repeated read counts and supported session token counters were unavailable. No transcript export, estimated savings or paid inference. The first integrated gate and its replacement are both retained. No unrelated historical gate labels were substituted.

## Accepted corrections and rollback

| Correction | Evidence | Rollback boundary |
|---|---|---|
| P12-C01 · 96ed910 | [V1 removal](../CLOSURE.md#p12-c01) | Reverting this UI change restores retired entry points. Keep current messaging and data intact. |
| P12-C02 · a5c2cce | [Unicode picker](emoji-picker.md) | Restore the composer, lazy assets and styles together. Preserve C01 and existing drafts. |
| P12-C03 · e88b0d2 and f572561 | [Loading, Tajawal and Inter](unified-loading.md) | Revert the application, stylesheet, font and shell changes together. f572561 only synchronizes a browser test. Preserve C01 and C02. |

For a combined rollback, review in reverse order and resolve shared composer dependencies. No data migration is required for these corrections. No rollback was performed. Previous Preview authorizations are consumed.
