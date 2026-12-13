# P12 protected review · 2026-12-13

The owner requested a protected Preview of application `0db1f4415061aa952ef42e2dc8d45c8e3c0f908f` from PR #51. Verified checkpoint `39550720077c26eb942bebcd135c6594601044e6` with LTEES and all 14 evidence digests. Its changes after the tested commit are documentation only. The [scope record](../staging-authorization.json) applies to one deployment. Do not reuse it.

The existing project returned READY for the approved branch and application SHA with Preview authentication enabled. Scoped authenticated GETs returned 200 for readiness, login and 15 workspace documents. Every hashed asset reference in those documents matched the local asset map. Unauthenticated application requests to me and tickets returned 401. Public connection from the workspace proxy was denied before reaching Vercel, so the external redirect was not independently observed. No public share URL, credentials or raw logs are recorded here.

Read-only checks on the designated synthetic staging database verified schema 38, two tenants, seven active users, two channels, ten tickets and 24 messages. Hosted login writes rate limits, session activity and audit records. The owner prohibited hosted database changes, so no hosted login was submitted. Use [the review checklist](../OWNER-REVIEW.md) and the local synthetic evidence for authenticated journeys. No release, merge or phase closure.

## Browser test scheduling

The application [first WebKit job](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49062795589/job/150918117847) reached 315 passes and 16 unrun at 32 minutes. Its retry ran all 353 cases in 26.9 minutes (331 passes and 22 project skips). The [checkpoint job](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49069700546/job/150940190292) reached 297 passes and 34 unrun at the same global limit, on a different file. Neither timeout reported a failed assertion. Each case starts a fresh local server with a temporary database and ephemeral port.

Distribute WebKit files across two workers in the existing CI browser job. Preserve sequential order within files, one worker locally and in other projects, zero retries, the 30 second default per test and the 32 minute suite cap. The WebKit discovery list remained byte-identical (353 tests, 73 files) with GITHUB_JOB=browser-project and playwright test --list --project webkit-mobile --reporter=list. Reverting the Playwright configuration restores serial scheduling. This change affects CI only. Use the PR checks for its actual run result, separately from the [application evidence](integrated.md).
