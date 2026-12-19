# P13_REVISION acceptance matrix (planned, no runtime results)
| ID | Scenario | Required result |
|---|---|---|
| C01 | QR signup, wrong tenant/state/replay | verified binding only; replay denied |
| C02 | Ineligible number / personal account / 409 not registered | no binding; actionable error |
| C03 | duplicate phone/account across tenant | deny takeover, no data leak |
| C04 | partial/declined history and contacts sync | accurate status, no auto messages |
| C05 | live event overlaps import | one canonical message, no double effect |
| C06 | phone echo and cloud receipt in either order | correct source, one effect |
| C07 | external AI/thread control/unknown source | no loop, pause or safe ignore |
| C08 | human reply races pending follow-up | committed pause fences future sends |
| C09 | valid token, disconnected number | dispatch blocked, health reason |
| C10 | reconnect/rollback and unknown send | no blind resend, preserve records |
| C11 | coexistence group/call and excessive throughput | deny unsupported, bounded quota |
| T01 | eligible/ineligible TikTok account and region | grant verified, ineligible blocked |
| T02 | replacement of different TikTok account | explicit confirmation, no silent loss |
| T03 | unsolicited DM / expired 48h | no send |
| T04 | 10th/11th reply concurrent | durable cap, no excess call |
| T05 | invalid media or public comment as DM | reject; distinct surfaces |
| T06 | TikTok follow-up opt-out or customer reply | stop, audit reason |
| G01 | several locations, forged location ID | only authorized location data |
| G02 | duplicate/updated review and cursor resume | idempotent and correct rating |
| G03 | revoked access | block read/mutation and mark health |
| G04 | AI public draft and concurrent reply edit | human review, conflict/reconcile |
| G05 | reply delete and provider uncertainty | authorized operation; no blind retry |
| G06 | Google review DM/sequence attempt | capability denied |
| G07 | review reports | correct denominator, no messaging KPI inflation |
| X01 | monthly payment block, prepaid empty balance or no authorization | distinct remedy for funding and permission, no automatic payment or billable call |
| X02 | OAuth consent denied, forged tenant, state replay, expired session | no binding, recover safely with fresh session |
| X03 | valid mock binding, revocation, changed account | single assignment, old grant fenced, no silent account replacement |
| X04 | invalid signature, replay, wrong account, unknown platform | reject invalid input and avoid duplicate effects |
| X05 | DM import overlaps new event and cursor restart, encrypted gap | one item per identity, no imported automation, honest partial history |
| X06 | eligible incoming private DM, missing grant, read-only access | one permitted reply, clear reason on denial, no fabricated receipt |
| X07 | timeout, rate limit, access revoked during send | bounded recovery, preserve draft, reconcile unknown before retry |
| X08 | same handle on public comment and DM, attempted context switch | distinct identities, drafts, permissions and audience, no leakage |
| X09 | eligible public reply then edit, missing parent, standalone post attempt | reconfirm changed content and target, deny unsupported actions |
| X10 | X search, localized guide, assign, filter and reconnect on mobile | correct status, clear private/public label, keyboard and focus parity |
| X11 | metered reads, replies, duplicate ledger entry, unknown rate | known incremental 100 read + 20 sent DM resources = USD 1.30 at reference rates, no duplicate, no silent zero |
| X12 | concurrent reads/writes near cap and exhausted balance | atomic budget, block excess calls and expose sync lag, no automatic funding |
| X13 | AI, scheduled follow-up or unsolicited DM attempt | no automated dispatch or enrollment, manual inbound reply still possible |
| X14 | disable X during in-flight sync with other channels active | preserve scoped history and reports, no new X job or provider fallback |
| I01 | mixed provider concurrency and all original tests | no cross-tenant leak, no regression |
| I02 | AR/EN mobile/tablet/desktop, dark/light, a11y | accepted P12 tokens and UX preserved |
| I03 | no live permission and missing credentials | mocks pass, live status blocked |
