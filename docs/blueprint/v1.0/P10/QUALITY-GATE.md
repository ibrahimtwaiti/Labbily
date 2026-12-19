# P10.12 — Quality, security and performance result (2026-12-09)

Revision: `2fec078` on `docs/blueprint-v1.0`. Everything below was run in the disposable cloud container on the isolated
browser fixture and a local PostgreSQL 16. Nothing touched staging, production or customer data. All figures are local
lab measurements; there is no real-user data.

## Suites
LTEES gate `20261209T154754-2fec078f-quality-gate` (report `qa-reports/ltees/20261209T154754.638696Z-quality-gate.json`):

| Suite | Result |
|---|---|
| Python acceptance (unit, integration, contract, tenant isolation) | 454 pass, 36 skipped (PostgreSQL-only, run below) |
| Node unit | 22/22 |
| Chromium desktop | 171 pass, 1 skipped |
| Firefox tablet | 165 pass, 7 skipped |
| WebKit mobile (iPhone 13) | 160 pass, 12 skipped |
| Accessibility (axe, WCAG 2.2 AA tags, 168 checks) | 168/168 |
| Visual (168 screenshots) | 168/168 against the P10 baseline (see below) |
| PostgreSQL, connection reuse on | 36/36 |
| PostgreSQL, reuse off (`LABBILY_DB_REUSE=0`, fresh database) | 28/28 |

GitHub CI on `2fec078`: scope, acceptance, postgres, accessibility, evidence, browser (chromium, firefox, webkit) all pass.
Skips are engine- or viewport-specific tests declared in the specs (for example desktop-only rail tests on the phone
project); none was added or widened in P10.12.

Axe is a floor, not proof of WCAG conformance. Keyboard, focus-order, RTL/LTR, light/dark, reduced-motion, rapid
navigation, request-cancellation, smooth-scrolling, entrance-animation and widget-Escape behaviour stay covered by the
browser specs above (`motion`, `route-lifecycle`, `entrance-animation`, `wa-widget`, `focused-workspace` and others).

## Defect found by the gate
The first gate run (`f94c341`) failed once in WebKit at `template-library.spec.cjs:12`. It was the same line as the
Firefox one-off recorded in P10.8, so it was investigated rather than rerun. A probe that logged focus and pointer events
reproduced it 2/10 under load. After a click repaints the template list, the engine fires `pointerover` on the new node
under the resting pointer. The preview took that as the user pointing at the chosen template and dropped a keyboard
preview. This is a product defect a user can see. It is fixed in `2fec078`: `onPointedAt` in `template-engine.js`
previews only when the pointer moved. A regression test fails on the old code in all three engines and passes with the
fix (QUALITY-AUDIT row 15).

## Visual baseline
Visual baselines are not stored in Git. None had been built for P10, which is why all 168 failed with "snapshot doesn't
exist" in the first run. Against the P10 start (`ee41464`), 166 of 168 screenshots differ, each by 2–8 % of pixels, and
none changes size. The largest differences (reports, contacts and login, all languages and themes) were reviewed side by
side. They show the intended compact type and density system (P10.2–3, ADR-006) and the density-token fields (P10.5).
Marketing files are unchanged since `ee41464`. Baselines were then rebuilt at `2fec078`
(`npm run qa:visual:baseline -- 2fec078`), and the gate's visual suite passes 168/168 against them. This is the P10
baseline for staging comparisons.

## Security
A review of every server change in P10.8–P10.10 (`0a75d88..f94c341`) found no blocking issue. Validation is
server-side. Tenant and member scoping holds on templates, favourites, duplicates, the campaign filter and connection
reuse (a two-organization test runs on one reused connection). CSRF applies to all non-GET requests
(`main.py`). Inbound interactive replies are stored as escaped text, and the campaign filter is a bound parameter.
`2fec078` changes client code only. One minor note: the 200-favourite cap is check-then-insert, so concurrent requests
from one member can exceed it by a few rows. There is no cross-tenant effect, and it is recorded as a follow-up.

## Performance before and after
Same machine, same tool versions, run back to back:
- Lighthouse runner `scripts/qa/lighthouse.mjs` (desktop, simulated throttling, median of 3 runs, 13 screens).
- In-app route latency `tools/ai-engineering/route_latency.cjs` (1440 px, Arabic, 5 rounds).

The before side is `ee41464`, the commit the P10 baseline was measured on.

| Metric (median over 13 screens unless named) | Before `ee41464` | After `2fec078` |
|---|---|---|
| Lighthouse performance | 98 (Channels 82) | 98 (Channels 97) |
| LCP | 1068 ms | 1071 ms |
| CLS | 0 (Channels 0.297) | 0 (all screens) |
| Total blocking time | 0 ms | 0 ms |
| Requests per screen | 40 | 40 |
| JavaScript per screen | 285 KB | 298 KB (+4 %) |
| CSS per screen | 305 KB | 337 KB (+11 %) |
| Route transition, warm median (8 routes) | 63–225 ms | 63–235 ms (within run-to-run noise) |

API and database figures come from P10.10's `pg_reuse_bench.py`: per inbox screen of 10 requests, PostgreSQL:
- New connections per screen: 20 → 0.
- Median request time: 11.9 → 3.4 ms.
- 8 concurrent callers: 131 → 253 requests/s, with the same peak of 9 server backends.

Every API response now carries `Server-Timing` (app duration, transactions and new connections).

Not measured in P10.12: interaction latency (INP), memory, DOM size and background-job throughput. There is no lab
harness for them yet and no real-user monitoring. No claim is made for them.

The CSS growth is the cost of P10's new UI, not of a duplicated sheet:
- `workspace.css` grew from 35 to 51 KB (type and density system, date picker, inbox).
- `workspace-controls.css` grew from 185 to 201 KB (template library, components).

Folding the P8 layers into the base sheets (STATE "Next") is the recorded way to reduce it. It did not affect the
Lighthouse score, LCP or CLS.
