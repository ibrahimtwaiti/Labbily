# P15 phase gates (2026-12-18)

The owner asked for this on 2026-12-18 («تشغيل اختبارات المتصفح في CI، اختبار المقارنة البصرية، المراجعة الأمنية، سطر في سجل تقييم التصميم، المراجعة النهائية»).

- Scope: `35f94b1..HEAD` on `docs/blueprint-v1.0`, covering P15.1 to P15.4.
- P13 status is unchanged.
- No deploy, merge, production action or live provider call.

## 1. CI browser jobs
Each row is a CI run on PR #51 and what it found.

| Commit | Result | Action |
|---|---|---|
| `06027f8` | webkit-mobile: 2 P15 failures | **Provider home axe:** the heading was scanned mid `ws-enter` animation, and the companies table scrolled but could not take focus. **Companies page:** overflowed sideways at 390px (en). |
| `37a24ad` | webkit-mobile: 3 failures | **Companies overflow:** still there, with the cause not yet found. **`route-lifecycle`:** `TypeError` on `data.accounts`; a channel-health read cut short by navigation resolved empty. |
| `db17196` | chromium-desktop, accessibility, postgres, acceptance: green; webkit-mobile: 2 test-design failures | **Guide on a phone (ar):** the connector button sat below the fold, while its header was in view. **Single-request test:** counting started while the landing page was still loading. |

Fixes:
- **Scrollable tables:** `.pd-table` and `.pc-table` are focusable regions, positioned so their absolutely positioned `.visually-hidden` labels cannot escape the clip. That escape was the 4px sideways overflow in LTR.
- **Empty health reads:** `channelAlert`, Your day and the guide ignore an empty health answer.
- **P15 axe tests:** they wait for finite, rendered entrance animations before scanning (QUALITY-AUDIT: animated state is never scanned).

Regression tests:
- `provider tables at 390px pass axe and do not widen the page` (both pages).
- `an empty channel-health answer renders nothing and throws nothing`.

- **Firefox time budget:** on `db17196` firefox-tablet passed all 382 tests but exceeded the 32-minute suite budget. Firefox now runs on two workers in the CI matrix, as WebKit already did (test files are isolated). The per-test limits are unchanged.
- **`d05ea57`:** firefox-tablet green. chromium-desktop passed 411/411 but met the 32-minute suite budget on a slow runner, and webkit-mobile did too. The suite budget is now 36 minutes, inside the job's 38-minute limit. WebKit's two failures were load-induced in older specs: the `p13-insights` axe check scanned mid-transition (it now waits for animations) and a `ux-pilot` click timed out.

**Final run, `1a8f9e6`: all green.** Scope, acceptance, postgres, accessibility, and the browser jobs on chromium-desktop, firefox-tablet and webkit-mobile all passed, along with Visual evidence.

## 2. Visual comparison (`qa:visual`)
- **Baselines:** built from the P15 base `10ee973` with `scripts/qa/visual-baseline.sh`: 192 shots (ar/en, light/dark, desktop, tablet and mobile).
- **Result:** 159 shots match. All 33 differences are on the three screens P15 redesigned on purpose: Home (Your day), Channels (My channels, guide) and the provider Companies page.
- **Unchanged screens:** inbox, contacts, tasks, campaigns, workflows, agents, reports, settings, account, member profile, billing, support and login show no difference.
- **Baselines:** not refreshed into Git; they stay ignored.

## 3. Security review
An independent read of the server and client diff found no critical, high or medium issues.

Fixed:
- **Delegated label:** provider Zernio switches (`zernio.apply`) now carry `provider_delegated` in the company's audit (WS-13).
- **Company page events:** the page now lists visibility changes that name several companies, and delegated rows from the company's own log.

New negative tests:
- a hidden company on the Meta second steps (`whatsapp/complete`, `pages/exchange`, `pages/connect`) gets `meta_hidden`;
- an unselected company on `zernio/start` gets `provider_paused`;
- company admin and sales users on `channel-visibility` (meta and zernio) get 403;
- a provider on `channel-health` and `home/today` gets 403.

Clean areas, with evidence in the review:
- tenant isolation and IDOR;
- roles;
- the test message, which is simulation only and audited;
- XSS (`esc` on every server string, attributes included);
- CSRF and Origin checks;
- data exposure (counts only, no tokens or bodies);
- parameterized, portable SQL.

Owner decision, left open: the Meta *data* connections (leads, marketing, catalog) do not follow channel visibility. Visibility covers messaging channels only, as designed.

## 4. Design evaluation
Four rows were added to [p8/EVALUATION.md](../p8/EVALUATION.md): Channels, Home Your day, Provider home and Provider Companies.

## 5. Final review
An independent whole-diff review found 1 critical, 3 important and 3 minor issues. Each fix has a test that failed first:

| Finding | Fix | Test |
|---|---|---|
| **Critical:** `GET /api/v2/channel-health` failed with HTTP 500 on PostgreSQL (repeated bound `GROUP BY` expression) | the day bucket is computed in a subquery | `test_p15_company_endpoints_on_postgresql` (PG16 locally; CI postgres job green) |
| Your day counted a task due earlier today as both today and overdue | the counts are disjoint: today = still ahead, overdue = past due | `test_task_counts_are_disjoint_and_next_is_ahead` (frozen clock) |
| The guide crashed for a company offered no channel | no guide when nothing is offered; Continue is guarded | `no guide when the provider offers this company no channel` |
| Reconnect on a Meta account fell back to the provider simulation while Meta was hidden | Meta reconnect goes to Connect, then to the accounts list | `reconnect on a Meta account never falls back to the provider simulation` |
| Minor: webchat, TikTok and Snapchat were labelled "Meta direct" | the shared `_source` returns `direct` | `test_non_meta_direct_channels_are_not_labelled_meta` |
| Minor: Home fetched channel health twice | one shared request | `Home asks for channel health once` |
| Minor: the Home test could flake at midnight | exact rules moved to the frozen-clock test | — |

Owner decision, left open: re-authorizing an *existing* Meta account while Meta is hidden. The server refuses every Meta connect step for a hidden company; allowing re-authorization would loosen the visibility rule. Until the owner decides, Reconnect takes the member to the accounts list, where the account keeps working.

## Local verification
- Python unit suite: 737 tests. One environment-only error: `pglast` is missing here, and CI installs it.
- PostgreSQL suite on PG16: 32 OK.
- Affected Playwright specs: chromium-desktop green.
- `qa:a11y`: 192/192.
