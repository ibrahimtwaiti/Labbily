# P11.0 · 12 December 2026

The owner authorized only docs/blueprint-v1.0 on PR #51 and retained P12 for later. Baseline 51593430341ebddc5427a6fa320bead6ddcffd61 includes 1c51d41 and 193faa3. STATE records owner closure of P10-R and R12.3. LTEES found no local candidate or active run. The previous graph and progress stay in P10-R/UX-RESET/rollout. The old P11 numbering is superseded. No production or paid operations.

LTEES stage-p11 verified the original ZIP against STATE. The package manifest checked 48/48 files. The unchanged authoring graph, requirements, context map, specs and supplied skills are imported. The runner assembles virtual line ranges from each workpack, includes its requirement IDs and fingerprints its mapped references. P11 progress is separate. Run the package validator against the immutable authoring inputs and LTEES status against actual checkpoints.

## Q01 source inventory

| Surface | Current evidence | Gap and contract |
|---|---|---|
| /app/reports | static/app.js menus, static/route-loader.js, static/service-reports.js, tests/browser/service.spec.cjs | Preserve service, CRM, Messenger and lifecycle links. First view becomes lifecycle. |
| /app/overview | static/app.js overview, provider_console.py | Preserve provider entry and assigned work. Role-specific dashboards share the reporting engine. |
| CRM | main.py /api/reports, customer_workspace.py move_stage, workspace_operations.py lifecycle, migration 017 contact_stage_history | Stage text and current distribution lack historical owner, channel and archive. Track verified entrants, first outcome and completed durations. |
| Service | service_api.py reports and update_ticket, access_policy.py ticket_scope, migration 004 | Existing creation cohort and SLA remain. Track episodes, assignments and closures separately. |
| Replies | service.py process_event and send_outbox, service_messages, service_outbox | Derive only eligible accepted public turns from reliable episode and actor evidence. |
| Messages | service.py apply_status, service_status_history, messenger_metrics.py | Current WhatsApp rates and separate Messenger watermark window differ from send cohorts. Add origin and template snapshots, use final logical status. |
| Campaigns | campaign_delivery.py _settle, process_campaigns and report, migration 030 campaign_recipients and campaign_sends | Distinguish attempts from logical steps, completion from launch, and explicit replies from coincidence. |
| Security | security.py permit, access_policy.py, tests/test_report_channels.py | Recheck scope for options, reads, tables and exports. No persistent private client cache. |

Metric contract in METRICS.md and contracts/report-api.md. Use tenant-local half-open periods, explicit denominators, partial coverage before reliable facts and null unsupported rates. Target one initial summary request, no idle requests, bounded tables and comparable synthetic timing before performance claims.

## Channel registry at intake

| Adapter | Public inbound / outbound | Status, campaign and attribution limits | Synthetic evidence |
|---|---|---|---|
| WhatsApp | service.py normalize and send_outbox | Acceptance, delivery, read, failure. Approved templates and consent required for campaigns. | test_service_v2, test_campaign_delivery |
| Instagram | service.py normalize and send_outbox | Acceptance and send errors, no delivery/read denominator. No template campaign. | test_report_channels |
| Messenger | meta_pages.py, service.py | Subscription and test-workspace checks. Delivery and peer watermark reads. No WhatsApp template campaign. | test_meta_pages, test_completion |
| Website | webchat.py, service.py | Local session delivery only. No provider receipts or template campaign. | test_webchat |
| Snapchat | service_channels.py | Allowlisted profile sync only. No customer messages or receipts. | test_service_completion, test_report_channels |
| TikTok | service.py policy | Pending business messaging contract. No eligible traffic. | test_report_channels |

Connection state never proves historical coverage, template eligibility or a live send. Reply attribution needs explicit linkage. Keep disconnected accounts in authorized history. Current role, grant and managed-team filters precede aggregation.

## Q08 readiness

The owner directed text-only implementation and reserved video-dependent review for final acceptance. PARITY-REGISTER.md indexes the written observations and required controls. Exact unprovided colors, timings, measurements and tooltip wording remain pending owner review. Independent functional work continues. Intake attests evidence readiness only. No final parity or provider approval is inferred.
