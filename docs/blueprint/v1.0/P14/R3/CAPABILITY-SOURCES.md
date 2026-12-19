# P14-R3 owner corrections 2 · capability sources (read-only check of P13 and the code)

Checked 2026-12-17 on `docs/blueprint-v1.0` at `ee015d6`. P13 is at P13.19 (`docs/blueprint/v1.0/P13/progress.json`, P13.0–P13.19 complete, all `LOCAL_VERIFIED`; P13.20 and P13.21 are not done). No P13 file was changed. Every marketing claim below is limited to what these sources prove. "Local" means built and tested with synthetic records and mocks only; P13 records no live operation, live permission test or production enablement ("External evidence BLOCKED by scope", P13.19).

## Channels (C05)
| Channel | Source | What the site may say | What it must not say |
|---|---|---|---|
| WhatsApp Business (Cloud) | `labbily/service.py` `CHANNELS`, `capabilities()`; `channels.json` (R2) | private messages, templates, media, delivery and read states; current test mode needs Meta approval to go live | live customer sending today |
| WhatsApp Coexistence | P13.17, `CHANNEL-EXPANSION.md`, `labbily/zernio_phone.py` | keep the number on the WhatsApp Business app and Labbily together, local only | full history, groups, calls |
| Instagram | `service.py`; `zernio_social.py` | private messages (DMs) | comments or public engagement (out of scope in `CAPABILITIES.md`) |
| Facebook Messenger | `service.py`; `zernio.py` `PLATFORMS` | Page messages | comments |
| Website chat | `labbily/webchat.py`, `service.py` | visitor chat in the same inbox | — |
| Telegram | `db.py` channel check, `zernio_events.py`, `channel-directory.js` "Bot messages only" | bot messages, local only | personal accounts, history, file sending |
| X (Twitter) | `X-TWITTER.md`, P13.1–P13.10, `zernio.py` `PLATFORMS` | private DMs and separate public replies a person approves, local only | AI or scheduled follow-ups (X13), standalone posts, complete history |
| TikTok Business | `CHANNEL-EXPANSION.md`, P13.18, `service_channels.py` readiness `blocked_pending_approved_business_messaging_contract` | replies to a customer's private message within 48 hours (up to 10) and separate public comments, local only, awaiting TikTok approval | proactive messages, available now |
| Google Business Profile | P13.19, `zernio_reviews.py`, `channel-directory.js` "Location reviews and public replies only" | location reviews and public replies, local only | private messages, follow-ups |
| Snapchat | `service.py` reason `public_profile_or_referral_only_not_customer_dm`, `service_channels.py` `snap_sync` (read-only public profile and lifetime stats, needs `approval_reference`) returns `customer_messaging: False`; `tests/test_service_completion.py::test_snap_read_only_sync_scopes_profile` | public profile and referral source | any customer messaging |

No channel has an owner-approved commercial announcement, so every channel stays "not announced" (R2 rule in `channels.json`).

## AI agents (C04)
- `labbily/agent_engine.py`: per-channel deployment in one of four modes (`suggest`, `internal`, `auto`, `hybrid`, also in `static/agents.js`). An automatic reply is sent only in `auto` or `hybrid`, only from an **approved answer** that matches exactly, only when the workspace has live operation enabled and the conversation is unassigned, not paused and not snoozed (`dispatch_allowed`, `handle_inbound`). A partial match becomes a suggestion for review; a fuzzy match is never sent.
- Hand-over (`decide` `HUMAN` terms, `no_reliable_source`, usage limit, delivery policy): automation is paused, the conversation moves to "waiting on team", it is given to a supervisor or admin, and an internal note records the reason and the next step.
- A `followup` tool creates a follow-up task for the team.
- Workspace limits: up to 3 agents and 500 runs a month by default (`DEFAULT_LIMITS`), lower when the plan says so.
- On Zernio channels (Telegram, X, TikTok, Instagram and Messenger through Zernio), an answer is turned into a review note (`local` path in `handle_inbound`), so the site does not claim automatic replies there.

## Smart follow-ups (C04)
- P13.13–P13.16 (`followups.py`, `followup_policy.py`, `followup_dispatch.py`, `followup_builder.py`), `SMART-FOLLOWUPS.md`: 1–3 steps, at most 72 hours, triggers `manual`, `inbound`, `no_response`, `stage_changed`, `booking`, `workflow`; quiet hours in the workspace time zone; stop on the customer's reply, goal or opt-out; a human hand-over pauses it; preview never sends; channels `whatsapp`, `instagram`, `messenger`, `telegram`, `tiktok` (TikTok within its reply limits). X and Google reviews are excluded.

## Automation (C03)
`labbily/graph_runtime.py` `REGISTRY` (served to the builder): triggers `new_conversation`, `incoming_message`, `new_customer`, `conversation_status_changed`, `manual_trigger`, `sub_workflow_trigger`; logic `if_else`, `switch`, `filter`, `parallel_branch`, `join`, `stop_execution`; conversation `send_message`, `send_whatsapp_template`, `wait_for_reply` (reply/timeout), `assign_conversation`, `close_conversation`, `human_handoff`, `create_note`; CRM `add_tag`, `remove_tag`, `update_customer_status`; timing `delay`; flow `execute_sub_workflow`, `return_result`; AI `run_ai_agent` with three outcomes `answer`, `review`, `handover` (published agent only, return-only: the flow decides what to send). The showcase uses only these node types and their real ports.
