# Enterprise SaaS · UI and UX · P13_REVISION
Preserve the approved Labbily identity, light navigation, P12 shared controls, design tokens and P11 metrics. Improve the scoped journeys within those foundations. Inspect current components before introducing variants. Do not clone Qhub assets or impose a new page template. MOTION-DESIGN.md and EXPERIENCE-TESTS.md apply to every pack.

## 1. Visual hierarchy and navigation
- Use semantic surface, border, type, spacing, icon and state tokens in both themes. Prioritize page purpose, current context and one primary action. Reserve accent for selection and action. Limit nested cards. Use searchable tiles for discovery, compact lists for repeated work, tables for comparison and forms for decisions. Pair every status with an icon and accessible text.
- Keep familiar routes, role boundaries and the P12 workspace shell. Show labels on keyboard focus as well as hover. Offer advanced settings on demand. Preserve filters and return focus across details. Use a safe route fallback on revoked access. Do not expose operator controls to regular employees.
- Reuse stable skeletons, explicit empty and filtered-empty states, inline errors with next step, localized saving and conflict states. Preserve input on recoverable failure. Keep secrets and customer content out of logs, toasts and persisted navigation. Confirm irreversible actions. Offer undo only for genuinely reversible changes.

## 2. Applied lessons from the supplied Qhub walkthrough
| Time | Observation | Labbily decision within P13 |
|---|---|---|
| 00:27–01:05 | Channel gallery, guide beside account, WhatsApp comparison | Search by channel, show verified methods and cost, guide alongside the current step, recover from interruption. Avoid a fixed number of methods. |
| 01:05–01:14 | Live configuration preview | Apply preview to templates and follow-up steps using synthetic data. No new site widget required. |
| 01:15–01:46 | Web workspace with channel badges, customer details and internal note | Keep stable columns and narrow-screen drill-down. Distinguish note, customer, agent, bot and system event by author, icon and text. |
| 01:46–02:34 | Per-account settings and human escalation | Show effective channel policy, takeover reason and who replies next. Use explicit text and consistent scale, no invented satisfaction scores. |
| 02:35–03:02 | Team, campaigns and performance | Integrate role visibility, scoped reports and meaningful denominators into existing views. Use preview before any public action. |
| 03:03–03:12 | Mobile list and dedicated chat screen | Preserve mobile routes, thumb reach and back-stack position. Keep screen navigation separate from composing. |

The video is a reference for interaction ideas. Overlaid magnifiers, tilted mockups, gradients and tracking lines belong to its presentation. It provides no proof of runtime performance. No new native app, separate AI studio or marketing redesign in this scope.

## 3. End-to-end decisions
**Connections.** Search → compare → authorize → verify → assign → confirm readiness. Show eligible providers, sandbox vs live, current account and last successful event. Provide a scoped test with no dispatch by default. Offer resume from safe data only. Separate connection, sync and send readiness. Distinguish unconnected, connecting, connected, degraded, reconnect, blocked and disabled. No claim of verification or free production. Confirm account replacement, disconnect and cost impact.
- WhatsApp Cloud and Coexistence are modes. Explain app retention, consent, QR expiry, source, human takeover, partial history and explicit resume. Instagram, Messenger and Telegram reflect actual grants. TikTok explains reply limits. X distinguishes public replies, DMs, funding and missing history. Google uses a location-aware review view with public preview, human approval and no private reply.
**Inbox.** Retain P12 card fields, two-row composer, delivery icons and profile panel. Keep list selection size stable. Scope reply and note drafts by user, tenant, account, surface and thread. Keep attachment state honest. Preserve scroll on incoming messages. Show jump-to-latest only as needed. Offer searchable quick replies, safe keyboard actions and visible alternatives. Restore focus after the profile panel closes. Avoid duplicate AI and human responses.
**Mobile.** Reuse existing drawer or navigation. Prioritize one active task per view. Keep critical controls clear of safe areas and the soft keyboard. Mirror layout for RTL without corrupting phone numbers or handles. Return to the same list, draft and selection. Do not require gestures alone.
**Follow-ups and reporting.** Use FOLLOWUP-UX.md. Separate draft, test, publish, pause and send. Keep existing reports authoritative. Provide table equivalents, readable units and scoped quota. Distinguish estimates from confirmed usage. Tenant admins see their accounts, operators only authorized aggregates. No payment button by default.
