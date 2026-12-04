"""WS-12 support tickets: role scope, provider desk, status rules, safe attachments (synthetic data)."""
import base64
import io
import unittest

import test_acceptance as base
from PIL import Image
from labbily.db import one, rows, transaction


def png(width=40, height=30):
    out = io.BytesIO()
    image = Image.new('RGB', (width, height), (20, 120, 200))
    image.info['comment'] = b'secret-metadata'
    image.save(out, format='PNG', pnginfo=None)
    return base64.b64encode(out.getvalue()).decode()


class Support(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def open_ticket(self, who='sales-a', kind='problem'):
        self.login(who)
        r = self.client.post('/api/v2/support/tickets', json={'kind': kind, 'subject': 'Inbox will not load', 'body': 'The inbox shows an error after login.'})
        self.assertEqual(r.status_code, 201, r.text)
        self.assertRegex(r.json()['reference'], r'^LB-[0-9A-F]{8}$')
        return r.json()

    def test_members_see_own_tickets_admins_see_organization_and_tenants_are_isolated(self):
        mine = self.open_ticket('sales-a')
        other = self.open_ticket('reader-a', 'feature')
        self.login('sales-a')
        self.assertEqual([t['id'] for t in self.client.get('/api/v2/support/tickets').json()], [mine['id']])
        self.assertEqual(self.client.get('/api/v2/support/tickets/' + other['id']).status_code, 404)
        self.login()
        self.assertEqual({t['id'] for t in self.client.get('/api/v2/support/tickets').json()}, {mine['id'], other['id']})
        self.assertNotIn('workspace', self.client.get('/api/v2/support/tickets').json()[0])
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/support/tickets').json(), [])
        url = '/api/v2/support/tickets/' + mine['id']
        for response in (self.client.get(url), self.client.post(url + '/messages', json={'body': 'x'}),
                         self.client.put(url + '/status', json={'status': 'closed', 'revision': 0}),
                         self.client.post(url + '/attachments', json={'message_id': mine['message_id'], 'base64': png()})):
            self.assertEqual(response.status_code, 404, response.text)
        self.assertEqual(self.client.get('/api/v2/support/tickets?status=bogus').status_code, 422)
        self.assertEqual(self.client.post('/api/v2/support/tickets', json={'kind': 'complaint', 'subject': 'Bad kind', 'body': 'Not a supported kind'}).status_code, 422)
        self.assertEqual(self.client.post('/api/v2/support/tickets', json={'kind': 'problem', 'subject': 'Extra', 'body': 'Trying to set tenant', 'tenant_id': 'a'}).status_code, 422)

    def test_provider_desk_replies_and_controls_status_and_customer_is_notified(self):
        ticket = self.open_ticket('sales-a')
        self.login('provider')
        listed = self.client.get('/api/v2/support/tickets').json()
        self.assertEqual((listed[0]['id'], listed[0]['workspace']), (ticket['id'], 'Company a'))
        self.assertEqual(self.client.get('/api/v2/notifications?unread=true').json()['unread'], 1)
        self.assertEqual(self.client.post('/api/v2/support/tickets', json={'kind': 'problem', 'subject': 'Provider', 'body': 'Providers do not file tickets'}).status_code, 403)
        r = self.client.post('/api/v2/support/tickets/' + ticket['id'] + '/messages', json={'body': 'Please send a screenshot.'})
        self.assertEqual(r.status_code, 201, r.text)
        revision = r.json()['revision']
        self.assertEqual(self.client.put('/api/v2/support/tickets/' + ticket['id'] + '/status', json={'status': 'waiting_customer', 'revision': revision - 1}).status_code, 409)
        self.assertEqual(self.client.put('/api/v2/support/tickets/' + ticket['id'] + '/status', json={'status': 'waiting_customer', 'revision': revision}).status_code, 200)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/notifications?unread=true').json()['unread'], 2)
        detail = self.client.get('/api/v2/support/tickets/' + ticket['id']).json()
        self.assertEqual(detail['ticket']['status'], 'waiting_customer')
        # The customer sees the Labbily team, not an operator account.
        self.assertEqual([(m['side'], m['author']) for m in detail['messages']][1], ('provider', 'Labbily'))
        self.assertIsNone(detail['messages'][1]['author_id'])
        # Customers cannot set desk statuses; replying re-opens the ticket.
        self.assertEqual(self.client.put('/api/v2/support/tickets/' + ticket['id'] + '/status', json={'status': 'resolved', 'revision': detail['ticket']['revision']}).status_code, 403)
        reply = self.client.post('/api/v2/support/tickets/' + ticket['id'] + '/messages', json={'body': 'Screenshot attached.'}).json()
        self.assertEqual(reply['status'], 'open')
        closed = self.client.put('/api/v2/support/tickets/' + ticket['id'] + '/status', json={'status': 'closed', 'revision': reply['revision']})
        self.assertEqual(closed.status_code, 200)
        self.assertEqual(self.client.post('/api/v2/support/tickets/' + ticket['id'] + '/messages', json={'body': 'Again'}).status_code, 409)
        with transaction() as db:
            actions = [r['action'] for r in rows(db, "SELECT action FROM audit WHERE entity_id=? ORDER BY created_at", (ticket['id'],))]
        self.assertEqual(actions.count('support.ticket.status'), 2)
        self.assertIn('support.ticket.created', actions)

    def test_attachments_are_reencoded_scoped_and_limited(self):
        ticket = self.open_ticket('sales-a')
        url = '/api/v2/support/tickets/' + ticket['id'] + '/attachments'
        self.assertEqual(self.client.post(url, json={'message_id': ticket['message_id'], 'base64': base64.b64encode(b'%PDF-1.4 not an image').decode()}).status_code, 422)
        stored = self.client.post(url, json={'message_id': ticket['message_id'], 'base64': png()})
        self.assertEqual(stored.status_code, 201, stored.text)
        image = self.client.get('/api/v2/support/attachments/' + stored.json()['id'])
        self.assertEqual(image.headers['content-type'], 'image/jpeg')
        self.assertIn('no-store', image.headers['cache-control'])
        self.assertTrue(image.content.startswith(b'\xff\xd8'))
        self.assertNotIn(b'secret-metadata', image.content)
        for _ in range(2):
            self.client.post(url, json={'message_id': ticket['message_id'], 'base64': png()}).raise_for_status()
        self.assertEqual(self.client.post(url, json={'message_id': ticket['message_id'], 'base64': png()}).status_code, 409)
        # Another member of the same organization cannot read or attach to it; the admin can read.
        self.login('reader-a')
        self.assertEqual(self.client.get('/api/v2/support/attachments/' + stored.json()['id']).status_code, 404)
        self.login()
        self.assertEqual(self.client.get('/api/v2/support/attachments/' + stored.json()['id']).status_code, 200)
        self.assertEqual(self.client.post(url, json={'message_id': ticket['message_id'], 'base64': png()}).status_code, 404)
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/support/attachments/' + stored.json()['id']).status_code, 404)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT count(*) n FROM support_attachments WHERE ticket_id=?', (ticket['id'],))['n'], 3)


if __name__ == '__main__':
    unittest.main()
