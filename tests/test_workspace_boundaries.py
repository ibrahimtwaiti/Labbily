"""Browser documents, conditional GETs and ongoing session authorization."""
import asyncio
import json
from unittest import TestCase
from unittest.mock import AsyncMock, patch

from starlette.requests import Request

import test_service_v2 as service_tests
from labbily.db import transaction
from labbily.main import user
from labbily.service_api import ticket_stream


class WorkspaceBoundaries(TestCase):
    setUp = service_tests.ServiceV2.setUp
    tearDown = service_tests.ServiceV2.tearDown
    login = service_tests.ServiceV2.login
    account = service_tests.ServiceV2.account
    incoming = service_tests.ServiceV2.incoming

    def test_provider_deep_link_enforces_role_and_preserves_destination(self):
        url = '/provider/tenants?lang=en'
        anonymous = self.client.get(url, follow_redirects=False)
        self.assertEqual(anonymous.status_code, 303)
        self.assertIn('next=%2Fprovider%2Ftenants%3Flang%3Den', anonymous.headers['location'])
        self.login()
        refused = self.client.get(url)
        self.assertEqual(refused.status_code, 403)
        self.assertIn('Provider access required', refused.text)
        self.login('provider')
        allowed = self.client.get(url)
        self.assertEqual(allowed.status_code, 200)
        self.assertIn('noindex,nofollow', allowed.text)
        self.assertEqual(allowed.headers['cache-control'], 'no-store')

    def test_public_validators_reflect_language_and_provider_edits(self):
        en = self.client.get('/api/catalog?lang=en')
        ar = self.client.get('/api/catalog?lang=ar')
        self.assertNotEqual(en.headers['etag'], ar.headers['etag'])
        for url in ('/api/catalog?lang=en', '/api/brand.css'):
            first = self.client.get(url)
            again = self.client.get(url, headers={'If-None-Match': 'W/' + first.headers['etag']})
            self.assertEqual(again.status_code, 304)
            self.assertEqual(again.content, b'')
            self.assertEqual(again.headers['cache-control'], 'public, no-cache')
        self.login()
        self.assertEqual(self.client.get('/api/catalog?lang=en').content, en.content)
        self.login('provider')
        save = self.client.put('/api/admin/content', json={'key': 'about_en', 'value': 'Updated fixture'})
        self.assertEqual(save.status_code, 200, save.text)
        updated = self.client.get('/api/catalog?lang=en', headers={'If-None-Match': en.headers['etag']})
        self.assertEqual(updated.status_code, 200)
        self.assertNotEqual(updated.headers['etag'], en.headers['etag'])
        self.assertEqual(updated.json()['content']['about'], 'Updated fixture')

    def test_private_responses_ignore_public_validators_even_on_error(self):
        self.login()
        for path in ('/api/me', '/api/v2/tickets', '/api/admin/tenants'):
            response = self.client.get(path, headers={'If-None-Match': '*'})
            self.assertIn(response.status_code, (200, 403))
            self.assertEqual(response.headers['cache-control'], 'no-store')
            self.assertNotIn('etag', response.headers)
        rejected = self.client.post('/api/auth/logout', json={}, headers={'Origin':'https://invalid.test'})
        self.assertEqual(rejected.status_code, 403)
        self.assertEqual(rejected.headers['cache-control'], 'no-store')

    def test_open_stream_detects_delivery_changes_and_revoked_session(self):
        _, ticket, *_ = self.incoming()
        path = '/api/v2/tickets/' + ticket['id']
        details = self.client.get(path).json()
        token = self.client.cookies['labbily_session']
        request = Request({'type':'http', 'method':'GET', 'path':path + '/stream',
                           'headers':[(b'cookie', ('labbily_session=' + token).encode())]})
        request.is_disconnected = AsyncMock(return_value=False)
        events = ticket_stream(ticket['id'], request, user(request)).body_iterator

        async def consume():
            initial = await anext(events)
            self.assertEqual(json.loads(initial.split('data: ')[1]), details['stream_state'])
            self.assertEqual(await anext(events), ': heartbeat\n\n')
            with transaction() as db:
                db.execute("UPDATE service_messages SET status='delivered' WHERE id=?", (details['messages'][0]['id'],))
            update = await anext(events)
            self.assertNotEqual(update, initial)
            self.assertEqual(self.client.post('/api/auth/logout', json={}).status_code, 200)
            self.assertEqual(await anext(events), 'event: access_revoked\ndata: {}\n\n')
            with self.assertRaises(StopAsyncIteration):
                await anext(events)
        with patch('labbily.service_api.asyncio.sleep', new_callable=AsyncMock):
            asyncio.run(consume())
        self.login('admin-b')
        self.assertEqual(self.client.get(path + '/stream').status_code, 404)
        self.login('sales-a')
        self.assertEqual(self.client.get(path + '/stream').status_code, 403)

    def test_idle_stream_sample_limit_and_disconnect(self):
        _, ticket, *_ = self.incoming()
        path = '/api/v2/tickets/' + ticket['id'] + '/stream'
        cookie = ('labbily_session=' + self.client.cookies['labbily_session']).encode()
        request = Request({'type':'http', 'method':'GET', 'path':path, 'headers':[(b'cookie', cookie)]})
        request.is_disconnected = AsyncMock(return_value=False)

        async def consume():
            events = ticket_stream(ticket['id'], request, user(request)).body_iterator
            return [item async for item in events]

        samples = asyncio.run(consume())
        self.assertTrue(samples[0].startswith('event: update'))
        self.assertEqual(samples[1:], [': heartbeat\n\n'] * 4)
        request.is_disconnected = AsyncMock(return_value=True)
        self.assertEqual(asyncio.run(consume()), [])
