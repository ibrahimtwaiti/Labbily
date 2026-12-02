# Transformation verification

## Test target and results

The product changes are stacked on V1.3 at `d1a9ff8f`. The assembled product and evidence were first published at `13a19b7`. Local checks used Python 3.12, the pinned Playwright package, synthetic accounts, temporary SQLite files and PostgreSQL 17.12. The test server binds to loopback and uses its own temporary directory. It seeds inbound messages and records synthetic replies locally. No production users or provider credentials are part of the suite.

| Check | Evidence and coverage |
|---|---|
| Python regression, API contracts and isolation | 250 discovered on a frozen source tree. 234 passed with SQLite. The other 16 require PostgreSQL and passed separately. Coverage includes auth, scope, subscriptions in sandbox, automations, jobs, contacts, agents, public validators, assets, provider entry, private streams and OpenAPI drift. |
| PostgreSQL migration and restore | Registered versions 1–18 on fresh PostgreSQL 17. All 16 tests passed. A custom-format dump restored into an empty disposable database. Every row in 97 tables matched. Repeating restore into the occupied target was rejected and the data still matched. |
| Node behavior | Worker trigger and five cache/stream tests passed. They cover joined reads, independent cancellation, scope invalidation, expiry, bounded memory, snapshot deduplication and stream revocation. |
| Role and interaction regressions | Actual sidebar clicks, browser history, access denial, preserved node identity, failure retries, session revocation, deep links and switching away from delayed work. See tests/browser/navigation.spec.cjs. |
| Design and accessibility | 8 of 8 design flows passed across Chromium desktop and WebKit mobile, Arabic/English, tenant/provider. Keyboard navigation, document direction, visible focus, active destination and theme checks are automated. Manual assistive-technology acceptance remains open. |
| Cursor and optimistic UI | 4 of 4 Chromium/WebKit tests passed for keyboard pagination, concurrent paging, rejected receipt and successful confirmation. These tests deliberately control the API response to make failure and latency deterministic. |
| Local load and integrity | 1,000 unique messages plus 1,000 duplicate deliveries, four workers, 1,000 persisted, zero failures, cross-tenant deliveries or outbound sends. The single shared-host run measured 186.87 unique messages/s. Its workload is separate from the navigation protocol. |
| Browser benchmark | 48 real clicks per revision across two roles and two viewport/language combinations. Six internal notes per revision produced real SSE changes. The raw observations and product fingerprints are committed in docs/performance. |

## Reproduction

Use a disposable environment. Install Python dependencies from requirements.txt and scripts/requirements-restore.txt, then install development packages with npm ci. Run the following browser commands with the browsers matching the locked Playwright release.

```sh
python -m compileall -q labbily scripts
python -m unittest discover -s tests -v
node scripts/i18n/check.cjs
node --test tests/test_*.cjs
npx playwright test
```

The PostgreSQL CI job supplies an isolated service, exercises migrations and concurrency, restores a dump, compares the original and restored rows, rejects a second restore into an occupied target, then imports SQLite atomically. Use its disposable targets when reproducing. The measurement protocol and hosted checks use separate fixtures. [CI workflow](.github/workflows/ci.yml) · [Performance comparison](LABBILY_PERFORMANCE_COMPARISON.md) · [Security evidence](LABBILY_SECURITY_AUDIT.md)

## Interpretation

A provider contract test does not establish delivery to an official account. Isolated SSE results describe acknowledged internal note to event notification. Field INP, an assistive-technology user study, external message delivery, real payments, long-duration stream concurrency and cloud cost under representative traffic require a distinct acceptance exercise. See the deployment report for protected-preview evidence and the final CI decision.

Playwright WebKit reproduced a native process crash when a sequence of Back, Forward and hard reload ran against an empty HTML document with only History API calls. All six revised WebKit navigation cases passed on disposable fixtures, including actual Back/Forward through the full menu and manual refresh of a previously selected route. The combined sequence on a physical Safari device is pending external verification.

On application revision 1412771, the GitHub push workflow passed all 129 browser tests. The independent pull-request run passed 127 of 129. The two intermittent WebKit checks involved observing a transient prefetch link and navigating immediately after saving a template. The regression checks now record the actual link insertion during keyboard focus and wait for the completed save before navigating through the settings UI. The isolated WebKit rerun passed both scenarios. The PR Checks tab carries the current full-suite result for each commit. [Successful full run](https://github.com/ibrahimtwaiti/Labbily/actions/runs/46401014053) · [Independent PR run](https://github.com/ibrahimtwaiti/Labbily/actions/runs/46401021412)

Authenticated staging HTTP exercised two real fixture login sessions, user/role/tenant identity checks, Arabic and English direct links, private CRM access, the 403 tenant-to-provider boundary and successful logout. Both fixtures were disabled after verification. Full browser journeys and staged HTTP responses have separate evidence. [Staging validation](LABBILY_DEPLOYMENT_READINESS.md)

The full PR browser run on 061c718 passed all 129 cases. The paired push run passed 128 and missed the transient toast during the provider branding test on WebKit. The revised case enters through the provider’s saved-content deep link, checks the actual branding write and confirms both color changes survive a browser refresh. Full results for the current head are published under [PR checks](https://github.com/ibrahimtwaiti/Labbily/pull/43/checks). [Full successful PR run](https://github.com/ibrahimtwaiti/Labbily/actions/runs/46843116725)

The final hosted provider Chromium check on bf0ad7b passed on the English LTR sign-in and authenticated account page. Hosted tenant and provider frontend results use the same application tree. The WebKit branding regression passed three consecutive local runs.
