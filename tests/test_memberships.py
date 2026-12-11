"""ADR-001 multi-organization membership: security and functional checks (synthetic data only)."""
import os
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import test_acceptance as base
from fastapi.testclient import TestClient
from labbily import db as database
from labbily.db import initialize, one, rows, transaction
from labbily.main import app

PASSWORD = base.PASSWORD


class Memberships(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def guest(self):
        client = TestClient(app)
        client.headers.update({'Origin': 'http://localhost:8000'})
        return client

    def join(self, address, tenant_admin, role, password=PASSWORD):
        """Invite an address from tenant_admin's organization and accept it as the address owner."""
        self.login(tenant_admin)
        r = self.client.post('/api/v2/workspace/invitations', json={'email': address, 'role': role})
        self.assertEqual(r.status_code, 201, r.text)
        guest = self.guest()
        accepted = guest.post('/api/auth/invitations/accept', json={'token': r.json()['accept_path'].split('#', 1)[1], 'password': password})
        guest.close()
        return accepted

    def session_times(self):
        from labbily.security import digest
        with transaction() as db:
            return one(db, 'SELECT a.issued_at,s.expires_at FROM sessions s JOIN session_activity a ON a.token_hash=s.token_hash WHERE s.token_hash=?',
                       (digest(self.client.cookies.get('labbily_session')),))

    def use(self, client):
        client.headers['X-CSRF-Token'] = client.get('/api/me').json()['csrf']

    def test_existing_account_joins_second_organization_with_independent_role(self):
        # Inviting a registered address answers exactly like a new one: no account disclosure to the inviter.
        self.login('admin-b')
        new = self.client.post('/api/v2/workspace/invitations', json={'email': 'unknown@example.test', 'role': 'sales'})
        known = self.client.post('/api/v2/workspace/invitations', json={'email': 'admin-a@example.test', 'role': 'sales'})
        self.assertEqual((new.status_code, sorted(new.json())), (known.status_code, sorted(known.json())))
        guest = self.guest()
        r = guest.post('/api/auth/invitations/accept', json={'token': known.json()['accept_path'].split('#', 1)[1], 'password': PASSWORD})
        self.assertEqual(r.status_code, 200, r.text)
        me = guest.get('/api/me').json()
        self.assertEqual((me['tenant_id'], me['role']), ('b', 'sales'))
        self.use(guest)
        # Role is per membership: sales in b cannot manage b, even though the person is admin in a.
        self.assertEqual(guest.get('/api/v2/workspace/invitations').status_code, 403)
        listed = guest.get('/api/v2/workspace/memberships').json()
        self.assertEqual(sorted((m['tenant_id'], m['role'], m['current']) for m in listed), [('a', 'admin', False), ('b', 'sales', True)])
        with transaction() as db:
            people = rows(db, "SELECT id,identity_id,tenant_id FROM users WHERE email='admin-a@example.test' ORDER BY tenant_id")
            self.assertEqual(len({p['identity_id'] for p in people}), 1)
            self.assertNotEqual(people[0]['id'], people[1]['id'])
            self.assertEqual(one(db, 'SELECT count(*) n FROM identities WHERE email=?', ('admin-a@example.test',))['n'], 1)
        guest.close()

    def test_switch_isolates_session_data_and_cache_scope(self):
        self.assertEqual(self.join('admin-a@example.test', 'admin-b', 'supervisor').status_code, 200)
        self.login()
        # Accepting made b the last organization used, so login opened b.
        self.assertEqual(self.client.get('/api/me').json()['tenant_id'], 'b')
        self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'a'}).raise_for_status()
        self.use(self.client)
        contact = self.client.post('/api/contacts', json={'name': 'Tenant A only', 'phone': '+966500000001', 'email': '', 'source': 'manual', 'consent': 'yes'})
        self.assertIn(contact.status_code, (200, 201), contact.text)
        old_csrf = self.client.headers['X-CSRF-Token']
        old_cookie = self.client.cookies.get('labbily_session')
        r = self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'b'})
        self.assertEqual(r.status_code, 200, r.text)
        me = self.client.get('/api/me').json()
        self.assertEqual((me['tenant_id'], me['role']), ('b', 'supervisor'))
        self.assertNotEqual(me['csrf'], old_csrf)
        self.assertNotIn('Tenant A only', self.client.get('/api/contacts').text)
        self.assertEqual({m['email'] for m in self.client.get('/api/team').json()} & {'sales-a@example.test'}, set())
        # The previous session token is gone; a stolen copy of it opens nothing.
        stale = self.guest(); stale.cookies.set('labbily_session', old_cookie)
        self.assertEqual(stale.get('/api/me').status_code, 401); stale.close()
        # The old CSRF token cannot drive the new session.
        self.client.headers['X-CSRF-Token'] = old_csrf
        self.assertEqual(self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'a'}).status_code, 403)
        self.use(self.client)
        # Switching keeps the original sign-in time, so it never extends a session.
        times = self.session_times()
        self.assertIsNotNone(times)
        back = self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'a'})
        self.assertEqual(back.status_code, 200)
        self.assertEqual(times, self.session_times())
        self.use(self.client)
        self.assertIn('Tenant A only', self.client.get('/api/contacts').text)
        # Login reopens the last organization used.
        self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'b'}).raise_for_status()
        self.client.cookies.clear()
        self.login()
        self.assertEqual(self.client.get('/api/me').json()['tenant_id'], 'b')

    def test_switch_refuses_foreign_inactive_and_suspended_organizations(self):
        with transaction() as db:
            db.execute("INSERT INTO tenants(id,name,created_at) VALUES('c','Company c',?)", (database.now(),))
        self.assertEqual(self.join('sales-a@example.test', 'admin-b', 'sales').status_code, 200)
        self.login('sales-a')
        for target in ('c', 'missing', ''):
            self.assertIn(self.client.post('/api/auth/switch-workspace', json={'tenant_id': target}).status_code, (404, 422))
        self.assertEqual(self.client.get('/api/me').json()['tenant_id'], 'b')
        self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'a'}).raise_for_status()
        self.use(self.client)
        # Admin of b deactivates the membership: only b is closed; the person keeps a.
        member_b = one_value("SELECT id FROM users WHERE email='sales-a@example.test' AND tenant_id='b'")
        admin = self.guest()
        admin.post('/api/auth/login', json={'email': 'admin-b@example.test', 'password': PASSWORD}).raise_for_status()
        self.use(admin)
        self.assertEqual(admin.patch('/api/team/' + member_b, json={'role': 'sales', 'active': False}).status_code, 200)
        admin.close()
        self.assertEqual(self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'b'}).status_code, 404)
        self.assertEqual(self.client.get('/api/me').json()['tenant_id'], 'a')
        self.assertEqual([m['tenant_id'] for m in self.client.get('/api/v2/workspace/memberships').json()], ['a'])
        with transaction() as db:
            db.execute("UPDATE users SET active=1 WHERE id=?", (member_b,))
            db.execute("UPDATE tenants SET status='suspended' WHERE id='b'")
        self.assertEqual(self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'b'}).status_code, 404)
        # A team admin in a cannot see or touch the membership row in b.
        self.login()
        self.assertEqual(self.client.patch('/api/team/' + member_b, json={'role': 'admin', 'active': True}).status_code, 404)
        self.login('provider')
        self.assertEqual(self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'a'}).status_code, 404)

    def test_password_is_per_identity_and_revokes_every_membership_session(self):
        self.assertEqual(self.join('sales-a@example.test', 'admin-b', 'reader').status_code, 200)
        other = self.guest()
        other.post('/api/auth/login', json={'email': 'sales-a@example.test', 'password': PASSWORD}).raise_for_status()
        self.assertEqual(other.get('/api/me').json()['tenant_id'], 'b')
        self.login('sales-a')
        self.client.post('/api/auth/switch-workspace', json={'tenant_id': 'a'}).raise_for_status()
        self.use(self.client)
        self.assertEqual(self.client.post('/api/auth/password', json={'current_password': PASSWORD, 'new_password': 'brand-new-long-password'}).status_code, 200)
        self.assertEqual(other.get('/api/me').status_code, 401)
        other.close()
        self.assertEqual(self.client.post('/api/auth/login', json={'email': 'sales-a@example.test', 'password': PASSWORD}).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/login', json={'email': 'sales-a@example.test', 'password': 'brand-new-long-password'}).status_code, 200)
        with transaction() as db:
            self.assertEqual({r['password_hash'] for r in rows(db, "SELECT password_hash FROM users WHERE email='sales-a@example.test'")}, {''})

    def test_provider_identity_cannot_join_and_direct_creation_does_not_link(self):
        self.login()
        r = self.client.post('/api/v2/workspace/invitations', json={'email': 'provider@example.test', 'role': 'admin'})
        self.assertEqual(r.status_code, 201)
        guest = self.guest()
        accepted = guest.post('/api/auth/invitations/accept', json={'token': r.json()['accept_path'].split('#', 1)[1], 'password': PASSWORD})
        self.assertEqual(accepted.status_code, 409)
        guest.close()
        created = self.client.post('/api/team', json={'name': 'Existing', 'email': 'admin-b@example.test', 'password': PASSWORD, 'role': 'sales'})
        self.assertEqual((created.status_code, created.json()['detail']), (410, 'member_creation_uses_invitations'))
        with transaction() as db:
            self.assertIsNone(one(db, "SELECT id FROM users WHERE tenant_id='a' AND email IN ('provider@example.test','admin-b@example.test')"))

    def test_member_deletion_keeps_other_memberships_and_tenant_purge_prunes_identities(self):
        from labbily.identity import prune_identities, retire_membership
        self.assertEqual(self.join('sales-a@example.test', 'admin-b', 'sales').status_code, 200)
        with transaction() as db:
            member_a = one(db, "SELECT id,identity_id FROM users WHERE email='sales-a@example.test' AND tenant_id='a'")
            retire_membership(db, member_a['id'])
            self.assertIsNotNone(one(db, 'SELECT id FROM identities WHERE id=?', (member_a['identity_id'],)))
            retired = one(db, 'SELECT email,identity_id,active FROM users WHERE id=?', (member_a['id'],))
            self.assertTrue(retired['email'].startswith('deleted-'))
            self.assertNotEqual(retired['identity_id'], member_a['identity_id'])
            only = one(db, "SELECT id,identity_id FROM users WHERE email='reader-a@example.test'")
            retire_membership(db, only['id'])
            self.assertIsNone(one(db, 'SELECT id FROM identities WHERE id=?', (only['identity_id'],)))
            prune_identities(db, [member_a['identity_id']])
            self.assertIsNotNone(one(db, 'SELECT id FROM identities WHERE id=?', (member_a['identity_id'],)))
        r = self.client.post('/api/auth/login', json={'email': 'sales-a@example.test', 'password': PASSWORD})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.client.get('/api/me').json()['tenant_id'], 'b')

    def test_password_reset_targets_identity_once(self):
        self.assertEqual(self.join('sales-a@example.test', 'admin-b', 'sales').status_code, 200)
        with patch.dict(os.environ, {'LABBILY_EMAIL_MODE': 'local'}):
            from cryptography.fernet import Fernet
            os.environ.setdefault('LABBILY_TOKEN_ENCRYPTION_KEY', Fernet.generate_key().decode())
            for _ in range(2):
                self.assertEqual(self.client.post('/api/auth/password-reset', json={'email': 'sales-a@example.test'}).status_code, 202)
        with transaction() as db:
            self.assertEqual(one(db, "SELECT count(*) n FROM password_resets r JOIN users u ON u.id=r.user_id WHERE u.email='sales-a@example.test'")['n'], 1)


def one_value(sql):
    with transaction() as db:
        return db.execute(sql).fetchone()[0]


class MembershipMigration(unittest.TestCase):
    """The SQLite upgrade keeps every user, id, password and reference."""

    def test_upgrade_preserves_users_sessions_and_references(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'LABBILY_DB': folder + '/legacy.sqlite3'}):
            with patch.object(database, '_sqlite_memberships', lambda db: None):
                initialize()
            legacy = sqlite3.connect(folder + '/legacy.sqlite3')
            self.assertIsNone(legacy.execute("SELECT 1 FROM schema_migrations WHERE version=23").fetchone())
            legacy.execute("INSERT INTO tenants(id,name,created_at) VALUES('t','T','2026-01-01')")
            legacy.execute("INSERT INTO users(id,tenant_id,email,name,password_hash,role,active,created_at) VALUES('u1','t','one@example.test','One','scrypt$x$y','admin',1,'2026-01-01')")
            legacy.execute("INSERT INTO users(id,tenant_id,email,name,password_hash,role,active,created_at) VALUES('p1',NULL,'op@example.test','Op','scrypt$p$q','provider',1,'2026-01-01')")
            legacy.execute("INSERT INTO sessions VALUES('h','u1','c',9999999999)")
            legacy.execute("INSERT INTO tasks(id,tenant_id,owner_id,title,due_at,created_at) VALUES('k','t','u1','x','2026-01-02T00:00:00+00:00','2026-01-01')")
            legacy.commit(); legacy.close()
            initialize()
            initialize()  # repeatable
            upgraded = sqlite3.connect(folder + '/legacy.sqlite3')
            upgraded.execute('PRAGMA foreign_keys=ON')
            self.assertEqual(upgraded.execute("SELECT id,email,password_hash FROM identities ORDER BY id").fetchall(),
                             [('p1', 'op@example.test', 'scrypt$p$q'), ('u1', 'one@example.test', 'scrypt$x$y')])
            self.assertEqual(upgraded.execute("SELECT id,identity_id,role FROM users ORDER BY id").fetchall(), [('p1', 'p1', 'provider'), ('u1', 'u1', 'admin')])
            self.assertEqual(upgraded.execute("SELECT owner_id FROM tasks").fetchone()[0], 'u1')
            self.assertEqual(upgraded.execute("SELECT user_id FROM sessions").fetchone()[0], 'u1')
            self.assertEqual(upgraded.execute('PRAGMA foreign_key_check').fetchall(), [])
            with self.assertRaises(sqlite3.IntegrityError):
                upgraded.execute("INSERT INTO users(id,tenant_id,email,name,password_hash,role,active,created_at,identity_id) VALUES('u2','t','one@example.test','Dup','','sales',1,'x','u1')")
            upgraded.close()


if __name__ == '__main__':
    unittest.main()
