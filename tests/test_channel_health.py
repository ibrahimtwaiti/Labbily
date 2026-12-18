import os
import time
import unittest
from unittest import mock
import test_acceptance as base
from labbily.db import transaction, now

URL = '/api/v2/channel-health'
DAY = 86400


class ChannelHealth(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def account(self, db, ident, tenant='a', channel='whatsapp', state='verified', provider=None):
        db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)",
                   (ident, tenant, channel, provider or 'p-' + ident, 'Label ' + ident, 'v1', state, now()))

    def messages(self, db, account, tenant, stamps, direction='in'):
        ticket = 't-' + account
        if not db.execute('SELECT 1 FROM service_tickets WHERE id=?', (ticket,)).fetchone():
            db.execute("INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)",
                       ('i-' + account, tenant, account, 'u-' + account, 'Customer', now()))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at) VALUES(?,?,?,?,?)",
                       (ticket, tenant, 'i-' + account, stamps[0], stamps[0]))
        for i, stamp in enumerate(stamps):
            db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
                       (f'{account}-{direction}-{i}', tenant, ticket, account, direction, 'secret-body-text', 'received', stamp, stamp))

    def seed(self):
        clock = int(time.time())
        with transaction() as db:
            self.account(db, 'ok', channel='whatsapp')
            self.account(db, 'broken', channel='instagram', state='reauthorize')
            self.account(db, 'pending', channel='messenger', state='unverified')
            self.account(db, 'quiet', channel='whatsapp')
            self.account(db, 'gone', channel='whatsapp', state='disconnected')
            self.account(db, 'zern', channel='telegram', provider='z:tg-1')
            self.account(db, 'other', tenant='b', channel='whatsapp', state='reauthorize')
            self.messages(db, 'ok', 'a', [clock - 20, clock - 2 * DAY])
            self.messages(db, 'ok', 'a', [clock - 10], 'out')
            # Inbound every day from 3 to 16 days ago, nothing in the last 48 hours.
            self.messages(db, 'quiet', 'a', [clock - (d * DAY) - 60 for d in range(3, 17)])
            self.messages(db, 'other', 'b', [clock - 60])

    def get(self, role='admin-a'):
        self.login(role)
        r = self.client.get(URL)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_settings_permission_only(self):
        for role in ['sales-a', 'reader-a']:
            self.login(role)
            self.assertEqual(self.client.get(URL).status_code, 403, role)
            self.assertEqual(self.client.post(URL + '/ok/test', json={}).status_code, 403, role)

    def test_empty_shape(self):
        data = self.get()
        self.assertEqual(data['accounts'], [])
        self.assertEqual(data['summary'], {'ok': 0, 'quiet': 0, 'broken': 0, 'pending': 0})
        self.assertIn('checked_at', data)

    def test_statuses_sources_and_series(self):
        self.seed()
        data = self.get()
        by = {a['id']: a for a in data['accounts']}
        self.assertEqual(set(by), {'ok', 'broken', 'pending', 'quiet', 'zern'})
        self.assertEqual({k: v['status'] for k, v in by.items()},
                         {'ok': 'ok', 'broken': 'broken', 'pending': 'pending', 'quiet': 'quiet', 'zern': 'ok'})
        self.assertEqual(data['summary'], {'ok': 2, 'quiet': 1, 'broken': 1, 'pending': 1})
        self.assertEqual(by['zern']['source'], 'zernio')
        self.assertEqual(by['ok']['source'], 'meta')
        self.assertEqual(by['zern']['channel'], 'telegram')
        ok = by['ok']
        self.assertEqual(len(ok['week']), 7)
        self.assertEqual(ok['week'][-1], 2)
        self.assertEqual(ok['week_total'], 3)
        self.assertIsNotNone(ok['last_inbound_at'])
        self.assertIsNotNone(ok['last_outbound_at'])
        self.assertIsNone(by['broken']['last_inbound_at'])
        self.assertEqual(set(ok), {'id', 'channel', 'label', 'source', 'status', 'last_inbound_at', 'last_outbound_at', 'week', 'week_total', 'tested'})
        self.assertTrue(ok['tested'])
        self.assertFalse(by['broken']['tested'])
        self.assertNotIn('secret-body-text', str(data))
        self.assertNotIn('p-ok', str(data))

    def test_non_meta_direct_channels_are_not_labelled_meta(self):
        # P15 final review: webchat, TikTok and Snapchat accounts were shown as "Meta direct".
        with transaction() as db:
            self.account(db, 'web', channel='webchat')
            self.account(db, 'ig', channel='instagram')
        by = {a['id']: a['source'] for a in self.get()['accounts']}
        self.assertEqual(by, {'web': 'direct', 'ig': 'meta'})

    def test_quiet_needs_a_steady_history(self):
        clock = int(time.time())
        with transaction() as db:
            self.account(db, 'sparse')
            self.messages(db, 'sparse', 'a', [clock - 5 * DAY, clock - 9 * DAY])
        self.assertEqual(self.get()['accounts'][0]['status'], 'ok')

    def test_provider_cannot_read_company_pages(self):
        # Security review (P15 gates): provider staff have no company workspace data here.
        self.login('provider')
        for path in ('/api/v2/channel-health', '/api/v2/home/today'):
            self.assertEqual(self.client.get(path).status_code, 403, path)

    def test_tenant_isolation(self):
        self.seed()
        data = self.get('admin-b')
        self.assertEqual([a['id'] for a in data['accounts']], ['other'])
        self.assertEqual(data['summary']['broken'], 1)
        self.assertEqual(self.client.post(URL + '/ok/test', json={}).status_code, 404)

    def test_test_message_is_simulation_only(self):
        self.seed()
        self.login('admin-a')
        with mock.patch.dict(os.environ, {'LABBILY_LOCAL_ONLY': ''}):
            r = self.client.post(URL + '/ok/test', json={})
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()['detail'], 'simulation_only')
        with mock.patch.dict(os.environ, {'LABBILY_LOCAL_ONLY': '1', 'VERCEL_ENV': ''}):
            r = self.client.post(URL + '/ok/test', json={})
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual(r.json()['simulated'], True)
            self.assertEqual(self.client.post(URL + '/missing/test', json={}).status_code, 404)
            self.assertEqual(self.client.post(URL + '/gone/test', json={}).status_code, 404)
        self.assertTrue({a['id']: a for a in self.get()['accounts']}['pending']['tested'] is False)
        with mock.patch.dict(os.environ, {'LABBILY_LOCAL_ONLY': '1', 'VERCEL_ENV': ''}):
            self.login('admin-a')
            self.assertEqual(self.client.post(URL + '/pending/test', json={}).status_code, 200)
        self.assertTrue({a['id']: a for a in self.get()['accounts']}['pending']['tested'])
        with transaction() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM audit WHERE action='channel.test_message' AND entity_id='ok'").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT count(*) FROM service_messages WHERE account_id='ok'").fetchone()[0], 3)


if __name__ == '__main__':
    unittest.main()
