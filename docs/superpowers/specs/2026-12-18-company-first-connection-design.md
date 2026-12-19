# P15.4 C — Guided first connection (company workspace)

Approved by the owner on 2026-12-18 ("نعم ابداء التنفيذ"). Reference: 21st.dev "Onboarding Workspace Setup" (structure only; Labbily tokens kept).

## Intent
A company admin with no channel has no obvious first step. The guide shows the way, from no channel to a working inbox, in three steps.

## Behaviour
- **Where:** the hero of the Channels page shows the guide when `firstConnectionWanted(health)` holds: the company has no account, or the guide was started and no account is `tested` yet. Otherwise it shows My channels, else the fan (as before).
- **Step 1, choose the channel:** chips for the channels this company may connect. This list follows the provider's visibility rules: these are the rows with a Connect or Simulate action. Channels chosen in the setup checklist come first, carry the tag "Chosen in setup", and the first of them is pre-selected.
- **Step 2, connect the account:** the button runs the channel's own Connect or Simulate action (Meta direct or the provider). The guide never opens a second connect flow.
- **Step 3, try receiving:** with simulation on, a test message (`POST /api/v2/channel-health/{id}/test`, simulation only, audited). Without simulation, a "check again" that reloads the health data.
- When all steps are done, the title reads "Your channel is ready", and "Show my channels" clears the guide's state and shows My channels.
- **State:** stored in localStorage `labbily.first-connection.<user id>` as `{channel, started}`. It is per browser and holds no secret.
- **Home:** for a company without channels, the "My channels" tile in Your day becomes "Connect your first channel" and opens the Channels page.

## Backend
`GET /api/v2/channel-health` adds `tested` to each account. It is true when a `channel.test_message` audit exists for the account, or the account has received an inbound message. The endpoint stays scoped to the caller's tenant.

## Accessibility
- The steps are an ordered list, and the active step has `aria-current="step"`.
- The choices are native radios in a fieldset with a hidden legend.
- Progress is shown with `<progress>` and the text "N of 3 complete".
- Results are announced through `role=status`.
- The guide passes axe in en and ar.

## Non-goals
- No live provider calls or sends.
- No change to the visibility rules.
- No server-side storage of the guide's state.
