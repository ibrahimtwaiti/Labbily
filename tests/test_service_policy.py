import sqlite3
import unittest
from unittest.mock import patch

import test_service_v2 as baseline
from labbily.db import PgAdapter, postgres, transaction


class ServicePolicy(unittest.TestCase):
    setUp = baseline.ServiceV2.setUp
    tearDown = baseline.ServiceV2.tearDown
    login = baseline.ServiceV2.login
    incoming = baseline.ServiceV2.incoming
    account = baseline.ServiceV2.account

    def test_consent_requires_current_grant_even_when_assigned(self):
        aid, ticket, *_ = self.incoming()
        url = f"/api/v2/identities/{ticket['identity_id']}/consents"
        payload = {'purpose': 'marketing', 'source': 'synthetic request', 'tenant_id': 'b'}
        self.login('admin-b')
        self.assertEqual(self.client.post(url, json=payload).status_code, 404)
        self.login('sales-a')
        self.assertEqual(self.client.post(url, json=payload).status_code, 403)
        with transaction() as db:
            db.execute("UPDATE service_tickets SET assignee_id='sales-a' WHERE id=?", (ticket['id'],))
        self.client.post(url, json=payload).raise_for_status()
        with transaction() as db:
            db.execute('UPDATE service_accounts SET grants_restricted=1 WHERE id=?', (aid,))
        for revoke in (True, False):
            self.assertEqual(self.client.post(url, json={**payload, 'revoke': revoke}).status_code, 404)
        with transaction() as db:
            rows = db.execute('SELECT tenant_id,revoked_at FROM service_consents').fetchall()
            self.assertEqual([(r['tenant_id'], r['revoked_at']) for r in rows], [('a', None)])

    def test_active_members_checked_once_and_legacy_order_retained(self):
        self.login()
        url = '/api/v2/settings'
        config = self.client.get(url).json()
        members = ['sales-a', 'admin-a'] * 100
        connect = sqlite3.connect
        checks = []

        def trace(sql):
            if 'FROM users WHERE' in sql and 'active=1' in sql and 'tenant_id=' in sql:
                checks.append(1)

        execute = PgAdapter.execute

        def traced_pg(db, sql, args=()):
            trace(sql)
            return execute(db, sql, args)

        def traced(*args, **kwargs):
            db = connect(*args, **kwargs)
            db.set_trace_callback(trace)
            return db

        probe = patch.object(PgAdapter, 'execute', traced_pg) if postgres() else patch.object(sqlite3, 'connect', traced)
        with probe:
            reply = self.client.put(url, json={**config, 'available_agents': members, 'tenant_id': 'b'})
        self.assertEqual(reply.json(), {**config, 'available_agents': members})
        self.assertEqual(len(checks), 1)
        with transaction() as db:
            db.execute("UPDATE users SET active=0 WHERE id='sales-a'")
        for agent in ('sales-a', 'admin-b', 'missing'):
            reply = self.client.put(url, json={**config, 'available_agents': ['admin-a', agent]})
            self.assertEqual(reply.status_code, 422)
        self.assertEqual(self.client.get(url).json()['available_agents'], members)
        self.login('admin-b')
        self.assertEqual(self.client.get(url).json()['available_agents'], [])

    def test_validation_and_permission_order(self):
        url = '/api/v2/settings'
        self.login()
        config = self.client.get(url).json()
        for field, value, detail in [
            ('start_hour', True, 'invalid_start_hour'), ('max_active', '20', 'invalid_max_active'),
            ('end_hour', 5, 'invalid_working_hours'), ('workdays', [False], 'invalid_workdays'),
            ('holidays', ['2026-02-29'], 'invalid_holidays'), ('available_agents', [1], 'invalid_agents'),
        ]:
            with self.subTest(field=field):
                r = self.client.put(url, json={**config, field: value})
                self.assertEqual(r.status_code, 422)
                self.assertEqual(r.json(), {'detail': detail})
                self.assertIn('no-store', r.headers['cache-control'])
        self.login('reader-a')
        self.assertEqual(self.client.put(url, json={}).status_code, 403)

    def test_consent_follows_supervisor_team_scope(self):
        _, ticket, *_ = self.incoming()
        with transaction() as db:
            db.execute("UPDATE users SET role='supervisor' WHERE id='sales-a'")
            db.execute("INSERT INTO workspace_teams(id,tenant_id,name,manager_id) VALUES('desk','a','desk','sales-a')")
        self.login('sales-a')
        url = f"/api/v2/identities/{ticket['identity_id']}/consents"
        payload = {'purpose': 'marketing', 'source': 'synthetic request'}
        self.assertEqual(self.client.post(url, json=payload).status_code, 404)
        with transaction() as db:
            db.execute("UPDATE service_tickets SET team='desk' WHERE id=?", (ticket['id'],))
        self.client.post(url, json=payload).raise_for_status()
