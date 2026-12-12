"""R11 Google Calendar: organization switch, per-member OAuth, bounded two-way sync, privacy and tenancy.

Google is replaced by a small in-memory fake (httpx.MockTransport); nothing here reaches the network.
"""
import json
import os
import tempfile
import time
import unittest
from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import httpx
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from labbily import google_calendar
from labbily.db import initialize, now, one, rows, transaction
from labbily.identity import create_account
from labbily.main import app
from labbily.security import hash_password

PASSWORD = 'test-only-long-password'
HASH = hash_password(PASSWORD)
CONFIG = {'GOOGLE_CALENDAR_CLIENT_ID': 'test-client', 'GOOGLE_CALENDAR_CLIENT_SECRET': 'test-client-secret',
          'LABBILY_OAUTH_ORIGIN': 'https://staging.example.test'}


def at(days=0, hours=0):
    return (datetime.now(timezone.utc) + timedelta(days=days, hours=hours)).replace(microsecond=0).strftime('%Y-%m-%dT%H:%M:%SZ')


class FakeGoogle:
    """Enough of OAuth and Calendar v3 for the sync rules: ids, etags, sync tokens, If-Match and failures."""

    def __init__(self):
        self.events, self.calls, self.fail = {}, [], []
        self.revision = 0
        self.scope = 'openid email ' + google_calendar.EVENTS_SCOPE
        self.refresh_ok = True
        self.sub = 'google-sub-1'
        self.expire_sync_token = False
        self.revoked = []

    def etag(self):
        self.revision += 1
        return f'"e{self.revision}"'

    def add(self, **event):
        event.setdefault('id', 'g' + str(len(self.events) + 1))
        event['etag'] = self.etag()
        event['updated_rev'] = self.revision
        event.setdefault('status', 'confirmed')
        self.events[event['id']] = event
        return event

    def __call__(self, request):
        url = request.url
        self.calls.append((request.method, url.path, dict(url.params)))
        if self.fail:
            status, reason = self.fail.pop(0)
            return httpx.Response(status, json={'error': {'errors': [{'reason': reason}]}}, headers={'Retry-After': '1'} if status == 429 else {})
        if url.host == 'oauth2.googleapis.com' and url.path == '/token':
            form = parse_qs(request.content.decode())
            if form['grant_type'] == ['authorization_code']:
                assert form['code_verifier'][0] and form['client_secret'] == ['test-client-secret']
                return httpx.Response(200, json={'access_token': 'access-1', 'refresh_token': 'refresh-1', 'expires_in': 3600, 'scope': self.scope})
            if not self.refresh_ok:
                return httpx.Response(400, json={'error': 'invalid_grant'})
            return httpx.Response(200, json={'access_token': 'access-2', 'expires_in': 3600})
        if url.host == 'oauth2.googleapis.com' and url.path == '/revoke':
            self.revoked.append(parse_qs(request.content.decode())['token'][0])
            return httpx.Response(200)
        if url.host == 'openidconnect.googleapis.com':
            return httpx.Response(200, json={'sub': self.sub, 'email': 'person@example.test', 'email_verified': True})
        assert request.headers['Authorization'].startswith('Bearer ')
        path = url.path.split('/events')
        tail = path[1].strip('/') if len(path) > 1 else ''
        if request.method == 'GET':
            params = dict(url.params)
            if 'syncToken' in params:
                if self.expire_sync_token:
                    self.expire_sync_token = False
                    return httpx.Response(410, json={'error': {'errors': [{'reason': 'fullSyncRequired'}]}})
                since = int(params['syncToken'][1:])
                items = [e for e in self.events.values() if e['updated_rev'] > since]
            else:
                items = [e for e in self.events.values() if e['status'] != 'cancelled']
            items = [{k: v for k, v in e.items() if k != 'updated_rev'} for e in items]
            return httpx.Response(200, json={'items': items, 'nextSyncToken': f't{self.revision}'})
        if request.method == 'POST':
            body = json.loads(request.content)
            if body['id'] in self.events:
                return httpx.Response(409, json={'error': {'errors': [{'reason': 'duplicate'}]}})
            event = self.add(**body)
            return httpx.Response(200, json={**{k: v for k, v in event.items() if k != 'updated_rev'}, 'htmlLink': 'https://calendar.google.com/event?eid=' + event['id']})
        if request.method == 'PUT':
            event = self.events.get(tail)
            if not event:
                return httpx.Response(404, json={'error': {'errors': [{'reason': 'notFound'}]}})
            if request.headers.get('If-Match') and request.headers['If-Match'] != event['etag']:
                return httpx.Response(412, json={'error': {'errors': [{'reason': 'conditionNotMet'}]}})
            event.update(json.loads(request.content), etag=self.etag())
            event['updated_rev'] = self.revision
            return httpx.Response(200, json={k: v for k, v in event.items() if k != 'updated_rev'})
        if request.method == 'DELETE':
            if tail not in self.events:
                return httpx.Response(410)
            self.events[tail].update(status='cancelled', etag=self.etag(), updated_rev=self.revision + 0)
            return httpx.Response(204)
        return httpx.Response(400)


class GoogleCalendarTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.environment = dict(os.environ)
        os.environ.update(LABBILY_DB=self.temp.name + '/test.sqlite3', LABBILY_ENV='development', LABBILY_ORIGIN='http://localhost:8000',
                          LABBILY_TOKEN_ENCRYPTION_KEY=Fernet.generate_key().decode(), **CONFIG)
        initialize()
        with transaction() as db:
            for tid in ['a', 'b']:
                db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)', (tid, 'Company ' + tid, now()))
            for ident, tid, role in [('admin-a', 'a', 'admin'), ('sales-a', 'a', 'sales'), ('reader-a', 'a', 'reader'), ('admin-b', 'b', 'admin')]:
                create_account(db, ident, tid, ident + '@example.test', ident, HASH, role, now())
        self.google = FakeGoogle()
        google_calendar.TRANSPORT = httpx.MockTransport(self.google)
        self.client = self.new_client()

    def new_client(self):
        client = TestClient(app)
        client.__enter__()
        client.headers.update({'Origin': 'http://localhost:8000'})
        return client

    def tearDown(self):
        google_calendar.TRANSPORT = None
        self.client.__exit__(None, None, None)
        os.environ.clear()
        os.environ.update(self.environment)
        self.temp.cleanup()

    def login(self, ident, client=None):
        client = client or self.client
        r = client.post('/api/auth/login', json={'email': ident + '@example.test', 'password': PASSWORD})
        self.assertEqual(r.status_code, 200, r.text)
        client.headers['X-CSRF-Token'] = client.get('/api/me').json()['csrf']
        return client

    def enable(self, client=None):
        r = (client or self.client).put('/api/v2/apps/google_calendar', json={'enabled': True})
        self.assertEqual(r.status_code, 200, r.text)

    def connect(self, client=None):
        client = client or self.client
        r = client.post('/api/v2/calendar/oauth/start', json={'return_to': '/app/account'})
        self.assertEqual(r.status_code, 200, r.text)
        query = parse_qs(urlparse(r.json()['authorization_url']).query)
        r = client.post('/api/v2/oauth/google-calendar/complete', json={'state': query['state'][0], 'code': 'auth-code'})
        self.assertEqual(r.status_code, 200, r.text)
        return query

    def drain(self, limit=20):
        done = 0
        while done < limit and google_calendar.process_calendar():
            done += 1
        return done

    def task(self, client=None, **data):
        r = (client or self.client).post('/api/tasks', json={'title': 'Visit customer', 'due_at': at(2), 'duration_minutes': 30, **data})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()['id']

    def due_now(self):
        with transaction() as db:
            db.execute('UPDATE calendar_links SET next_attempt_at=0')
            db.execute('UPDATE calendar_connections SET next_sync_at=0')

    # ---- platform, organization switch and roles -------------------------------------------------------------
    def test_missing_platform_credentials_are_reported_and_nothing_can_be_enabled(self):
        for key in CONFIG:
            os.environ.pop(key)
        self.login('admin-a')
        self.assertEqual(self.client.get('/api/v2/apps').json()[0]['platform'], 'credentials_missing')
        self.assertEqual(self.client.put('/api/v2/apps/google_calendar', json={'enabled': True}).status_code, 409)
        self.assertEqual(self.client.post('/api/v2/calendar/oauth/start', json={}).status_code, 503)
        self.assertFalse(google_calendar.process_calendar())

    def test_callback_origin_must_be_https_except_loopback_outside_production(self):
        cases = [('https://staging.example.test', 'development', 'available'), ('http://staging.example.test', 'development', 'callback_origin_missing'),
                 ('http://127.0.0.1:8123', 'development', 'available'), ('http://localhost:8000', 'production', 'callback_origin_missing'),
                 ('http://127.0.0.1.evil.test', 'development', 'callback_origin_missing')]
        for origin, env, expected in cases:
            with patch.dict(os.environ, {'LABBILY_OAUTH_ORIGIN': origin, 'LABBILY_ENV': env}):
                self.assertEqual(google_calendar.platform_state(), expected, origin + ' ' + env)

    def test_only_an_admin_turns_the_app_on_and_only_for_their_organization(self):
        self.login('sales-a')
        self.assertEqual(self.client.put('/api/v2/apps/google_calendar', json={'enabled': True}).status_code, 403)
        self.assertFalse(self.client.get('/api/v2/apps').json()[0]['can_manage'])
        self.assertEqual(self.client.post('/api/v2/calendar/oauth/start', json={}).status_code, 409)
        admin = self.login('admin-a', self.new_client())
        self.enable(admin)
        other = self.login('admin-b', self.new_client())
        self.assertFalse(other.get('/api/v2/apps').json()[0]['enabled'])
        self.assertTrue(self.client.get('/api/v2/apps').json()[0]['enabled'])

    # ---- OAuth ---------------------------------------------------------------------------------------------
    def test_oauth_state_is_single_use_session_bound_pkce_and_tokens_stay_encrypted(self):
        self.login('admin-a')
        self.enable()
        r = self.client.post('/api/v2/calendar/oauth/start', json={'return_to': 'https://evil.example/steal'})
        query = parse_qs(urlparse(r.json()['authorization_url']).query)
        self.assertEqual(query['code_challenge_method'], ['S256'])
        self.assertEqual(query['access_type'], ['offline'])
        self.assertEqual(set(query['scope'][0].split()), {'openid', 'email', google_calendar.EVENTS_SCOPE})
        self.assertEqual(query['redirect_uri'], ['https://staging.example.test/api/v2/oauth/google-calendar/callback'])
        # Another session (even the same person) cannot finish this authorization.
        other = self.login('admin-a', self.new_client())
        self.assertEqual(other.post('/api/v2/oauth/google-calendar/complete', json={'state': query['state'][0], 'code': 'x'}).status_code, 403)
        r = self.client.post('/api/v2/oauth/google-calendar/complete', json={'state': query['state'][0], 'code': 'auth-code'})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()['redirect'], '/app/account?calendar=connected')
        # Replay is refused.
        self.assertEqual(self.client.post('/api/v2/oauth/google-calendar/complete', json={'state': query['state'][0], 'code': 'auth-code'}).status_code, 403)
        status = self.client.get('/api/v2/calendar/connection').json()
        self.assertTrue(status['connected'])
        self.assertEqual(status['account'], 'p•••n@example.test')
        with transaction() as db:
            stored = one(db, 'SELECT ciphertext FROM calendar_connections')['ciphertext']
            audit = json.dumps(rows(db, 'SELECT * FROM audit'))
        for secret in ('refresh-1', 'access-1', 'test-client-secret', 'person@example.test'):
            self.assertNotIn(secret, stored)
            self.assertNotIn(secret, audit)
            self.assertNotIn(secret, json.dumps(status))

    def test_expired_denied_and_partial_consent(self):
        self.login('admin-a')
        self.enable()
        start = lambda: parse_qs(urlparse(self.client.post('/api/v2/calendar/oauth/start', json={}).json()['authorization_url']).query)['state'][0]
        state = start()
        with transaction() as db:
            db.execute('UPDATE calendar_oauth_states SET expires_at=?', (int(time.time()) - 1,))
        self.assertEqual(self.client.post('/api/v2/oauth/google-calendar/complete', json={'state': state, 'code': 'c'}).status_code, 403)
        r = self.client.post('/api/v2/oauth/google-calendar/complete', json={'state': start(), 'error': 'access_denied'})
        self.assertIn('calendar=denied', r.json()['redirect'])
        self.google.scope = 'openid email'
        r = self.client.post('/api/v2/oauth/google-calendar/complete', json={'state': start(), 'code': 'c'})
        self.assertEqual(r.json()['detail'], 'calendar_permission_not_granted')
        self.assertFalse(self.client.get('/api/v2/calendar/connection').json()['connected'])

    def test_managers_see_safe_status_only_and_nobody_crosses_organizations(self):
        sales = self.login('sales-a')
        admin = self.login('admin-a', self.new_client())
        self.enable(admin)
        self.connect(sales)
        view = admin.get('/api/v2/calendar/connection?user_id=sales-a').json()
        self.assertTrue(view['connected'])
        self.assertNotIn('account', view)
        self.assertNotIn('import_enabled', view)
        self.assertEqual(sales.get('/api/v2/calendar/connection?user_id=admin-a').status_code, 404)
        other = self.login('admin-b', self.new_client())
        self.assertEqual(other.get('/api/v2/calendar/connection?user_id=sales-a').status_code, 404)

    # ---- export --------------------------------------------------------------------------------------------
    def test_export_is_opt_in_by_the_assignee_minimal_idempotent_and_follows_changes(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        ident = self.task(body='<p>Patient notes: private</p>')
        detail = self.client.get(f'/api/tasks/{ident}').json()['calendar']
        self.assertFalse(detail['sync'])
        self.assertTrue(detail['can_toggle'])
        self.assertEqual(self.drain(), 0)  # nothing leaves Labbily before the switch
        # Another member's task: the admin cannot write the assignee's calendar.
        other = self.task(owner_id='sales-a')
        self.assertEqual(self.client.put(f'/api/v2/tasks/{other}/calendar', json={'sync': True}).status_code, 403)
        r = self.client.put(f'/api/v2/tasks/{ident}/calendar', json={'sync': True})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertGreaterEqual(self.drain(), 1)
        event = next(iter(self.google.events.values()))
        self.assertTrue(event['id'].startswith('lb'))
        self.assertEqual(event['summary'], 'Visit customer')
        self.assertNotIn('description', event)
        self.assertNotIn('attendees', event)
        self.assertEqual(self.client.get(f'/api/tasks/{ident}').json()['calendar']['state'], 'synced')
        # A local change updates the same event with the stored etag.
        self.client.patch(f'/api/tasks/{ident}', json={'title': 'Visit customer (moved)', 'due_at': at(3)})
        self.drain()
        self.assertEqual(len(self.google.events), 1)
        self.assertEqual(event['summary'], 'Visit customer (moved)')
        self.assertTrue(any(c[0] == 'PUT' for c in self.google.calls))
        # Completing a task does not delete its event.
        self.client.patch(f'/api/tasks/{ident}', json={'status': 'done'})
        self.drain()
        self.assertEqual(event['status'], 'confirmed')
        # Deleting the task removes the event it created.
        self.assertEqual(self.client.request('DELETE', f'/api/tasks/{ident}', json={}).status_code, 200)
        self.drain()
        self.assertEqual(event['status'], 'cancelled')
        with transaction() as db:
            self.assertIsNone(one(db, 'SELECT id FROM calendar_links'))

    def test_a_replayed_create_updates_instead_of_duplicating_and_needs_a_duration(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        bare = self.task(duration_minutes=0)
        self.assertEqual(self.client.put(f'/api/v2/tasks/{bare}/calendar', json={'sync': True}).json()['detail'], 'calendar_export_needs_duration')
        ident = self.task()
        self.client.put(f'/api/v2/tasks/{ident}/calendar', json={'sync': True})
        with transaction() as db:
            link = one(db, 'SELECT * FROM calendar_links')
        # The event exists already (a lost response): POST answers 409, the worker updates it instead.
        self.google.add(id=link['event_id'], summary='old', start={}, end={})
        self.drain()
        self.assertEqual(len(self.google.events), 1)
        self.assertEqual(self.google.events[link['event_id']]['summary'], 'Visit customer')

    def test_google_offline_keeps_the_task_and_retries_with_backoff_then_errors(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        ident = self.task()
        self.client.put(f'/api/v2/tasks/{ident}/calendar', json={'sync': True})
        self.google.fail = [(429, 'rateLimitExceeded')]
        self.drain()
        with transaction() as db:
            link = one(db, 'SELECT * FROM calendar_links')
        self.assertEqual((link['state'], link['attempts'], link['last_error']), ('pending', 1, 'rate_limited'))
        self.assertGreater(link['next_attempt_at'], time.time())
        self.assertEqual(self.drain(), 0)  # not retried before its time
        self.assertEqual(self.client.patch(f'/api/tasks/{ident}', json={'title': 'Still saved'}).status_code, 200)
        self.google.fail = [(403, 'forbidden')]
        self.due_now()
        self.drain()
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT state FROM calendar_links')['state'], 'error')
            self.assertEqual(one(db, 'SELECT title FROM tasks WHERE id=?', (ident,))['title'], 'Still saved')

    def test_refresh_once_then_reauthorize_on_invalid_grant(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        ident = self.task()
        self.client.put(f'/api/v2/tasks/{ident}/calendar', json={'sync': True})
        # The stored access token was rejected: refresh once and retry.
        self.google.fail = [(401, 'authError')]
        self.drain()
        self.assertEqual(len(self.google.events), 1)
        self.assertIn(('POST', '/token', {}), self.google.calls)
        self.client.patch(f'/api/tasks/{ident}', json={'title': 'Again'})
        self.google.refresh_ok = False
        self.google.fail = [(401, 'authError')]
        self.drain()
        status = self.client.get('/api/v2/calendar/connection').json()
        self.assertEqual(status['status'], 'reauth')
        self.assertEqual(self.drain(), 0)  # no job runs on a connection that needs reauthorization

    # ---- import --------------------------------------------------------------------------------------------
    def test_import_is_opt_in_private_bounded_and_incremental(self):
        sales = self.login('sales-a')
        admin = self.login('admin-a', self.new_client())
        self.enable(admin)
        self.connect(sales)
        self.google.add(summary='Dentist', start={'dateTime': at(1)}, end={'dateTime': at(1, 1)})
        self.google.add(summary='Weekly', recurrence=['RRULE:FREQ=WEEKLY'], start={'dateTime': at(2)}, end={'dateTime': at(2, 1)})
        self.google.add(summary='Holiday', start={'date': '2027-03-15'}, end={'date': '2027-03-17'})
        self.assertEqual(self.drain(), 0)  # import is off by default
        self.assertEqual(sales.put('/api/v2/calendar/connection', json={'import_enabled': True}).status_code, 200)
        self.drain()
        listed = self.google.calls[-1][2]
        self.assertIn('timeMin', listed)
        self.assertIn('timeMax', listed)
        mine = sales.get('/api/tasks?scope=mine').json()
        titles = sorted(t['title'] for t in mine)
        self.assertEqual(titles, ['Dentist', 'Holiday'])
        holiday = next(t for t in mine if t['title'] == 'Holiday')
        self.assertEqual(holiday['duration_minutes'], 2880)
        status = sales.get('/api/v2/calendar/connection').json()
        self.assertEqual(status['read_only_series'], 1)
        # Private: the admin's team view, task detail and calendar switch do not reveal it.
        dentist = next(t for t in mine if t['title'] == 'Dentist')
        self.assertNotIn('Dentist', [t['title'] for t in admin.get('/api/tasks?scope=team').json()])
        self.assertEqual(admin.get(f"/api/tasks/{dentist['id']}").status_code, 404)
        self.assertEqual(admin.put(f"/api/v2/tasks/{dentist['id']}/calendar", json={'sync': False}).status_code, 404)
        self.assertEqual(admin.patch(f"/api/tasks/{dentist['id']}", json={'title': 'x'}).status_code, 404)
        # A change in Google updates the same task; a repeated delivery creates nothing new.
        event = next(e for e in self.google.events.values() if e['summary'] == 'Dentist')
        event.update(summary='Dentist (moved)', start={'dateTime': at(4)}, end={'dateTime': at(4, 2)}, etag=self.google.etag(), updated_rev=self.google.revision)
        self.due_now()
        self.drain()
        self.assertIn('syncToken', self.google.calls[-1][2])
        mine = sales.get('/api/tasks?scope=mine').json()
        self.assertEqual(len(mine), 2)
        moved = next(t for t in mine if t['id'] == dentist['id'])
        self.assertEqual((moved['title'], moved['duration_minutes']), ('Dentist (moved)', 120))
        # Cancelling in Google cancels the imported task; nothing is deleted.
        event.update(status='cancelled', etag=self.google.etag(), updated_rev=self.google.revision)
        self.due_now()
        self.drain()
        self.assertEqual(sales.get(f"/api/tasks/{dentist['id']}").json()['status'], 'cancelled')

    def test_expired_sync_token_restarts_a_full_sync_without_duplicates(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        self.client.put('/api/v2/calendar/connection', json={'import_enabled': True})
        self.google.add(summary='Review', start={'dateTime': at(1)}, end={'dateTime': at(1, 1)})
        self.drain()
        self.google.expire_sync_token = True
        self.due_now()
        self.drain()
        self.assertEqual([t['title'] for t in self.client.get('/api/tasks?scope=mine').json()], ['Review'])

    def test_google_change_to_an_exported_event_updates_its_task_without_echo(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        ident = self.task()
        self.client.put(f'/api/v2/tasks/{ident}/calendar', json={'sync': True})
        self.drain()
        puts = sum(1 for c in self.google.calls if c[0] == 'PUT')
        self.due_now()
        self.drain()  # our own write comes back with the same etag: nothing changes, nothing is written
        self.assertEqual(sum(1 for c in self.google.calls if c[0] == 'PUT'), puts)
        event = next(iter(self.google.events.values()))
        # Use one instant for the exact event interval and the expected synced task.
        start = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(days=5)
        due_at = start.strftime('%Y-%m-%dT%H:%M:%SZ')
        end_at = (start + timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
        event.update(start={'dateTime': due_at}, end={'dateTime': end_at}, etag=self.google.etag(), updated_rev=self.google.revision)
        self.due_now()
        self.drain()
        task = self.client.get(f'/api/tasks/{ident}').json()
        self.assertEqual((task['due_at'], task['duration_minutes']), (due_at, 60))
        self.assertEqual(len(self.client.get('/api/tasks?scope=mine').json()), 1)

    # ---- switch off, disconnect, removal ------------------------------------------------------------------
    def test_disabling_the_app_stops_jobs_and_keeps_data(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        ident = self.task()
        self.client.put(f'/api/v2/tasks/{ident}/calendar', json={'sync': True})
        self.client.put('/api/v2/apps/google_calendar', json={'enabled': False})
        self.assertEqual(self.drain(), 0)
        self.assertEqual(self.client.get(f'/api/tasks/{ident}').status_code, 200)
        self.assertEqual(self.client.post('/api/v2/calendar/oauth/start', json={}).status_code, 409)

    def test_disconnect_revokes_once_keeps_tasks_and_events(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        ident = self.task()
        self.client.put(f'/api/v2/tasks/{ident}/calendar', json={'sync': True})
        self.drain()
        self.assertEqual(self.client.request('DELETE', '/api/v2/calendar/connection', json={}).status_code, 200)
        self.assertEqual(self.google.revoked, ['refresh-1'])
        self.assertFalse(self.client.get('/api/v2/calendar/connection').json()['connected'])
        self.assertEqual(self.client.get(f'/api/tasks/{ident}').status_code, 200)
        self.assertEqual(next(iter(self.google.events.values()))['status'], 'confirmed')
        self.assertEqual(self.drain(), 0)

    def test_a_different_google_account_cannot_silently_replace_a_connection(self):
        self.login('admin-a')
        self.enable()
        self.connect()
        self.google.sub = 'google-sub-2'
        r = self.client.post('/api/v2/calendar/oauth/start', json={})
        state = parse_qs(urlparse(r.json()['authorization_url']).query)['state'][0]
        r = self.client.post('/api/v2/oauth/google-calendar/complete', json={'state': state, 'code': 'c'})
        self.assertEqual(r.json()['detail'], 'different_google_account_disconnect_first')

    def test_deactivating_a_member_drops_their_connection_and_keeps_private_tasks_private(self):
        sales = self.login('sales-a')
        admin = self.login('admin-a', self.new_client())
        self.enable(admin)
        self.connect(sales)
        sales.put('/api/v2/calendar/connection', json={'import_enabled': True})
        self.google.add(summary='Private errand', start={'dateTime': at(1)}, end={'dateTime': at(1, 1)})
        self.drain()
        shared = self.task(sales)
        r = admin.patch('/api/team/sales-a', json={'role': 'sales', 'active': False, 'transfer_to': 'admin-a'})
        self.assertEqual(r.status_code, 200, r.text)
        with transaction() as db:
            self.assertIsNone(one(db, 'SELECT id FROM calendar_connections'))
            owners = {t['title']: t['owner_id'] for t in rows(db, 'SELECT title,owner_id FROM tasks')}
        self.assertEqual(owners['Private errand'], 'sales-a')
        self.assertEqual(owners['Visit customer'], 'admin-a')
        self.assertNotIn('Private errand', [t['title'] for t in admin.get('/api/tasks?scope=team').json()])
        self.assertTrue(shared)


if __name__ == '__main__':
    unittest.main()
