# Follow-up acceptance matrix
All cases synthetic by default. Bind evidence to candidate SHA, command, result count and environment. Use actual repository test conventions, disposable PG for concurrency and SQLite for local compatibility, mock HTTP/AI, injected clock and deterministic events. Negative assertions check transport call count, DB state, audit and report facts. No external stress tests.

| Case | Expected invariant | Requirement |
|---|---|---|
| SF01 draft/revision/publish | validate bounds; immutable running version; no send on preview | Z061 Z062 Z072 |
| SF02 trigger replay/manual enroll | unique active enrollment; correct event anchor; no implicit re-enroll | Z062 Z064 |
| SF03 23:59:59 / 24h / late event | correct boundary; business sends do not extend window; stale proof blocks | Z063 |
| SF04 WA template approved/revoked/wrong language | permitted only correct consent/capability/budget; revoked blocked at dispatch | Z063 |
| SF05 IG/Messenger outside window / HUMAN_AGENT | automated send denied; special paths off | Z063 |
| SF06 Telegram capability absent/recipient revoked | blocked, no Meta-window assumption | Z063 |
| SF07 quiet hours/DST/timezone/expiry | no duplicates or overdue bursts; expire if invalid | Z063 Z065 |
| SF08 inbound reply/goal/opt-out before dispatch | cancel future steps; zero transport calls | Z064 Z066 |
| SF09 human takeover/manual pause/resume | fresh eligibility; opt-out sticky; no stale-job revival | Z064 Z068 |
| SF10 two workers/duplicate event | unique occurrence; one logical effect, fenced stale claimant | Z065 Z066 |
| SF11 cancellation during provider call | honest in-flight result; no later step, no recall claim | Z066 |
| SF12 timeout after acceptance / missing ID | unknown, reconcile without retry or fallback | Z067 |
| SF13 429 safe retry, restart, DLQ | bounded retry; fresh policy and quota; no duplicate effect | Z067 |
| SF14 provider disconnect/cutover/deletion | revoke/fence jobs, no cross-provider sends; erase per policy | Z064 Z068 Z076 |
| SF15 inbox+CRM+workflow integration | no feedback loops or duplicate sends, unchanged existing functions | Z068 |
| SF16 cross-tenant sequence/account/contact/API/job/export | deny and no leaks; actor audit | Z061 Z064 Z070 Z073 |
| SF17 malformed AI, injected instructions, missing model | reject invalid draft; manual fallback; no auto-publish or tool/send | Z071 Z072 |
| SF18 browser AR/EN dark/light responsive | accessible controls and accurate status, preserve P12 | Z069 Z070 Z072 |
| SF19 receipt reorder/replay | no double count; accepted != delivered; unknown reconciliation | Z067 Z073 |
| SF20 report cohort/zero denominator/goal dedupe | exact metrics, N/A, attribution and tenant filtering | Z073 |
| SF21 concurrent budget/contact cap/campaign overlap | atomic reservation, stricter limit, no unauthorized cost | Z074 |
| SF22 10k/100 tenant mixed load + recovery | measurable p95 and backlog; zero duplicate effects/leaks | Z075 |
| SF23 kill switch/rollback | stop new and pending sends, retain safe history; replay not automatic | Z068 Z076 |
| SF24 complete integration regression | all original Zernio/Meta, P11/P12 and new tests; actual command evidence | Z053 Z054 Z055 Z056 |

Optional live proof: separately authorized consenting phone only, bounded free sandbox, no paid templates/campaigns, no production accounts. Record only redacted metadata. A sandbox pass cannot establish commercial eligibility or provider SLA. If no authorization/credential, mark external checks BLOCKED; mandatory local tests remain required.

X sequence denial — simulate X DM and public reply enrollment from UI, API and background job. Each returns a localized policy reason and creates zero send jobs or billable reads. Confirm a separately authorized mock manual reply still works.
