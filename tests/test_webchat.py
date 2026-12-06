"""CH-08 website chat: domain allowlist, hashed visitor sessions, anti-abuse limits, inbox round trip without a
provider call, visitor isolation and tenant isolation."""
import unittest
from unittest.mock import patch

import test_acceptance as base
from labbily import service
from labbily.db import one, rows, transaction

SITE = 'https://shop.example.com'


class WebChat(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def widget(self, **extra):
        self.login()
        data = {'label': 'Website', 'origins': [SITE + '/'], 'greeting': 'Hi, how can we help?', 'offline_message': 'We reply in working hours.', 'whatsapp_number': '+966 50 000 0000', **extra}
        r = self.client.post('/api/v2/webchat-widgets', json=data)
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def public(self, method, key, path, origin=SITE, token=None, json=None):
        headers = {'Origin': origin, 'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        return self.client.request(method, '/api/public/webchat/%s/%s' % (key, path), headers=headers, json=json if json is not None else ({} if method == 'POST' else None))

    def test_round_trip_through_inbox_without_provider(self):
        w = self.widget()
        key = w['public_key']
        self.assertEqual(self.client.get('/api/v2/webchat-widgets').json()[0]['origins'], [SITE])
        cfg = self.public('GET', key, 'config')
        self.assertEqual((cfg.status_code, cfg.headers['access-control-allow-origin'], cfg.json()['whatsapp_number']), (200, SITE, '966500000000'))
        self.assertEqual(self.public('OPTIONS', key, 'messages').status_code, 204)
        self.assertEqual(self.public('GET', key, 'config', origin='https://evil.example').status_code, 404)
        token = self.public('POST', key, 'sessions').json()['token']
        with transaction() as db:
            self.assertNotIn(token, str(rows(db, 'SELECT * FROM webchat_visitors')))       # stored hashed only
        self.assertEqual(self.public('POST', key, 'messages', json={'text': 'Do you ship to Jeddah?'}).status_code, 401)
        posted = self.public('POST', key, 'messages', token=token, json={'text': 'Do you ship to Jeddah?'})
        self.assertEqual(posted.status_code, 202)
        self.assertTrue(service.process_event())
        ticket = self.client.get('/api/v2/tickets').json()[0]
        self.assertEqual((ticket['channel'], ticket['name'][:15]), ('webchat', 'Website visitor'))
        detail = self.client.get('/api/v2/tickets/' + ticket['id']).json()
        sent = self.client.post('/api/v2/tickets/%s/messages' % ticket['id'], json={'direction': 'out', 'body': 'Yes, in two days.', 'version': detail['version']},
                                headers={'Idempotency-Key': 'webchat-reply-000001'})
        self.assertEqual(sent.status_code, 201, sent.text)
        self.client.post('/api/v2/tickets/%s/messages' % ticket['id'], json={'direction': 'note', 'body': 'internal only', 'version': detail['version'] + 1},
                         headers={'Idempotency-Key': 'webchat-note-0000001'})
        with patch('httpx.post') as network:
            self.assertTrue(service.send_outbox())
            network.assert_not_called()
        with transaction() as db:
            self.assertEqual(one(db, "SELECT status FROM service_messages WHERE body='Yes, in two days.'")['status'], 'accepted')
        thread = self.public('GET', key, 'messages', token=token).json()['messages']
        self.assertEqual([(m['from'], m['text']) for m in thread], [('visitor', 'Do you ship to Jeddah?'), ('team', 'Yes, in two days.')])
        self.assertEqual(thread[0]['id'], posted.json()['id'])                            # the widget can drop its own echo
        again = self.public('GET', key, 'messages?after=%d' % thread[-1]['at'], token=token).json()['messages']
        self.assertTrue({m['id'] for m in again} <= {m['id'] for m in thread})           # inclusive cursor, nothing new
        # Another visitor sees nothing of this conversation.
        other = self.public('POST', key, 'sessions').json()['token']
        self.assertEqual(self.public('GET', key, 'messages', token=other).json()['messages'], [])
        # Deactivating the widget closes the public surface.
        listed = self.client.get('/api/v2/webchat-widgets').json()[0]
        self.client.put('/api/v2/webchat-widgets/' + w['id'], json={'label': 'Website', 'origins': [SITE], 'active': False, 'revision': listed['revision']}).raise_for_status()
        self.assertEqual(self.public('GET', key, 'config').status_code, 404)

    def test_validation_limits_and_tenant_isolation(self):
        self.login()
        for origins, error in ((['http://shop.example.com'], 'widget_origin_must_be_https_site'), (['https://shop.example.com/path'], 'widget_origin_must_be_https_site')):
            self.assertEqual(self.client.post('/api/v2/webchat-widgets', json={'label': 'W', 'origins': origins}).json()['detail'], error)
        self.assertEqual(self.client.post('/api/v2/webchat-widgets', json={'label': 'W', 'origins': [SITE], 'color': 'red'}).json()['detail'], 'invalid_widget_color')
        w = self.widget()
        statuses = [self.public('POST', w['public_key'], 'sessions').status_code for _ in range(11)]
        self.assertEqual(statuses[-1], 429)
        token = self.public('POST', w['public_key'], 'sessions', origin=SITE).json().get('token')
        self.assertIsNone(token)                                  # still limited for this client
        spoofed = self.client.post('/api/public/webchat/%s/sessions' % w['public_key'], json={}, headers={'Origin': SITE, 'X-Forwarded-For': '203.0.113.9'})
        self.assertEqual(spoofed.status_code, 429)               # a forged forwarding header is not a new client
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/webchat-widgets').json(), [])
        self.assertEqual(self.client.put('/api/v2/webchat-widgets/' + w['id'], json={'label': 'X', 'origins': [SITE], 'revision': 1}).status_code, 404)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/webchat-widgets').status_code, 403)


if __name__ == '__main__':
    unittest.main()
