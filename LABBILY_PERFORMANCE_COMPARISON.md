# Measured workspace performance

Three repetitions cover both roles on an English desktop and Arabic mobile viewport. Each revision has 12 fresh authenticated journeys, 48 actual clicks and six synthetic ticket updates. The baseline provider uses the original authenticated workspace. The candidate provider enters through the dedicated provider portal. Both traverse the same organizations and operations tasks. The tenant journeys alternate between contacts and calendar. The observer stops the route clock when the destination data is present on an animation frame. Cold HTML, script bytes and LCP refer to direct signed-in deep links. [Protocol and reproduction](LABBILY_PERFORMANCE_BASELINE.md)

## Paired workload

| Measure | V1.3 | Candidate |
|---|---:|---:|
| HTML document requests, 48 clicks | 48 | 0 |
| Startup loading states | 48 | 0 |
| Visible body-level activity indicators | 0 | 0 |
| Clicks preserving the original sidebar | 0 | 48 |
| Clicks preserving the original header | 0 | 48 |
| Route time p75, ms | 482 | 87.8 |
| Route time p95, ms | 995.5 | 184.8 |
| First destination p75, ms | 618.3 | 140.9 |
| Revisit p75, ms | 391.2 | 78.8 |
| API requests | 216 | 96 |
| Mean API requests per click | 4.5 | 2.0 |
| Completed API reads p75, ms | 51.0 | 19.54 |
| Cold HTML TTFB p75, ms | 13.1 | 10.3 |
| Cold decoded JS per journey, mean bytes | 380190 | 144977.5 |
| Cold script requests per journey, mean | 20 | 8.5 |
| SQLite statements across transitions | 480 | 156 |
| Process CPU across transitions, ms | 1184.9 | 514.5 |
| Lifetime peak RSS, MiB | 212.1 | 211.3 |
| Initial document LCP p75, ms | 1236 | 452 |
| Document CLS p75 | 0 | 0.0 |
| Document CLS maximum | 0.00067 | 0.00070 |
| Observed long tasks | 67 | 19 |
| Internal note to changed SSE event p75, ms | 2990.1 | 2999.9 |
| Third-party requests on internal clicks | 0 | 0 |

The final pair ran sequentially on the same host and matched the product fingerprint listed below. Host load varied during the functional test campaign. An earlier run on the preceding UI snapshot recorded first-visit p75 of 507.9 ms, revisit p75 of 170.6 ms, and peak RSS of 228.7 MiB. Timing and peak allocation vary across runs. Document requests, retained node counts, API reads and SQL statement counts were the same in both candidate measurements.

## Breakdown by role and viewport

| Role and screen | Route p75 ms, before → after | API requests, before → after | SQL statements, before → after | Decoded cold JS KiB, before → after |
|---|---:|---:|---:|---:|
| tenant/desktop | 614.6 → 110 | 60 → 24 | 150 → 36 | 371.28 → 175.91 |
| tenant/phone | 628.6 → 112.9 | 60 → 24 | 150 → 36 | 371.28 → 120.29 |
| provider/desktop | 331.2 → 71.2 | 48 → 24 | 90 → 42 | 371.28 → 162.87 |
| provider/phone | 327.3 → 72.7 | 48 → 24 | 90 → 42 | 371.28 → 107.25 |

## Interpretation

The candidate preserved the original header and sidebar on 48 and 48 clicks respectively. Total API requests fell by 55.6% and instrumented SQLite statements by 67.5%. Cold decoded JavaScript fell by 61.9%. These counts describe the named routes and fixture size.

The candidate recorded 24 fresh cache hits and 0 misses during the measured transitions, a 100.0% hit rate among eligible cache lookups. Provider operational reads remain network-only. A direct link loads one HTML document as expected. A revisit includes a mixture of cache-eligible reads and required network checks, so the revisit distribution measures the user journey rather than the pure cache implementation.

Cold LCP and CLS are lab samples. Event Timing reported duration on 12 candidate document snapshots. A 12-journey headless sample cannot establish field INP, field LCP or a population-level SLO. The mobile scenario uses a narrow Chromium viewport on the same CPU. SQL counts use SQLite tracing and exclude transaction controls. PostgreSQL correctness is verified separately. CPU is local FastAPI process time, and peak RSS includes process startup. Concurrent host activity and loopback scheduling affect latency and long tasks.

| Engineering target | Result | Evidence boundary |
|---|---|---|
| Zero additional HTML, startup loading and unnecessary chrome recreation | Implemented & Verified | Both roles and screen sizes in the paired workload. |
| Cold route response below 500 ms | Implemented & Verified | First destination p75 140.9 ms on loopback. Individual outliers remain in the raw samples. |
| Cached route response below 200 ms | Implemented & Verified | Revisit p75 78.8 ms. Results combine cached and protected reads. |
| LCP ≤ 2.5 s and CLS ≤ 0.1 at p75 | Implemented — Pending External Verification | Local initial LCP 0.452 s and document CLS p75 0.0. Field distributions require a pilot. |
| Field INP ≤ 200 ms | Blocked | Capturing a representative real-user distribution requires authorized traffic. |
| Reduce Vercel CPU and Neon resource consumption | Implemented — Pending External Verification | Local FastAPI CPU, peak RSS and SQLite statement counts are measured above. |

A finite SSE transport delivered all six changed ticket events on each revision. Approximately three seconds is consistent with the server polling cadence. This measurement starts when the synthetic internal note is acknowledged. It excludes external provider ingestion and measures a native SSE consumer rather than UI repaint. Check active concurrency and reconnect load during a pilot.

Hosted Vercel billed CPU, byte transfer, function invocations, Neon pool occupancy, customer field INP and monetary savings need an authorized, representative hosted workload. No measured production cost delta is available. The candidate uses the existing hosting and database subscriptions.

## Evidence and reproduction

The raw evidence records revision, the SHA-256 fingerprint of all product files under `labbily/`, normalized timings and per-journey counters. The fingerprint identifies the exact measured tree even when the Git commit field precedes local worktree edits.

| Source | Product fingerprint |
|---|---|
| Baseline | `bdce3d4616c8c6a93b0fe93daadc3c8e65d8272af8174ca9c03d7be5ac289748` |
| Candidate | `b954043a9de146018a0bb04ff312f83c1cacc5132afdaabe03de60714f21fb55` |

```sh
node scripts/benchmark_navigation.cjs --repo . --providerPortal --port 21943 --rounds 3 --output docs/performance/navigation-transformation.json
python scripts/summarize_navigation.py docs/performance/navigation-v13.json docs/performance/navigation-transformation.json
```

[Baseline observations](docs/performance/navigation-v13.json) · [Candidate observations](docs/performance/navigation-transformation.json) · [Benchmark harness](scripts/benchmark_navigation.cjs)

## Hosted preview observations

Vercel reported the following for the first five hours after deployment creation, in UTC. The windows are equal in length. Traffic and request mix differed between windows.

| Deployment revision | Time window in UTC | Invocations | Total CPU | Peak CPU per invocation | Peak memory |
|---|---|---:|---:|---:|---:|
| #41 d1a9ff8f | 28 Nov 14:47–19:47 | 139 | 3,991 ms | 139 ms | 227 MB |
| #43 13a19b75 | 29 Nov 20:20–30 Nov 01:20 | 31 | 947 ms | 125 ms | 226 MB |

Mean CPU per invocation was 28.7 ms and 30.5 ms respectively. These are actual hosted observations under incidental preview traffic. They cannot establish a per-user saving or a monthly bill projection. The local paired workload remains the controlled comparison.
