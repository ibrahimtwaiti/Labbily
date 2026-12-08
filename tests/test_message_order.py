"""Messages written in the same second keep the order they were written in (thread and older-message pages)."""
import time
import unittest
from unittest.mock import patch
from uuid import uuid4
import test_service_v2 as service_tests
from labbily.db import transaction, one, message_id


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


if __name__ == '__main__':
    unittest.main()
