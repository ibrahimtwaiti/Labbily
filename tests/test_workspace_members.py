import threading
import time
import unittest

import test_acceptance as base
from fastapi.testclient import TestClient
from labbily.db import one, rows, transaction
from labbily.main import app

NEW_PASSWORD = 'invited-member-password-1'


class WorkspaceMembers(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def invite(self, address='new-member@example.test', role='sales'):
        r = self.client.post('/api/v2/workspace/invitations', json={'email': address, 'role': role})
        self.assertEqual(r.status_code, 201, r.text)
        body = r.json()
        self.assertTrue(body['accept_path'].startswith('/accept-invite#'))
        return body['id'], body['accept_path'].split('#', 1)[1]

    def guest(self):
        client = TestClient(app)
        client.headers.update({'Origin': 'http://localhost:8000'})
        return client

    def test_invitation_lifecycle_is_single_use_and_tenant_bound(self):
        self.login()
        ident, token = self.invite('New-Member@Example.test')
        listed = self.client.get('/api/v2/workspace/invitations').json()
        self.assertEqual([(i['id'], i['email'], i['status']) for i in listed], [(ident, 'new-member@example.test', 'pending')])
        self.assertNotIn('token', str(listed))
        with transaction() as db:
            stored = one(db, 'SELECT token_hash FROM workspace_invitations WHERE id=?', (ident,))
            self.assertNotEqual(stored['token_hash'], token)
            self.assertNotIn(token, str(rows(db, 'SELECT * FROM audit')))
        self.assertEqual(self.client.post('/api/v2/workspace/invitations', json={'email': 'new-member@example.test', 'role': 'sales'}).status_code, 409)
        self.assertEqual(self.client.post('/api/v2/workspace/invitations', json={'email': 'sales-a@example.test', 'role': 'sales'}).status_code, 409)

        guest = self.guest()
        info = guest.post('/api/auth/invitations/inspect', json={'token': token})
        self.assertEqual(info.status_code, 200, info.text)
        self.assertEqual(info.json()['workspace'], 'Company a')
        r = guest.post('/api/auth/invitations/accept', json={'token': token, 'name': 'New Member', 'password': NEW_PASSWORD})
        self.assertEqual(r.status_code, 200, r.text)
        me = guest.get('/api/me').json()
        self.assertEqual((me['tenant_id'], me['role'], me['email']), ('a', 'sales', 'new-member@example.test'))
        # Replay of a consumed link is rejected uniformly.
        other = self.guest()
        self.assertEqual(other.post('/api/auth/invitations/accept', json={'token': token, 'name': 'Again', 'password': NEW_PASSWORD}).status_code, 404)
        self.assertEqual(other.post('/api/auth/invitations/inspect', json={'token': token}).status_code, 404)
        guest.close(); other.close()
        self.assertEqual(self.client.get('/api/v2/workspace/invitations').json(), [])
        self.assertIn('new-member@example.test', [m['email'] for m in self.client.get('/api/team').json()])
        unread = self.client.get('/api/v2/notifications?unread=true').json()
        self.assertEqual(unread['unread'], 1)
        actions = [a['action'] for a in self.client.get('/api/v2/workspace/activity?action=invitation.*').json()['items']]
        # The acceptance is recorded as the new member's own action in the tenant log.
        self.assertEqual(sorted(actions), ['invitation.accepted', 'invitation.created'])

    def test_invitation_management_is_admin_only_and_isolated(self):
        self.login()
        ident, token = self.invite()
        for role in ('sales-a', 'reader-a'):
            self.login(role)
            self.assertEqual(self.client.get('/api/v2/workspace/invitations').status_code, 403)
            self.assertEqual(self.client.post('/api/v2/workspace/invitations', json={'email': 'x@example.test', 'role': 'admin'}).status_code, 403)
            self.assertEqual(self.client.post(f'/api/v2/workspace/invitations/{ident}/revoke', json={}).status_code, 403)
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/workspace/invitations').json(), [])
        self.assertEqual(self.client.post(f'/api/v2/workspace/invitations/{ident}/revoke', json={}).status_code, 404)
        self.assertEqual(self.client.post(f'/api/v2/workspace/invitations/{ident}/resend', json={}).status_code, 404)
        self.login('provider')
        self.assertEqual(self.client.get('/api/v2/workspace/invitations').status_code, 403)
        # Unknown roles and extra fields are rejected by the contract.
        self.login()
        self.assertEqual(self.client.post('/api/v2/workspace/invitations', json={'email': 'y@example.test', 'role': 'provider'}).status_code, 422)
        self.assertEqual(self.client.post('/api/v2/workspace/invitations', json={'email': 'y@example.test', 'role': 'sales', 'tenant_id': 'b'}).status_code, 422)

    def test_resend_rotates_and_revoke_or_expiry_invalidates(self):
        self.login()
        ident, first = self.invite()
        r = self.client.post(f'/api/v2/workspace/invitations/{ident}/resend', json={})
        self.assertEqual(r.status_code, 200, r.text)
        second = r.json()['accept_path'].split('#', 1)[1]
        guest = self.guest()
        self.assertEqual(guest.post('/api/auth/invitations/inspect', json={'token': first}).status_code, 404)
        self.assertEqual(guest.post('/api/auth/invitations/inspect', json={'token': second}).status_code, 200)
        with transaction() as db:
            db.execute('UPDATE workspace_invitations SET expires_at=? WHERE id=?', (int(time.time()) - 1, ident))
        self.assertEqual(guest.post('/api/auth/invitations/accept', json={'token': second, 'name': 'Late', 'password': NEW_PASSWORD}).status_code, 404)
        self.assertEqual(self.client.get('/api/v2/workspace/invitations').json()[0]['status'], 'expired')
        # An expired pending invite does not block a fresh invitation to the same address.
        new_ident, third = self.invite()
        self.client.post(f'/api/v2/workspace/invitations/{new_ident}/revoke', json={}).raise_for_status()
        self.assertEqual(guest.post('/api/auth/invitations/accept', json={'token': third, 'name': 'Revoked', 'password': NEW_PASSWORD}).status_code, 404)
        self.assertEqual(guest.post('/api/auth/invitations/accept', json={'token': 'short', 'name': 'Bad', 'password': NEW_PASSWORD}).status_code, 404)
        guest.close()
        with transaction() as db:
            self.assertIsNone(one(db, "SELECT id FROM users WHERE email='new-member@example.test'"))

    def test_existing_account_needs_its_password_and_seats_are_enforced(self):
        self.login()
        _, token = self.invite('admin-b@example.test')
        guest = self.guest()
        # The holder of the link learns the address has an account; a wrong password attaches nothing.
        self.assertEqual(guest.post('/api/auth/invitations/inspect', json={'token': token}).json()['account'], 'existing')
        r = guest.post('/api/auth/invitations/accept', json={'token': token, 'name': 'Takeover', 'password': NEW_PASSWORD})
        self.assertEqual(r.status_code, 403)
        with transaction() as db:
            self.assertEqual([m['tenant_id'] for m in rows(db, "SELECT tenant_id FROM users WHERE email='admin-b@example.test'")], ['b'])
        self.assertEqual(guest.get('/api/me').status_code, 401)
        guest.close()
        from unittest.mock import patch
        with patch('labbily.entitlements.subscription', return_value={'seats': 5}):
            self.assertEqual(self.client.post('/api/v2/workspace/invitations', json={'email': 'seat@example.test', 'role': 'sales'}).status_code, 409)

    def test_concurrent_accept_creates_one_member(self):
        self.login()
        _, token = self.invite()
        results = []

        def attempt(index):
            client = self.guest()
            try:
                results.append(client.post('/api/auth/invitations/accept', json={'token': token, 'name': f'Racer {index}', 'password': NEW_PASSWORD}).status_code)
            finally:
                client.close()
        threads = [threading.Thread(target=attempt, args=(i,)) for i in range(4)]
        for t in threads: t.start()
        for t in threads: t.join()
        self.assertEqual(results.count(200), 1, results)
        with transaction() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM users WHERE email='new-member@example.test'").fetchone()[0], 1)

    def test_activity_log_filters_paginates_redacts_and_isolates(self):
        self.login()
        with transaction() as db:
            for i in range(5):
                db.execute('INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at) VALUES(?,?,?,?,?,?,?)', (f'log-{i}', 'a', 'admin-a', 'contact.updated', f'c{i}', f'mail owner{i}@corp.example phone +966 500 000 00{i} token=abc{i}', f'2026-12-0{i + 1}T00:00:00+00:00'))
            db.execute('INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at) VALUES(?,?,?,?,?,?,?)', ('log-b', 'b', 'admin-b', 'contact.updated', 'cb', 'other tenant', '2026-12-09T00:00:00+00:00'))
        first = self.client.get('/api/v2/workspace/activity?action=contact.updated&limit=2').json()
        self.assertEqual([i['id'] for i in first['items']], ['log-4', 'log-3'])
        second = self.client.get('/api/v2/workspace/activity', params={'action': 'contact.updated', 'limit': 2, 'before': first['next_cursor']}).json()
        self.assertEqual([i['id'] for i in second['items']], ['log-2', 'log-1'])
        detail = first['items'][0]['detail']
        self.assertNotIn('@corp.example', detail); self.assertNotIn('500', detail); self.assertNotIn('abc4', detail)
        ranged = self.client.get('/api/v2/workspace/activity?since=2026-12-02&until=2026-12-03T23:59:59Z&action=contact.*').json()['items']
        self.assertEqual([i['id'] for i in ranged], ['log-2', 'log-1'])
        self.assertNotIn('log-b', [i['id'] for i in self.client.get('/api/v2/workspace/activity?limit=200').json()['items']])
        self.assertEqual(self.client.get('/api/v2/workspace/activity?since=yesterday').status_code, 422)
        self.assertEqual(self.client.get('/api/v2/workspace/activity?action=a%27%20OR%201=1').status_code, 422)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/workspace/activity').status_code, 403)
        self.login('provider')
        self.assertNotIn('log-4', [i['id'] for i in self.client.get('/api/v2/workspace/activity?limit=200').json()['items']])

    def test_notifications_read_state_is_per_user(self):
        with transaction() as db:
            for ident, owner in [('n1', 'admin-a'), ('n2', 'admin-a'), ('n3', 'sales-a')]:
                db.execute('INSERT INTO notifications(id,user_id,title,entity_id,read,created_at) VALUES(?,?,?,?,0,?)', (ident, owner, 'Title', 'e', '2026-12-03T00:00:00+00:00'))
        self.login('sales-a')
        self.assertEqual(self.client.post('/api/v2/notifications/n1/read', json={}).status_code, 404)
        self.login()
        self.assertEqual(self.client.get('/api/v2/notifications').json()['unread'], 2)
        self.client.post('/api/v2/notifications/n1/read', json={}).raise_for_status()
        self.assertEqual(self.client.get('/api/v2/notifications?unread=true').json()['unread'], 1)
        self.client.post('/api/v2/notifications/n1/read', json={'read': False}).raise_for_status()
        self.assertEqual(self.client.post('/api/v2/notifications/read-all', json={}).json()['updated'], 2)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/notifications').json()['unread'], 1)


if __name__ == '__main__':
    unittest.main()
