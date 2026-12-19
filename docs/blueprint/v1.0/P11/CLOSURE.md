# P11 Revision 3 · P11_OWNER_APPROVED_AND_CLOSED

On 2026-12-12 the owner explicitly accepted the implemented product at `9c76f834fbb6a587fa79eb4f4bc7f0cc8b9fb745` on [PR #51](https://github.com/ibrahimtwaiti/Labbily/pull/51), branch `docs/blueprint-v1.0`. This covers all six reports, four dashboards, interfaces and functionality, including contact hover and selection contrast, Reply and Note keyboard focus, and mixed-direction channel and metadata wrapping. **Q08 closed by owner acceptance.** P11.12 checkpointed through LTEES. The pointer remains on P11 with no next workpack. No release or subsequent phase authorized.

## Verified gates

- Q01 · [Intake](INTAKE.md), phase-scoped plans and preserved prior evidence.
- Q02–Q03 · [Facts](FACTS.md), [reads](READS.md), deterministic and PostgreSQL fixtures, grant revocation, tenant switching, erasure, masked CSV and authorization checks. Channel tests establish synthetic behavior only.
- Q04–Q05 · Analytics and dashboard journeys, interaction and overlay regressions. Reused 120 synthetic view checks on ff2ee1a across three sizes, two languages and two themes. Final polish changed contacts and inbox only. Twelve targeted Chromium matrix cases and twelve additional browser tests on the polish code, LTEES 20261212T195146.559423Z. No new visual analysis at closure.
- Q06 · [Matched lab measurements and failed iterations](CORRECTIONS/evidence/verification.md). Two CPU-affinity controlled batches of three runs each on ff2ee1a. Overview TBT 140/188.702 ms, Reports 158/124.973 ms, LCP under 1.4 s, CLS zero. Unpinned runs exceeded 200 ms. This is historical lab evidence, not a field guarantee or a new benchmark on the approved SHA. With connection reuse, 90k inbound events, 100 tenants and four concurrent readers, Operations/Responses p95 was 289.26/58.50 ms. Mixed reply-heavy scale remains unverified. The bounded fallback and conversation sort spill remain documented.
- Q07 · [Labbily checks 49018892017](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49018892017) and [Visual evidence 49018891865](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49018891865) succeeded on the exact accepted SHA. Acceptance, PostgreSQL, accessibility, Chromium desktop, Firefox tablet and WebKit mobile passed. Closure audit verified CI identities, graph fingerprints, checkpoint evidence digests and private report labels. No suite replay.
- Q08 · The owner's final decision supersedes the pending review notes in historical snapshots. [Written parity register](PARITY-REGISTER.md) records the coverage. Reference footage was neither sought nor analyzed. Exact reference pixels, motion, wording and unreadable tooltip details remain unverified.

## Staging and release limits

The approved protected Vercel Preview was `dpl_9SqjrpKGmxDZbJUzazNGfdQ232i9` on the accepted SHA. Prior verification recorded READY, SSO redirect, 200 for readiness and both affected workspace documents, and 401 for tickets without an application session. URL retained privately. Existing isolated synthetic staging had schema 38 after migration 039, with limited history. No deployment or database access at closure.

Production readiness requires separate authorization, migration and recovery review, review of branch-only staging overrides, and live provider permissions and delivery certification. Synthetic channels do not establish external delivery. No merge, production change, new paid resources or P12 work. For rollback, stop using the preview and prepare reviewed revert commits in reverse dependency order on the authorized branch. For the polish alone revert bf4b958. Preserve facts, migration 039, prior checkpoints and audit history. Any database restoration requires a separate approved recovery plan.

## Requirements and evidence

All 53 original and 12 correction IDs are owner-accepted within the qualifications above. These rows trace workpack-level evidence, not independent proof of each reference detail. The authored REQUIREMENTS-MATRIX.json files are fingerprinted inputs with initial status placeholders. This ledger supplies their final disposition. [Original progress](progress.json) and [correction progress](CORRECTIONS/progress.json) retain the exact gates, SHA, evidence digest and private LTEES report path for each row. Times identify the corresponding workpack gate reports in UTC. Earlier open decisions remain historical.

| Workpack | Requirements | Checkpoint SHA | Report time | Evidence scope |
|---|---|---|---|---|
| P11.0 | R01, R02, R36 | 2a6e31835565 | 20261212T115655.367670Z | Inventory, branch and LTEES intake. Written register only for R36. |
| P11.1 | R03, R04, R05, R06, R07 | 6080d98aebb1 | 20261212T120223.904048Z | Fact and migration fixtures, deduplication, episode, attribution and response clocks. |
| P11.2 | R08, R09, R10, R37 | b5ea99ecaee3 | 20261212T121114.411805Z | Scoped reads, filters, paging, export and channel contracts. R37 uses synthetic coverage. |
| P11.3 | R11, R12, R13, R38, R39, R40, R41 | 170a84102518 | 20261212T174144.463328Z | Report destinations, date controls, chart interaction, table and help tests in C01–C03. R40 exact source text unverified. |
| P11.4 | R14, R15, R16, R42, R43 | 2f0d2d4080bd | 20261212T174145.277269Z | Lifecycle cohort, stage durations, archive, filters and export. |
| P11.5 | R17, R18, R44 | bf07ce57c5a7 | 20261212T174145.994085Z | Users ranking, attribution and response samples. |
| P11.6 | R19, R20, R21, R45, R46 | 35bf33e412a9 | 20261212T174146.728795Z | Message breakdowns, delivery denominators, retry, masked failure exports. |
| P11.7 | R22, R23, R47 | 8f57599dea52 | 20261212T174147.561899Z | Episode openings, closures, channels and conversation detail. |
| P11.8 | R24, R25, R48, R49 | 1363db299222 | 20261212T174148.358273Z | First and mean reply samples, pending turns across comparison windows. |
| P11.9 | R26, R27, R28, R50, R51, R52 | ae33ff6429ec | 20261212T174149.233559Z | Campaign filters, receipts, run, recipient and performance tables. |
| P11.10 | R29, R30, R31 | 307f7bfe27c8 | 20261212T174150.117227Z | Four dashboards, scoped preferences, layout and drilldowns in C04. |
| P11.11 | R32, R33 | 1d8d97f9e449 | 20261212T174150.981293Z | Security, grants, scale and performance. See C05 qualifications. |
| P11.12 | R34, R35, R53 | 9c76f834fbb6 | 20261212T205025.931412Z | Final CI and acceptance below. R34 and R53 use product review and synthetic evidence. Exact source matching remains unverified. |
| P11-C00 | F00 | 6be716143e61 | 20261212T142831.252449Z | Supplemental graph and resume validation, original checkpoints preserved |
| P11-C01 | F02 | 733b3f13cf4a | 20261212T143818.385526Z | AR and EN report journeys, dashboard and service compatibility, no obsolete reads |
| P11-C02 | F01 | 4b994839a5ee | 20261212T144021.869742Z | Shared chart journeys in both locales with gap and zero parity, keyboard, touch and lazy tables |
| P11-C03 | F03 | 2af12816940d | 20261212T144244.962956Z | R12.3 regression and eight edge placements, chart values, touch, resize and focus retention |
| P11-C04 | F04A, F04B, F04C, F04D, F04E | 7597dc39fc5c | 20261212T144726.159117Z | Four dashboard journeys, scoped layout, cohort and role assertions, AR and EN service navigation |
| P11-C05 | F05 | ff2ee1ad4533 | 20261212T170546.047023Z | matched two-CPU TBT Overview 140/188.702 Reports 158/124.973 CLS 0 LCP under 1390 ms. 90k/100 orgs 4 readers p95 Operations 289.26 Responses 58.5 ms. 23 Python 6 PG boundary and dashboard tests. Unpinned variance disclosed in verification.md |
| P11-C06 | F06 | 138f6cd03cf8 | 20261212T174201.688066Z | ff2ee1a CI 49001951907 and Visual 49001951931 passed. All 120 view checks, P11.3 through .11 technical reconciliation |
| P11-C07 | F07 | 0fa0b2bffe46 | 20261212T174421.154968Z | Historical protected review of ff2ee1a. Final protected preview identified above. |
