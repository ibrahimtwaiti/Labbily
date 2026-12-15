# P12-C03 · Unified loading and typography

P12 owner review reopened on PR #51. Verified candidate `f572561b0e07f7aef72eb0cbd4c72c4116ed6469` follows `40beff9`. Retains [C01](../CLOSURE.md) and [C02](emoji-picker.md). No historical checkpoint changed.

## Inventory and design decisions

| Surface | Previous behavior | Shared implementation |
| --- | --- | --- |
| Initial app, sign-in and public pages | Loading paragraph and 3D chat illustration | Centered official light/dark logo, reserved dimensions, short motion track and localized status in the document |
| Navigation, platform and provider lists | Generic bars or illustration | Route title and shaped content with one status. Tables are the fallback |
| Inbox and support | Empty list before arrival, separate thread implementation | Paired list and message layout, single column on phones, thread header, messages and composer. Existing list progress and paging preserve rows |
| Contacts, profiles and related records | Inline text, blank wait for profile | Initial rows, delayed drawer, local list placeholders. Search retains even empty previous results and has a retry |
| Overview and six reports | Plain text on first request | Filters, metrics, chart and rows for dashboard and lifecycle, users, messages, conversations, responses and campaigns. Existing data stays while filters refresh |
| Tasks and calendar | Generic wait | Seven-column calendar and delayed editor placeholder |
| Settings, billing, public plans and costs | Empty panel or text | Form, table and cards in their respective outlets |
| Notifications, emoji, copilot, history and template sender | Mixed text and empty panels | Compact popup or drawer with cleanup on success, failure or navigation |
| Workflows and agents | Old directory remained visible without feedback | Directory cards or rows, delayed builder, inspector and tools placeholders |
| Forms, studio controls, account checks, draft tests, concurrent actions | Mixed text, disabled buttons and illustration | Small CSS indicator, scoped feedback and one shared request status for overlapping work |
| Instagram and calendar callbacks, optional scripts | Illustration or unbounded script wait | Compact status, bounded waits and existing callback error handling |

Image lazy loading, upload byte progress, recording clocks, background synchronization and live channel state have separate semantics and keep their existing behavior. The public marketing artwork remains outside the loading system.

The owner's latest instruction selects Tajawal for all Arabic surfaces including startup. Shared local 400, 500 and 700 faces use Inter for Latin. The server preloads one matching face. Previously stored IBM defaults are mapped in memory. Explicit provider customizations are preserved. Embedded widgets prefer the same families when available on the host and retain local fallbacks. No third-party font requests or new runtime dependencies.

The skeleton reserves space immediately. Motion is opt-in via the OS preference. The 120 ms threshold controls visual disclosure and editor overlays only. No minimum load time. Initial script failure exposes retry after 35 s, read and chunk deadlines are 30 s. A write timeout after 120 s reports an unknown outcome without replaying it. Standalone callback fetches are limited to 60 s each.

## Evidence

LTEES status and select identified browser and accessibility gates. Local synthetic testing with LABBILY_LOCAL_ONLY=1 included initial, slow, fast, aborted, timed-out and overlapping work, retry, stale navigation, reduced motion, RTL/LTR and light/dark. The contact search regression caught an input change interrupting the first request. Only request one now gets the initial skeleton. The later search keeps local feedback. The regression passed after correction.

Local checks included 27 Node tests, dictionary coverage, static asset and brand tests, Chromium navigation, reports, dashboard, inbox, emoji, motion and heading position checks. After the Tajawal update 12 targeted Chromium scenarios, 2 responsive design cases, 4 touch cases at 390×844 and 10 brand tests passed. These groups overlap. Startup tests measure the center within 2 CSS pixels and compare successive reduced-motion captures in each engine. The browser report contains startup and slow-content screenshots.

Measured separately with Python gzip against 40beff9, loading.css changed from 580 to 2,347 bytes, ui-components.js from 15,476 to 16,254, workspace-controls.css from 42,720 to 42,142 and brand-typography.css from 481 to 638. These are file estimates. The Tajawal medium file already existed. The retired loading.svg has no runtime reference.

## Browser comparison and quality gates

[First run](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49649856458) on e88b0d2. All six loading scenarios passed across engines. Compared 24 synthetic screenshots from the three Playwright reports. Each includes Arabic dark and English light startup, inbox, contacts, overview, lifecycle report, settings and tasks. The phone shows a single conversation list, larger layouts show the split view. The initial logo stays centered. The calendar keeps seven columns. The private review bundle is qa-reports/p12/P12-C03.zip.

One other WebKit test timed out opening More immediately after login. The trace showed isVisible returning false on the drawer toggle, then an attempted click on the hidden menu about 48 ms later. f572561 waits for sidebar initialization via aria-expanded before checking the viewport. The four mobile navigation cases passed locally. The diff from e88b0d2 contains only that test synchronization, with all assertions retained.

[Final checks](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49656300558) and [visual evidence](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49656300555) passed on f572561, including Chromium desktop, Firefox tablet, WebKit mobile, accessibility, PostgreSQL and acceptance.

## Protected Preview

Single-use authorization d4fc0c7 passed the exact-SHA guard. Protected Preview `dpl_E6vnhcMM6tv3ZvWQQmohjBG3h1Uw` reached READY on `f572561b0e07f7aef72eb0cbd4c72c4116ed6469` from docs/blueprint-v1.0. Read-only Vercel checks returned HTTP 200 for readiness, Arabic sign-in, the English inbox shell, loading and typography stylesheets, Tajawal-500.woff2 and Inter.woff2. The shell selected the expected language preload and matched local hashes. No hosted login or database write was performed. Authentication and data scenarios used isolated fixtures.

## Review and rollback

Review startup at sign-in, conversation list and thread, contacts and a profile, a report and the calendar with network throttling. Check busy controls and retry in both directions. Restore the application by reverting the C03 application commit, retaining C01 and C02. A new deployment requires fresh authorization. No schema migration. [Previously recorded performance and live channel limits](../CLOSURE.md#limits-carried-forward) remain open.
