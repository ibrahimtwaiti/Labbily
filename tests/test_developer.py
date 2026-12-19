"""P3 CH-10 API keys + public API, CH-11 signed webhooks from the event outbox, CH-14 error mapping."""
import hashlib
import hmac
import json
import os
import time
import unittest
from unittest.mock import patch

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

import test_acceptance as base
from labbily import developer
from labbily.db import now, one, rows, transaction
from labbily.main import app

PUBLIC = [(2, 1, 6, '', ('93.184.216.34', 443))]
PRIVATE = [(2, 1, 6, '', ('10.0.0.5', 443))]


class Developer(unittest.TestCase):
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    create_contact = base.Acceptance.create_contact
    post = base.Acceptance.post

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_TOKEN_ENCRYPTION_KEY'] = Fernet.generate_key().decode()

    def public(self, key):
        client = TestClient(app)
        client.headers.update({'Authorization': 'Bearer ' + key})
        return client

    def test_api_keys_are_hashed_scoped_revocable_and_tenant_bound(self):
        self.login('sales-a')
        self.assertEqual(self.client.post('/api/v2/developer/api-keys', json={'name': 'n8n', 'scopes': ['contacts:read']}).status_code, 403)
        self.login()
        own = self.create_contact('Mine', '+966500000021')
        created = self.client.post('/api/v2/developer/api-keys', json={'name': 'n8n', 'scopes': ['contacts:read']}).json()
        key = created['key']
        self.assertTrue(key.startswith('lbk_' + created['prefix']))
        listing = self.client.get('/api/v2/developer/api-keys').text
        self.assertNotIn(key, listing)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT key_hash FROM api_keys')['key_hash'], hashlib.sha256(key.encode()).hexdigest())
        self.login('admin-b')
        self.create_contact('Theirs', '+966500000022')
        client = self.public(key)
        data = client.get('/api/public/v1/contacts').json()
        self.assertEqual([c['id'] for c in data['data']], [own])
        self.assertTrue(data['request_id'])
        self.assertEqual(client.get('/api/public/v1/contacts/' + own).status_code, 200)
        # Scope, wrong key, cookie-only and tenant-in-body are all refused.
        self.assertEqual(client.post('/api/public/v1/contacts', json={'name': 'X', 'phone': '+966500000023'}).status_code, 403)
        self.assertEqual(client.get('/api/public/v1/conversations').status_code, 403)
        self.assertEqual(self.public('lbk_00000000_wrong').get('/api/public/v1/contacts').status_code, 401)
        self.assertEqual(self.client.get('/api/public/v1/contacts').status_code, 401)
        with transaction() as db:
            self.assertTrue(one(db, 'SELECT last_used_at FROM api_keys')['last_used_at'])
        self.login()
        rotated = self.client.post(f"/api/v2/developer/api-keys/{created['id']}/rotate", json={}).json()
        self.assertEqual(client.get('/api/public/v1/contacts').status_code, 401)
        writer = self.client.post('/api/v2/developer/api-keys', json={'name': 'writer', 'scopes': ['contacts:write']}).json()['key']
        w = self.public(writer)
        self.assertEqual(w.post('/api/public/v1/contacts', json={'name': 'Via API', 'phone': '+966500000024', 'tenant_id': 'b'}).status_code, 422)
        made = w.post('/api/public/v1/contacts', json={'name': 'Via API', 'phone': '+966500000024'})
        self.assertEqual(made.status_code, 201, made.text)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT tenant_id,marketing_consent FROM contacts WHERE id=?', (made.json()['data']['id'],)), {'tenant_id': 'a', 'marketing_consent': 0})
            self.assertTrue(rows(db, "SELECT id FROM audit WHERE action='contact.created.api' AND detail LIKE 'api_key:%'"))
        self.assertEqual(w.post('/api/public/v1/contacts', json={'name': 'Again', 'phone': '+966500000024'}).status_code, 409)
        self.assertEqual(self.public(rotated['key']).get('/api/public/v1/contacts').status_code, 200)
        self.client.post(f"/api/v2/developer/api-keys/{rotated['id']}/revoke", json={}).raise_for_status()
        self.assertEqual(self.public(rotated['key']).get('/api/public/v1/contacts').status_code, 401)
        self.login('admin-b')
        self.assertEqual(self.client.post(f"/api/v2/developer/api-keys/{rotated['id']}/revoke", json={}).status_code, 404)

    def test_webhooks_are_signed_retried_bounded_and_ssrf_checked(self):
        self.login()
        with patch('socket.getaddrinfo', return_value=PRIVATE):
            self.assertEqual(self.client.post('/api/v2/developer/webhooks', json={'url': 'https://hooks.example.test/in', 'events': ['contact.created']}).status_code, 422)
        self.assertEqual(self.client.post('/api/v2/developer/webhooks', json={'url': 'http://hooks.example.test/in', 'events': ['contact.created']}).status_code, 422)
        with patch('socket.getaddrinfo', return_value=PUBLIC):
            created = self.client.post('/api/v2/developer/webhooks', json={'url': 'https://hooks.example.test/in', 'events': ['contact.created']}).json()
        self.assertNotIn(created['secret'], self.client.get('/api/v2/developer/webhooks').text)
        cid = self.create_contact('Hook', '+966500000031')
        sent = []

        def receive(url, body, headers, timeout=5):
            sent.append((url, body, headers))
            return 200
        with patch('labbily.egress.post_json', side_effect=receive):
            self.assertTrue(developer.deliver_webhooks())
            self.assertFalse(developer.deliver_webhooks())
        url, body, headers = sent[0]
        event = json.loads(body)
        self.assertEqual((event['event_type'], event['payload']['contact_id']), ('contact.created', cid))
        expected = 'v1=' + hmac.new(created['secret'].encode(), headers['X-Labbily-Timestamp'].encode() + b'.' + body, hashlib.sha256).hexdigest()
        self.assertEqual(headers['X-Labbily-Signature'], expected)
        self.assertEqual(headers['X-Labbily-Event-Id'], event['event_id'])
        # A failing target is retried with backoff, then the subscription is deactivated after repeated failures.
        with transaction() as db:
            db.execute('UPDATE webhook_subscriptions SET consecutive_failures=10')
        for n in range(2):
            self.create_contact('Fail %d' % n, '+96650000004%d' % n)
        with patch('labbily.egress.post_json', return_value=500):
            self.assertTrue(developer.deliver_webhooks())
            with transaction() as db:
                failed = one(db, "SELECT * FROM webhook_deliveries WHERE error='http_500'")
                self.assertEqual(failed['state'], 'pending'); self.assertGreater(failed['next_attempt'], time.time())
                db.execute('UPDATE webhook_deliveries SET next_attempt=0')
            self.assertTrue(developer.deliver_webhooks())
        with transaction() as db:
            sub = one(db, 'SELECT active,deactivated_reason FROM webhook_subscriptions')
            self.assertEqual((sub['active'], sub['deactivated_reason']), (0, 'consecutive_failures'))
        listed = self.client.get(f"/api/v2/developer/webhooks/{created['id']}/deliveries").json()
        self.assertEqual({d['state'] for d in listed}, {'delivered', 'failed', 'pending', 'cancelled'} & {d['state'] for d in listed})
        # DNS that turns private after creation is refused at delivery time.
        with patch('socket.getaddrinfo', return_value=PUBLIC):
            self.client.put(f"/api/v2/developer/webhooks/{created['id']}", json={'url': 'https://hooks.example.test/in', 'events': ['contact.created'], 'active': True, 'revision': 1}).raise_for_status()
        rebind = self.create_contact('Rebind', '+966500000051')
        with transaction() as db:
            db.execute("UPDATE webhook_deliveries SET state='cancelled' WHERE event_id NOT IN (SELECT id FROM outbox_events WHERE resource_id=?)", (rebind,))
        with patch('socket.getaddrinfo', return_value=PRIVATE):
            self.assertTrue(developer.deliver_webhooks())
        with transaction() as db:
            row = one(db, 'SELECT d.error,d.state FROM webhook_deliveries d JOIN outbox_events e ON e.id=d.event_id WHERE e.resource_id=?', (rebind,))
        self.assertEqual((row['error'], row['state']), ('public_https_endpoint_required', 'pending'))
        self.login('admin-b')
        self.assertEqual(self.client.get(f"/api/v2/developer/webhooks/{created['id']}/deliveries").status_code, 404)
        self.assertEqual(self.client.request('DELETE', f"/api/v2/developer/webhooks/{created['id']}", json={}).status_code, 404)

    def test_meta_error_codes_map_to_categories(self):
        from labbily.meta_errors import classify
        self.assertEqual(classify({'error': {'code': 131047}}), ('reply_window_closed', False, 131047))
        self.assertEqual(classify({'error': {'code': 130429}})[:2], ('throughput_limit', True))
        self.assertEqual(classify({'error': {'code': 'x'}}), ('provider_rejected', False, None))
        self.assertEqual(classify([]), ('provider_rejected', False, None))


if __name__ == '__main__':
    unittest.main()
