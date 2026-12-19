# Conversation message ordering — evaluation (P10.4 acceptance, 2026-12-08)

Fix under review: `d8de2e0`, `labbily.db.message_id()`. Messages are read in `(created_at, id)` order: the thread, the
older-message cursor and the realtime refetch. `created_at` has one-second resolution. Before the fix, `id` was
random `uuid4` hex, so messages in the same second came back in random order. A new id is 16 hex digits of
`time_ns()` behind a per-process monotonic guard, then 16 random hex digits. It keeps the 32-hex shape and needs no
migration.

## What it guarantees, and the evidence

| Scenario | Result | Evidence |
|---|---|---|
| Messages written one after another in one process, same second | creation order | `test_same_second_messages_keep_their_written_order` (old code 3/3 fail, fix 10/10); browser grouped-notes test 10/10 |
| Concurrent writers in one process (8 threads × 500) | unique; each thread's ids in its own order | `test_concurrent_threads_get_unique_ids_in_order_per_thread` |
| Several processes (4 × 3000) | unique (64 random bits); each process in order | `test_separate_processes_get_unique_ids` |
| Identical clock readings; clock stepping backwards | still strictly increasing in the process (guard `max(now, last + 1)`) | `test_identical_and_backward_clock_readings_still_increase` |
| Delayed webhook (sent an hour earlier, arrives now) | placed where it arrived; the bubble shows the time the customer sent it (`occurred_at`) | `test_delayed_webhook_appears_where_it_arrived_and_keeps_its_sent_time` |
| Cursor pagination over legacy random and new ids, same and different seconds | no gaps, no repeats; the thread and the pages agree on one `(created_at, id)` order | `test_cursor_walks_mixed_legacy_and_new_ids_without_gaps_or_repeats` |
| Realtime reconciliation | the client keeps the server order (`reconcileThreadMessages` moves nodes to it); the stream fingerprint changes on any insert | browser jump-to-latest and grouped-notes tests; separator fix below |

## What it does not guarantee

- **Causal order across instances.** Two Vercel instances read different clocks. If B's clock runs behind A's, B
  can write after A in the same second and still sort first. The bound: an inversion needs both messages in the
  same `created_at` second, and less time between them than the skew. `created_at` comes from the same instance
  clocks, so this limit already applied across seconds before the fix; the fix does not widen it. Every reader
  still sees one stable order (`test_skewed_instances_agree_on_one_order_even_when_it_is_not_causal`).
- **Legacy same-second pairs.** Rows stored before `d8de2e0` keep their random ids. Inside one second they keep
  their stored, arbitrary order. A legacy id and a new id in the same second compare by hex value. Different
  seconds are unaffected.
- **List snippet after a delayed webhook.** The conversation list's last message sorts by `occurred_at` first
  (indexed by `service_messages_ticket_direction`). The thread sorts by arrival. After a delayed webhook, the list
  can show the agent's reply while the bottom of the thread shows the late customer message. Recorded as an
  observation; no change made.

## Defect found and fixed during this evaluation

When a late webhook puts an earlier day after a later one, the thread repeats that day's separator. Both rows were
keyed `day:<date>`. The reconciler's `Map` tracked only one of them, so each live re-render left an orphan behind:
14 rows with 10 distinct keys after three updates. Separators are now keyed by date and occurrence. Regression:
`inbox-conversation-space` "a late message from an earlier day…" (old code 3/3 fail).

## Database-backed sequence — recorded for P10.10, not adopted now

The alternative is a per-conversation `seq BIGINT`, assigned in the insert transaction as `max(seq) + 1` under the
ticket row lock. Every human, agent and automation insert already updates `service_tickets.version`, so that lock
already exists. Ordering would use `(seq)` and the cursor `seq < ?`. The message `id` would become pure identity.
That gives causal order per conversation, independent of instance clocks.

- Cost: migration 034+ (add the column, backfill from `(created_at, id)`, unique `(ticket_id, seq)`), nine insert
  sites, the cursor format, the PostgreSQL job and an owner-run production migration.
- Adopt it when there is evidence of an ordering inversion in production: two messages in one conversation, in the
  same second, from different instances, in an order a person noticed. Also adopt it when another change needs a
  per-conversation sequence anyway, such as gap-free sync or delivery receipts keyed by sequence.
- Until then, the time-ordered id meets the requirement: one stable order for every reader, creation order within
  an instance, and no migration.
