# Authorized ticket updates

The inbox uses one same-origin EventSource for its visible selected ticket. Navigating to another ticket, leaving the inbox, hiding the tab or changing identity closes the source. A newly visible tab can resume its selected ticket. Workspaces without an open ticket consume no stream connection. The ticket detail GET includes the initial `stream_state`, so opening a synchronized stream does not trigger a redundant detail refresh.

## Server contract

`GET /api/v2/tickets/{ident}/stream` requires the session cookie, inbox permission and access to the ticket. Each sample rechecks the authenticated session, live role, tenant and ticket assignment. These background checks keep the existing idle-session expiry policy. A matching tenant identifier supplied by a client cannot authorize the read.

When idle the bounded generator makes five observations spaced three seconds apart. Same-process commits can wake it earlier, coalescing a 75 ms burst. Each connection has a 12 second observation window and at most 32 samples. Transactions end between observations. A wakeup carries no data and grants no access. Cross-instance writes and status-only changes still use periodic reconciliation. It runs each synchronous database sample in the thread pool. Changes emit an `update` event with the ticket version and a SHA-256 fingerprint of message IDs and statuses in the newest 1,000-message window. Heartbeats contain no conversation content. A changed delivery status therefore reaches an open view even if the ticket version is unchanged. The `access_revoked` event closes the stream after a recognized authorization failure. HTTP responses disable storage and proxy buffering.

## Client reconciliation

`TicketUpdates` ignores duplicate snapshots and older ticket versions. After a disconnect, it closes the previous source and uses exponential backoff from one to 30 seconds plus up to 300 ms of jitter. After a failed initial handshake an ordinary authorized detail read distinguishes a transient failure from denied access and reconciles changed data without a second GET. A new connection emits the current snapshot and the client reconciles any missed change from the detail API. This is snapshot recovery. It has no durable event cursor or per-message delivery guarantee.

When a change arrives, the client invalidates ticket summaries and coalesces authorized detail reads for the open ticket. It reconciles message nodes by ID, patches delivery status in place, and keeps the reply editor mounted. A reader at the end follows the latest message. A reader reviewing older messages keeps the visible message anchored. Denied access clears the affected private draft and rechecks the inbox. [Phase 07 lifecycle and browser coverage](docs/modernization/CUSTOMER_WORKSPACE.md)

## Verification and operating limits

`tests/test_workspace_data.cjs` exercises reconnect, duplicate versions, status-only changes, stale source events, revocation, failed handshakes and teardown. `tests/test_workspace_boundaries.py` consumes the real generator with disposable data, changes a message status, revokes the session and checks other-tenant and role denials. `tests/browser/service.spec.cjs` exercises the composer on both locales. These fixtures contain no live channel traffic.

The short finite SSE request fits the existing FastAPI deployment model and does not require a resident socket server or a new paid service. Each visible open ticket still causes repeated authenticated reads, and two browser tabs can hold two streams. Sustainable concurrency, Neon query cost, idle compute time and actual upstream delivery latency require representative staging or pilot measurements. Review those measurements before adopting a broker or managed transport.

Status is **Implemented & Verified** for the local authorization and recovery contract. Hosted stream buffering, production capacity and real channel delivery are **Implemented — Pending External Verification**.
