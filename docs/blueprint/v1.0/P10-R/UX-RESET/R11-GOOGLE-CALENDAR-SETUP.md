# R11 — Google Calendar: owner setup for staging

Labbily's Google Calendar integration is implemented and tested with a mocked Google and the real database. A live
end-to-end check needs an OAuth client that only the owner can create. Nothing in this list needs Google verification,
billing, or production access. **Never paste a client secret, code or token into chat, Git, an issue or a log.**

## 1. Google Cloud project (staging only)
1. Open console.cloud.google.com with the Google account that will own the staging client. Create a project, for
   example `labbily-staging`. Do not reuse a production project.
2. Under **APIs & Services → Library**, enable **Google Calendar API**.

## 2. OAuth consent screen
1. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding / Audience / Data access).
2. User type **External**, publishing status **Testing**. Keep it in Testing: Labbily does not request verification.
3. App name `Labbily (staging)`, a support email, the developer contact email.
4. **Data access / scopes**: add only
   - `openid`
   - `.../auth/userinfo.email` (shown as `email`)
   - `https://www.googleapis.com/auth/calendar.events.owned`
5. **Audience → Test users**: add the Google account(s) that will run the staging test. Only these can consent.
6. In Testing mode Google expires refresh tokens after **7 days**: after that, Labbily shows "Reconnect needed" and
   the member reconnects. This is expected and is reported as the consent status.

## 3. OAuth client
1. **Credentials → Create credentials → OAuth client ID**, type **Web application**, name `labbily-staging-web`.
2. **Authorized redirect URI** (exact, HTTPS, no trailing slash):
   `https://<stable staging origin>/api/v2/oauth/google-calendar/callback`
   The stable staging origin is the branch alias of the protected Preview for `docs/blueprint-v1.0` (not a
   per-deployment URL, which changes with every deployment). No JavaScript origins are needed: the browser never
   calls Google with the client.
3. Keep the client ID and secret in Google Cloud only until step 4.

## 4. Enter the values in Labbily (staging), never in chat
Sign in to the staging provider console as the provider operator → **Integrations center**, platform configuration fields:
- `GOOGLE_CALENDAR_CLIENT_ID` — the client ID.
- `GOOGLE_CALENDAR_CLIENT_SECRET` — the client secret (stored encrypted; never shown again).
- `LABBILY_OAUTH_ORIGIN` — the same stable staging origin as in the redirect URI (origin only).
Alternatively, the same three names can be set as **Preview** environment variables of the Vercel project. Vercel
deployment protection stays on: the owner's browser is already authorized for the Preview, so Google's redirect
lands on the protected callback without opening it to anyone else.

`LABBILY_TOKEN_ENCRYPTION_KEY` is already set on staging and also encrypts the Google tokens.

## 5. Background worker on the Preview
Sync runs in the durable job worker (`POST /api/internal/drain-webhooks`, bearer `LABBILY_WORKER_SECRET`). On a
Vercel Preview it answers 403 unless the Preview environment sets `LABBILY_PREVIEW_WORKER=1`. Connecting, the
OAuth flow, the states and the per-task switch work without it; importing and exporting events need it. To run the live
sync check, the owner sets `LABBILY_PREVIEW_WORKER=1` for Preview and calls the drain endpoint with the worker secret
(or lets the existing scheduler do it). This is an owner decision because it runs background jobs against the staging
database.

## 6. Staging journey to run (owner, about 5 minutes)
1. Apps (Settings → Channels and apps): the Google Calendar card reads **Available, not turned on**. Turn it on.
2. Avatar → My profile and settings → **Google Calendar → Connect Google Calendar**. Consent with a test user.
   Back in Labbily the card reads **Connected**, with the masked account and the primary calendar.
3. Turn on **Import my events as private tasks**, press **Sync now**, wait for the worker (cron), then check Tasks:
   events of the last 30 / next 90 days appear as private meetings; recurring series stay read-only.
4. Open a task you own with a duration → **Add this task to my Google Calendar** → after the worker runs the state is
   **Synced** with an **Open in Google Calendar** link. Change its time, complete it (the event stays), turn sync off
   (the event Labbily created is removed).
5. **Disconnect**: syncing stops; tasks and Google events stay.

If a step fails, the screen states the reason (unavailable, off for the organization, reconnect needed, sync failed).

## What Labbily stores and sends
- Stored: an encrypted token bundle, a one-way hash of the Google account id, a masked email (p•••n@example.com),
  sync cursors and per-task links. No calendar contents beyond the tasks a member chose to import.
- Sent to Google: the task title and time; the description only when the member turns on "Send the task
  description". No attendees, no invitations.
- An admin sees each member's connection state only. A member's connection is never used for another member's task.
