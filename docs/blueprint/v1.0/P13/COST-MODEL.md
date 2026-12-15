# Cost model — USD snapshot, 2026-12-13
Provider publishes progressive account tiers: first two free (credit treatment and prorating can vary), accounts 3–10 $6, 11–100 $3, 101+ $1 per month. First 10k outgoing messages monthly free, then $0.0001/message. Dedicated number rental depends on country/type (published $3–30/month); own number no Zernio rental. Meta template/calling charges separate, billed to WABA. Actual account billing eligibility/payment gate and invoice credit treatment must be verified. No auto purchase. Taxes/FX/infra excluded. Planning SAR conversion 3.75 SAR/USD, not a current FX quote.

| Accounts | Outbound per account/day | Monthly outgoing | Estimated provider USD | SAR |
|---:|---:|---:|---:|---:|
| 2 | 100 | 6,000 | 0 | 0 |
| 10 | 100 | 30,000 | 50 | 187.50 |
| 30 | 100 | 90,000 | 116 | 435 |
| 100 | 100 | 300,000 | 347 | 1,301.25 |
| 100 | 1000 | 3,000,000 | 617 | 2,313.75 |

Assumes 30 days, 1 connected account per customer, no numbers rented, full free credit, no other services, outbound only. 30-account example: 8×6+20×3=108; message meter $8. Real multi-channel customers may use more than one billable account. Incoming messages not included in outgoing meter; confirm provider terms. This is an estimate, not quote or revenue model.

Implementation: separate reserve and settle per tenant/operation; count retries by actual accepted billing event, not assume no vendor charge; provider usage totals vs attributed/unattributed reconciliation; avoid rounding drift using integer micro-USD/Decimal. Hard cap before dispatch; unknown spend conservatively reserve; alert 50/80/100% of authorized cap; zero cap default for paid calls. Do not rely on provider free tier as a hard spend stop. `tools/cost_estimate.py` is an offline planning calculator only.

## Follow-up usage
Additional messages count toward existing usage quotas and provider billing; some Meta templates carry delivery fees. AI drafting may incur model fees if enabled. Reuse shared ledger/reservation; show estimated vs actual and default paid usage off. See FOLLOWUP-ANALYTICS.md.

## Revision 1.2
Treat WhatsApp Cloud/Coexistence as modes, not automatically two billable accounts. Verify TikTok and Google review billing meters, rates and any plan restrictions separately; do not assume WhatsApp pricing applies. Cost model script is original provisional estimator, not an invoice or verified cross-channel quote. Show unknown as unknown; price X separately as below.

## X usage · planning scenario
Use docs.zernio.com/pricing/social and actual account terms at freeze. Local spend defaults to zero. Existing account examples do not include X usage. Count each active account once. Separately add applicable outbound fees, metered X resources and other confirmed charges without double counting.
- Indicative X DM resource rates on 2026-12-16 in USD are 0.010 read and 0.015 send. For 100 billable reads and 20 billable sends the incremental DM component is $1.30. Do not treat a user opening a stored thread as a billed read or count calls instead of billed resources.
- Run tools/cost_estimate.py --accounts 1 --outbound 20 --x-dm-reads 100 --x-dm-sends 20 to reproduce. Counts are explicitly billable resources. This estimates selected meters only. Public operations, provider background sync, retries, history and other costs require independent attribution. Unknown counts or prices remain unknown.
- Track estimate, reserved and provider-confirmed usage separately. Reconcile by tenant, account, resource and operation. Rate version plus date required. Check limits atomically on reads and writes. Surface unknown price, exhausted budget and vendor billing block separately. Do not promise an upstream hard stop from a local guard.
