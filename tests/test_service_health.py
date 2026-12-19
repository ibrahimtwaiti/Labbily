import unittest
import test_acceptance as base
import test_service_v2 as fixtures
from labbily.db import transaction
from labbily.service_health import queue_health

class QueueHealth(unittest.TestCase):
    setUp=base.Acceptance.setUp
    tearDown=base.Acceptance.tearDown
    login=base.Acceptance.login

    def test_age_retries_and_workspace_scope(self):
        aid=fixtures.ServiceV2.account(self)
        fixtures.ServiceV2.incoming(self,aid)
        with transaction() as db:db.execute("UPDATE service_events SET state='pending',received_at=100,next_attempt=0")
        self.assertFalse(queue_health('a',clock=1000)['healthy'])
        self.assertTrue(queue_health('b',clock=1000)['healthy'])
        with transaction() as db:db.execute('UPDATE service_events SET next_attempt=1200')
        self.assertTrue(queue_health('a',clock=1000)['healthy'])
        self.assertEqual(queue_health('a',clock=1000)['queues']['inbound']['pending'],1)
        with transaction() as db:db.execute("UPDATE service_events SET state='dead'")
        self.assertFalse(queue_health('a',clock=1000)['healthy'])

    def test_paused_outgoing_does_not_hide_unknown_result(self):
        aid=fixtures.ServiceV2.account(self);_,t,_,_=fixtures.ServiceV2.incoming(self,aid)
        fixtures.ServiceV2.enqueue(self,t)
        c=self.client.get('/api/v2/settings').json();c['sending_paused']=True
        self.client.put('/api/v2/settings',json=c)
        with transaction() as db:db.execute('UPDATE service_outbox SET created_at=100')
        self.assertTrue(queue_health('a',clock=1000)['healthy'])
        with transaction() as db:db.execute("UPDATE service_outbox SET state='unknown'")
        self.assertFalse(queue_health('a',clock=1000)['healthy'])
        self.login('provider')
        r=self.client.get('/api/admin/workspaces/a/integration-operations').json()
        self.assertEqual(r['health']['queues']['outbound']['needs_review'],1)

    def test_bounded_retry_and_stuck_claims(self):
        aid = fixtures.ServiceV2.account(self)
        _, ticket, *_ = fixtures.ServiceV2.incoming(self, aid)
        fixtures.ServiceV2.enqueue(self, ticket)
        with transaction() as db:
            db.execute("UPDATE service_outbox SET state='retry',next_attempt=1100,created_at=100,attempts=2")
        row = queue_health('a', clock=1000)['queues']['outbound']
        self.assertEqual((row['retrying'], row['due'], row['oldest_due_seconds']), (1, 0, 0))
        self.assertEqual(queue_health('a', clock=1200)['queues']['outbound']['oldest_due_seconds'], 100)
        self.assertEqual(queue_health('b', clock=1200)['queues']['outbound']['retrying'], 0)
        with transaction() as db:
            db.execute("UPDATE service_outbox SET state='sending',claimed_at=1100")
        self.assertTrue(queue_health('a', clock=1400)['healthy'])
        self.assertEqual(queue_health('a', clock=1401)['queues']['outbound']['stuck_sending'], 1)
