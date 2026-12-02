# Workspace data caching

The authenticated shell uses `api()` in `labbily/static/app.js`. `WorkspaceQueryCache` in `workspace-data.js` holds explicitly allowed GET responses in browser memory. The server remains the authority for all reads and writes. The app rechecks `/api/me` before rendering a subsequent route and on return to a visible tab. The initial session supplies the first route's security context.

| Data used by a workspace view | Freshness window in seconds |
|---|---:|
| CRM directory and its customer-stage filter | 45 |
| CRM settings | 180 |
| Team options and workspace teams | 90 |
| Field definitions | 120 |
| Ticket summaries | 7 |
| Saved replies and inbox views | 60 |
| Agent, workflow and campaign lists | 20 |

The key includes tenant, user, role, language, resource path and sorted query parameters. Cursor pages, filters and languages consequently occupy distinct entries. Provider and sales reads go to the network. Provider access crosses account scopes, and sales access can change when a record is reassigned. Details, attachments, signed URLs, subscriptions, exports and custom-header reads also use the network. Private API responses carry `no-store`. The public catalog and brand stylesheet support conditional responses. Only fingerprinted public static assets carry year-long immutable caching.

## Changes and failures

Concurrent consumers of the same key join one fetch. Each receives a clone and can cancel independently. When the last consumer leaves, the client aborts the request. Identity resets and tag invalidation also abort matching work. A loader that completes after cancellation cannot commit its old response. The cache evicts entries older than five minutes on access or insertion and caps occupancy at 80 entries.

A successful write invalidates the read models listed in `dirtyWorkspaceModels`. For example, identity updates invalidate contacts and tickets. An unclassified write clears the cache. A same-origin tab notification contains the affected tags. Logout, an identity change or session expiry also clears pending reads, the dialog and selected conversation. Login and session cookies stay under the existing server policy. Browser storage retains presentation preferences such as the contact layout. Private DTOs and composer drafts stay in memory.

CRM directory reads support stale-while-revalidate on the first page. The request generation and connected grid must still match to repaint it. Other views wait for fresh data after their freshness window. Exact-key reads retry once after a transport error or HTTP 502, 503 or 504. Mutations are submitted once and retain domain-specific idempotency and version checks. Ticket details and permission checks bypass query reuse. The contact directory and inbox use cursor pagination. Scrolling near the load-more control starts the next page. A disabled control suppresses further requests while that page loads. Keyboard users can activate the same button directly. Filtering resets the cursor, and responses from a previous filter cannot replace the current results.

Opening a ticket previews its read receipt by temporarily hiding the unread badge after the server authorizes the detail. A confirmed write clears the count for the selected version. A rejected or stale write restores the badge. Reply delivery, assignment, permissions and billing continue to await server confirmation.

## Evidence and limits

Run `node --test tests/test_workspace_data.cjs` for coalescing, consumer cancellation, late completions after an identity change, tag invalidation, cloned results, bounded retention and stale refresh. `tests/test_workspace_boundaries.py` exercises private HTTP headers and public validators. `window.workspaceDataMetrics()` returns counts of hits, misses, stale reads, joined reads and stream activity without recording URLs or payloads. The reproducible navigation benchmark reports these counts for a synthetic workload. The browser scenarios in `tests/browser/collection-feedback.spec.cjs` exercise cursor scrolling, keyboard pagination and a rejected read receipt through the ordinary workspace entry. They use controlled page responses on the disposable server. Fleet-wide cache performance and cross-device revocation latency require separate operational measurements.

Status for keyed read reuse and cancellation is **Implemented & Verified** in isolated tests. Server changes made by another device become visible on revalidation. No distributed invalidation service is deployed.
