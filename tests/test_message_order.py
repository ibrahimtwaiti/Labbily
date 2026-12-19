"""Messages written in the same second keep the order they were written in (thread and older-message pages).

P10.4 acceptance of `db.message_id()`: concurrency, several processes, identical and backward clock readings,
delayed webhooks, cursor pagination over mixed legacy (random) and new (time-ordered) ids, and the limit that a
clock prefix gives one consistent order, not causal order, across instances whose clocks differ.
"""
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
import unittest
from unittest.mock import patch
from uuid import uuid4
import test_service_v2 as service_tests
from labbily.db import transaction, one, message_id, uid
from labbily import db as database


class MessageOrder(unittest.TestCase):
    # Reuse the service suite's fixture and helpers without inheriting (and re-running) its tests.
    V2 = service_tests.ServiceV2
    setUp, tearDown, login, account, incoming = V2.setUp, V2.tearDown, V2.login, V2.account, V2.incoming

    def write(self, ticket, body):
        with transaction() as db:
            version = one(db, 'SELECT version FROM service_tickets WHERE id=?', (ticket,))['version']
        r = self.client.post('/api/v2/tickets/' + ticket + '/messages', json={'version': version, 'body': body, 'direction': 'note'},
                             headers={'Idempotency-Key': str(uuid4())})
        self.assertEqual(r.status_code, 201, r.text)

    def test_same_second_messages_keep_their_written_order(self):
        aid, t, *_ = self.incoming(stamp=int(time.time()) - 60)
        frozen = int(time.time())
        bodies = ['note %d' % i for i in range(12)]
        with patch('time.time', return_value=frozen):  # every note gets the same created_at second
            for body in bodies: self.write(t['id'], body)
        thread = [m['body'] for m in self.client.get('/api/v2/tickets/' + t['id']).json()['messages'] if m['direction'] == 'note']
        self.assertEqual(thread, bodies)
        # The older-messages cursor walks the same order: everything before note 9 is notes 0-8, oldest first.
        ninth = next(m for m in self.client.get('/api/v2/tickets/' + t['id']).json()['messages'] if m['body'] == 'note 9')
        page = self.client.get('/api/v2/tickets/' + t['id'] + '/messages', params={'before': '%d|%s' % (ninth['created_at'], ninth['id']), 'limit': 100}).json()
        self.assertEqual([m['body'] for m in page['messages'] if m['direction'] == 'note'], bodies[:9])

    def test_message_ids_sort_in_creation_order_and_keep_their_shape(self):
        ids = [message_id() for _ in range(2000)]
        self.assertEqual(ids, sorted(ids))
        self.assertEqual(len(set(ids)), len(ids))
        self.assertTrue(all(len(i) == 32 and int(i, 16) >= 0 for i in ids))

    def test_concurrent_threads_get_unique_ids_in_order_per_thread(self):
        def batch(_):
            return [message_id() for _ in range(500)]
        with ThreadPoolExecutor(8) as pool: batches = list(pool.map(batch, range(8)))
        every = [i for b in batches for i in b]
        self.assertEqual(len(set(every)), len(every))
        for b in batches: self.assertEqual(b, sorted(b))

    def test_separate_processes_get_unique_ids(self):
        # Each process has its own guard; uniqueness across processes comes from the 64 random bits.
        code = 'from labbily.db import message_id\nprint("\\n".join(message_id() for _ in range(3000)))'
        outputs = [subprocess.run([sys.executable, '-c', code], capture_output=True, text=True, check=True).stdout.split() for _ in range(4)]
        every = [i for out in outputs for i in out]
        self.assertEqual(len(set(every)), 12000)
        for out in outputs: self.assertEqual(out, sorted(out))

    def test_identical_and_backward_clock_readings_still_increase(self):
        readings = iter([5_000_000_000] * 3 + [4_000_000_000] * 3)  # a frozen clock, then a step backwards
        with patch.object(database, 'time_ns', lambda: next(readings)):
            ids = [message_id() for _ in range(6)]
        self.assertEqual(ids, sorted(ids))
        self.assertEqual(len({i[:16] for i in ids}), 6)

    def insert(self, ticket, account, ident, second, body):
        with transaction() as db:
            db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,kind,body,status,occurred_at,created_at) VALUES(?,?,?,?,'note','text',?,'internal',?,?)",
                       (ident, 'a', ticket, account, body, second, second))

    def walk(self, ticket):
        latest = self.client.get('/api/v2/tickets/' + ticket).json()['messages']
        pages, before = [], latest[0]
        while True:
            page = self.client.get('/api/v2/tickets/' + ticket + '/messages', params={'before': '%d|%s' % (before['created_at'], before['id']), 'limit': 2}).json()
            pages = page['messages'] + pages
            if not page['more']: break
            before = page['messages'][0]
        return latest, pages + latest

    def test_cursor_walks_mixed_legacy_and_new_ids_without_gaps_or_repeats(self):
        aid, t, *_ = self.incoming(stamp=1_700_000_000)
        base = 1_800_000_000
        rows = [(uid(), base, 'legacy a'), (uid(), base, 'legacy b'), (uid(), base + 1, 'legacy c'),
                (message_id(), base + 1, 'new d'), (message_id(), base + 1, 'new e'), (message_id(), base + 2, 'new f'), (uid(), base + 2, 'legacy g')]
        for ident, second, body in rows: self.insert(t['id'], aid, ident, second, body)
        latest, walked = self.walk(t['id'])
        ids = [m['id'] for m in walked]
        self.assertEqual(len(ids), len(set(ids)))  # no repeats across pages
        notes = [m for m in walked if m['direction'] == 'note']
        self.assertEqual(len(notes), len(rows))     # no gaps
        expected = [body for _, _, body in sorted(rows, key=lambda r: (r[1], r[0]))]
        self.assertEqual([m['body'] for m in notes], expected)  # one order: (created_at, id), same in the thread and the pages
        # New ids keep their creation order inside a second; seconds still decide between legacy and new rows.
        self.assertLess(expected.index('new d'), expected.index('new e'))
        self.assertEqual([m['body'] for m in notes if m['created_at'] == base], sorted(['legacy a', 'legacy b'], key=lambda b: next(r[0] for r in rows if r[2] == b)))
        self.assertTrue(all(expected.index(b) < expected.index('new f') for b in ['legacy a', 'legacy b', 'legacy c', 'new d', 'new e']))

    def test_skewed_instances_agree_on_one_order_even_when_it_is_not_causal(self):
        # Instance B's clock runs 5 ms behind A's. B writes 1 ms after A, in the same second: its id sorts first.
        # The prefix promises one stable order for every reader (thread, pages, stream), not causal order across
        # instances; the documented bound is "same second and within the clock skew" (P10/MESSAGE-ORDERING.md).
        aid, t, *_ = self.incoming(stamp=1_700_000_000)
        second = 1_800_000_000
        a = f'{second * 10**9 + 400_000_000:016x}' + uid()[:16]
        b = f'{second * 10**9 + 396_000_000:016x}' + uid()[:16]
        self.insert(t['id'], aid, a, second, 'written first on A')
        self.insert(t['id'], aid, b, second, 'written second on B')
        latest, walked = self.walk(t['id'])
        thread = [m['body'] for m in latest if m['direction'] == 'note']
        self.assertEqual(thread, ['written second on B', 'written first on A'])
        self.assertEqual([m['body'] for m in walked if m['direction'] == 'note'], thread)

    def test_delayed_webhook_appears_where_it_arrived_and_keeps_its_sent_time(self):
        aid, t, *_ = self.incoming(mid='early', stamp=int(time.time()) - 120)
        self.write(t['id'], 'agent note after the first message')
        sent = int(time.time()) - 3600  # the customer sent it an hour ago; the webhook arrives now
        self.incoming(aid, mid='late', stamp=sent)
        thread = self.client.get('/api/v2/tickets/' + t['id']).json()['messages']
        self.assertEqual(thread[-1]['provider_id'], 'late')            # arrival order: the reader sees what is new at the bottom
        self.assertEqual(thread[-1]['occurred_at'], sent)              # its bubble still shows when the customer sent it
        self.assertGreater(thread[-1]['created_at'], thread[-2]['created_at'] - 1)


if __name__ == '__main__':
    unittest.main()
