# Navigation baseline · V1.3

On the unmodified product revision `d1a9ff8fc2f53abffa5b73eac680b33364ea1eca`, all 48 internal link clicks requested another HTML document. The page displayed the initial loading state on each transition and replaced both header and sidebar. Rendering was fast over loopback, but returning to a previously viewed tab still required the full document, common assets and fresh API reads.

## Measurement protocol

The Playwright harness starts the repository's existing synthetic browser fixture in a temporary SQLite database bound to loopback. Three rounds each cover the tenant administrator and provider, in an English desktop viewport (1440 × 1000) and Arabic phone viewport (390 × 844). Chromium 141.0.7390.37 runs headless on the same Linux host. Each journey opens a new browser context, authenticates against the real local API, navigates directly to its first tab, then clicks four visible sidebar links. Tenant users alternate between contacts and calendar. Provider users alternate between organizations and operations. A provider note is never sent. For realtime measurements a tenant writes an internal note to a synthetic ticket with a version precondition and a native authenticated EventSource open.

Transition time starts at the captured click and ends on the first animation-frame callback with the destination-specific content present. A “first visit” is the first internal link click after the initial deep link. Asset warming triggered by pointer intent can begin before the recorded click. Later clicks revisit one of the two destinations in the same session. The JSON records node identity, requested documents, API request timings, cold document resource sizes, browser performance observers, cache counter deltas where supported and server process counters. All percentiles use nearest rank. No WAN throttling, external account, CDN or production service participates. The phone run tests viewport layout using desktop Chromium. Browser launch restricts DNS to loopback. Fixtures and server lifetime are identical for both revisions.

## Baseline readings

| Measurement | Reading |
|---|---:|
| Internal HTML document requests / clicks | 48 / 48 |
| Startup loading state seen / clicks | 48 / 48 |
| Visible body-level activity indicator / clicks | 0 / 48 |
| Preserved sidebar / header nodes | 0 / 0 of 48 |
| Click through destination render p75 / p95 | 482 / 995.5 ms |
| First visit / revisit p75 | 618.3 / 391.2 ms |
| API requests during navigation | 216 |
| API request to response end p75 | 51.0 ms |
| Cold HTML TTFB p75 | 13.1 ms |
| Mean cold decoded JS bytes / script requests | 380,190 / 20 |
| SQLite statements during transitions | 480 |
| Uvicorn process CPU during transitions | 1,184.9 ms |
| Uvicorn lifetime peak RSS | 212.1 MiB |
| Initial LCP p75 | 1236 ms |
| Maximum CLS | 0.00067 |
| Observed long tasks | 67 |
| Internal note acknowledgment to changed SSE event p75 | 2,990.1 ms |
| External origin requests during measured clicks | 0 |

The browser provided too few Event Timing observations for a field INP estimate. SQL counts exclude transaction control. CPU uses process user and system time over navigation windows. RSS includes fixture initialization and native allocations. Vercel billed CPU, invocation counts and Neon utilization require hosted telemetry. The baseline exposes no application query cache counter.

## Reproduction

Install the repository requirements, npm lockfile and matching Chromium. Use the same benchmark harness in the candidate checkout for both runs and point `--repo` at the chosen product checkout. The script supplies an isolated environment to the fixture process.

```sh
node scripts/benchmark_navigation.cjs --repo ../v13 --port 21941 --rounds 3 --output docs/performance/navigation-v13.json
```

The source fingerprint covers paths and bytes under `labbily/`. Recorded evidence includes individual transition and observer readings. [Raw baseline](docs/performance/navigation-v13.json) · [Harness](scripts/benchmark_navigation.cjs) · [Fixture instrumentation](scripts/benchmark_navigation_server.py)
