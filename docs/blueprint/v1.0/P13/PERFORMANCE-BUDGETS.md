# Proposed local performance budgets (not measured guarantees)
Measure on identical P12/P13 hardware, DB dataset, concurrency, seed and warm/cold states; report p50/p95/p99, n, errors, CPU/RAM/SQL, queue depth and duration. Baseline must be freshly collected after P12 closure. Targets are engineering budgets, revise with documented evidence, never hide regression.

| Metric | Proposed target |
|---|---|
| Durable webhook ack P95, controlled local PG | <=200 ms under nominal load; always under provider 5 s in expected operating conditions |
| Inbound durable commit to visible inbox P95 | <=1 s local, excluding upstream delivery |
| UI send request acceptance P95 | <=500 ms local, excludes provider delivery |
| Throughput | 10k synthetic events, 30/100 tenants; nominal 20 events/s, burst 100/s for 30 s |
| Queue drain | <=120 s after burst in comparable test, otherwise report bottleneck and tune |
| Data loss / duplicate logical effects / cross-tenant leaks | 0 in test |
| Regression | no unexplained >10% degradation vs matched P12 baseline for core journeys |

Size scenarios: 30×100/day, 100×1000/day (all traffic including incoming; estimate outbound separately). Average 0.035 and 1.16 msg/s across 24h are not peak load; use bursts and explicit workload. Do not equate lab throughput to Zernio quota, Neon/Vercel bills, field latency or production SLA. Use Retry-After, fair tenant queues, bounded reconciliation and existing process-local circuit limits. No external load tests.

## Follow-up load
See FOLLOWUP-ANALYTICS.md for due-to-claim lag target, declared capacity, 10k events/100 tenants, recovery and no duplicate effects. Measure separate from transport. All thresholds are targets, not observed results.

## Revision 1.2
Measure history reconciliation, duplicate echo handling and review updates alongside existing mixed workload. Bound import batch size/cursors and respect provider account-specific throughput (Coexistence documented 20 msg/s ceiling, not an internal target). Test TikTok quota races with synthetic data. Separate local latency from external acceptance and delivery.

Experience checks — report first-visible-item position, unchanged selected-row geometry, accepted actions per input, reduced-motion parity and render latency during bursts. Separate X upstream sync lag from local render cost. Verify no per-render provider fetches. See MOTION-DESIGN.md.
