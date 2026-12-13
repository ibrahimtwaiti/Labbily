import json
import os
import time
import unittest
from unittest.mock import patch

import httpx
import test_service_v2 as baseline
from labbily import jobs, service
from labbily.db import one, transaction


class QueueSafety(unittest.TestCase):
    setUp = baseline.ServiceV2.setUp
    tearDown = baseline.ServiceV2.tearDown
    login = baseline.ServiceV2.login
    incoming = baseline.ServiceV2.incoming
    account = baseline.ServiceV2.account
    enqueue = baseline.ServiceV2.enqueue

    def test_late_result_cannot_replace_manual_resolution(self):
        _, ticket, *_ = self.incoming()
        self.enqueue(ticket).raise_for_status()

        def stalled(*args):
            with transaction() as db:
                ident = one(db, 'SELECT id FROM service_outbox')['id']
                db.execute('UPDATE service_outbox SET claimed_at=1')
            self.assertFalse(service.send_outbox())
            self.client.post('/api/v2/outbox/' + ident + '/reconcile', json={
                'action': 'accepted', 'provider_id': 'confirmed', 'evidence': 'verified separately',
            }).raise_for_status()
            return httpx.Response(200, json={'messages': [{'id': 'late'}]})

        with patch.object(service, 'provider_request', side_effect=stalled) as provider:
            self.assertTrue(service.send_outbox())
            self.assertFalse(service.send_outbox())
            provider.assert_called_once()
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT error FROM service_outbox')['error'], 'manually_reconciled')
            self.assertEqual(one(db, "SELECT provider_id FROM service_messages WHERE direction='out'")['provider_id'], 'confirmed')

    def seed_jobs(self, tid, size, state):
        stamp = int(time.time())
        account = 'channel-' + tid
        os.environ['LABBILY_CHANNEL_' + account.upper() + '_TOKEN'] = 'synthetic-only'
        with transaction() as db:
            db.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at)
                VALUES(?,?,'whatsapp',?,'fixture','v27.0','verified','2026-01-01')""", (account, tid, account))
            db.execute("""INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at)
                VALUES(?,?,?,?,'fixture','2026-01-01')""", (tid,tid,account,tid))
            db.execute("""INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at,last_customer_at)
                VALUES(?,?,?,?,?,?)""", (tid,tid,tid,stamp,stamp,stamp))
            for n in range(size):
                mid = f'{tid}-{n:03}'
                db.execute("""INSERT INTO service_messages
                    (id,tenant_id,ticket_id,account_id,direction,body,status,author_id,occurred_at,created_at)
                    VALUES(?,?,?,?,'out','test','queued',?,?,?)""", (mid,tid,tid,account,'admin-'+tid,stamp,stamp))
                db.execute("""INSERT INTO service_outbox
                    (id,tenant_id,message_id,request_key,payload_hash,payload,state,created_at,claimed_at)
                    VALUES(?,?,?,?,'fixture',?,?,?,1)""", (mid,tid,mid,mid,json.dumps({'kind':'text'}),state,stamp))

    def test_stale_backlog_bounded_and_drains_without_replay(self):
        self.seed_jobs('a', 101, 'sending')
        with patch.object(service, 'provider_request') as provider:
            for expected in (50, 100, 101):
                self.assertFalse(service.send_outbox())
                with transaction() as db:
                    count = db.execute("""SELECT count(*) FROM service_outbox o JOIN service_messages m
                        ON m.id=o.message_id WHERE o.state='unknown' AND m.status='unknown'""").fetchone()[0]
                    self.assertEqual(count, expected)
            provider.assert_not_called()

    def test_busy_tenant_does_not_starve_second_sender(self):
        self.seed_jobs('a', 12, 'queued')
        self.seed_jobs('b', 2, 'queued')
        sent = []
        def accept(account, *_):
            sent.append(account['tenant_id'])
            return httpx.Response(200, json={'messages': [{'id': str(len(sent))}]})
        with patch.object(service, 'provider_request', side_effect=accept):
            while service.send_outbox():
                self.assertLessEqual(len(sent), 14)
        self.assertEqual(sent[:4], ['a', 'b', 'a', 'b'])
        self.assertEqual(len(sent), 14)

    def test_maintenance_runs_once_per_minute_and_expires_again(self):
        with patch.object(jobs, 'time') as clock, patch.object(jobs, '_cleanup') as cleanup:
            clock.monotonic.return_value = 1
            for value in (1000, 1001, 1059, 1060):
                clock.time.return_value = value
                jobs.tick()
            self.assertEqual(cleanup.call_count, 2)

    def test_poison_event_redrive_is_scoped_and_single_use(self):
        aid = self.account()
        with transaction() as db:
            db.execute("""INSERT INTO service_events(id,account_id,event_key,payload,received_at)
                VALUES('poison',?,'invalid','{',1)""", (aid,))
        for attempt in range(1, 6):
            self.assertFalse(service.process_event())
            with transaction() as db:
                event = one(db, "SELECT * FROM service_events WHERE id='poison'")
                self.assertEqual(event['attempts'], attempt)
                self.assertEqual(event['state'], 'pending' if attempt < 5 else 'dead')
                self.assertGreater(event['next_attempt'], int(time.time()))
                db.execute("UPDATE service_events SET next_attempt=0 WHERE id='poison'")
        path = '/api/v2/events/poison/retry'
        for actor, status in [('admin-b', 404), ('sales-a', 403), ('admin-a', 200), ('admin-a', 404)]:
            self.login(actor)
            self.assertEqual(self.client.post(path, json={}).status_code, status)

    def test_process_exit_after_claim_recovers_without_a_second_send(self):
        import subprocess
        import sys
        from labbily.db import path, postgres
        self.seed_jobs('a', 1, 'queued')
        script = """import os
from labbily import service
service.provider_request = lambda *args: os._exit(42)
service.send_outbox()"""
        env = dict(os.environ, LABBILY_LOCAL_ONLY='1')
        if not postgres():
            env['LABBILY_DB'] = path()
        result = subprocess.run([sys.executable, '-c', script], env=env, timeout=15)
        self.assertEqual(result.returncode, 42)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT state FROM service_outbox')['state'], 'sending')
            db.execute('UPDATE service_outbox SET claimed_at=1')
        with patch.object(service, 'provider_request') as provider:
            self.assertFalse(service.send_outbox())
            provider.assert_not_called()
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT state FROM service_outbox')['state'], 'unknown')

    def test_rollback_does_not_consume_cleanup_reservation(self):
        with patch.object(jobs, '_cleanup', side_effect=RuntimeError('interrupted')):
            with self.assertRaises(RuntimeError):
                jobs.tick()
        with transaction() as db:
            self.assertIsNone(one(db, "SELECT position FROM worker_cursors WHERE name='security_cleanup'"))

    def test_revoked_grant_blocks_previously_queued_send(self):
        aid, ticket, *_ = self.incoming()
        self.enqueue(ticket).raise_for_status()
        with transaction() as db:
            db.execute("UPDATE service_tickets SET assignee_id='sales-a' WHERE id=?", (ticket['id'],))
            db.execute("UPDATE service_messages SET author_id='sales-a' WHERE direction='out'")
            db.execute('UPDATE service_accounts SET grants_restricted=1 WHERE id=?', (aid,))
        with patch.object(service, 'provider_request') as provider:
            self.assertTrue(service.send_outbox())
            provider.assert_not_called()
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT state FROM service_outbox')['state'], 'blocked')
