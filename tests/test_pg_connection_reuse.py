"""P10.10 / ADR-005: each thread reuses one PostgreSQL connection across transactions.

Every `transaction()` stays its own BEGIN … COMMIT; a nested transaction gets its own connection; a connection the
server dropped is replaced before the first statement; LABBILY_DB_REUSE=0 restores connect-per-transaction."""
import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import psycopg
from fastapi.testclient import TestClient

from labbily import db as database
from labbily.db import initialize, now, one, transaction, uid

TEST_URL = os.getenv('LABBILY_TEST_DATABASE_URL')


def backend(db):
    return db.execute('SELECT pg_backend_pid() AS pid').fetchone()['pid']


@unittest.skipUnless(TEST_URL, 'Needs disposable PostgreSQL LABBILY_TEST_DATABASE_URL')
class ConnectionReuse(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.old = dict(os.environ)
        os.environ.update(DATABASE_URL=TEST_URL, LABBILY_ENV='development', LABBILY_ORIGIN='http://localhost:8000')
        os.environ.pop('LABBILY_DB_REUSE', None)
        initialize()

    @classmethod
    def tearDownClass(cls):
        database.release_connection()
        os.environ.clear()
        os.environ.update(cls.old)

    def setUp(self):
        database.release_connection()
        self.tenant = uid()
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)', (self.tenant, 'reuse-' + self.tenant, now()))

    def tenant_named(self, name):
        with transaction() as db:
            return one(db, 'SELECT id FROM tenants WHERE name=?', (name,))

    def test_sequential_transactions_reuse_one_connection_and_stay_separate(self):
        with transaction() as db:
            first = backend(db)
            self.assertEqual(db.connection.info.transaction_status, psycopg.pq.TransactionStatus.INTRANS)
        with transaction() as db:
            self.assertEqual(backend(db), first)
        with self.assertRaises(RuntimeError):
            with transaction() as db:
                db.execute('UPDATE tenants SET name=? WHERE id=?', ('rolled-back', self.tenant))
                raise RuntimeError('stop')
        self.assertIsNone(self.tenant_named('rolled-back'))
        with transaction() as db:
            self.assertEqual(backend(db), first)

    def test_nested_transaction_has_its_own_connection_and_commit(self):
        name = 'inner-' + self.tenant
        with self.assertRaises(RuntimeError):
            with transaction() as outer:
                with transaction() as inner:
                    self.assertNotEqual(backend(inner), backend(outer))
                    inner.execute('UPDATE tenants SET name=? WHERE id=?', (name, self.tenant))
                outer.execute("INSERT INTO tenants(id,name,created_at) VALUES(?, 'outer', ?)", (uid(), now()))
                raise RuntimeError('outer fails')
        self.assertIsNotNone(self.tenant_named(name))
        self.assertIsNone(self.tenant_named('outer'))

    def test_connection_dropped_by_the_server_is_replaced_before_the_first_statement(self):
        with transaction() as db:
            dropped = backend(db)
        with psycopg.connect(TEST_URL, autocommit=True) as admin:
            admin.execute('SELECT pg_terminate_backend(%s)', (dropped,))
        with transaction() as db:
            self.assertNotEqual(backend(db), dropped)
            db.execute('UPDATE tenants SET name=? WHERE id=?', ('after-restart-' + self.tenant, self.tenant))
        self.assertIsNotNone(self.tenant_named('after-restart-' + self.tenant))

    def test_flag_off_connects_for_every_transaction(self):
        with patch.dict(os.environ, {'LABBILY_DB_REUSE': '0'}):
            database.release_connection()
            pids = set()
            for _ in range(3):
                with transaction() as db:
                    pids.add(backend(db))
            self.assertEqual(len(pids), 3)

    def test_threads_hold_at_most_one_connection_each(self):
        def work(_):
            with transaction() as db:
                return backend(db)
        with ThreadPoolExecutor(4) as pool:
            pids = list(pool.map(work, range(40)))
        self.assertLessEqual(len(set(pids)), 4)

    def test_idle_connection_is_replaced(self):
        with transaction() as db:
            first = backend(db)
        with patch.object(database, 'IDLE_SECONDS', -1):
            with transaction() as db:
                self.assertNotEqual(backend(db), first)

    def test_two_organizations_on_one_connection_see_only_their_rows(self):
        email_a, email_b = 'a-%s@example.test' % uid(), 'b-%s@example.test' % uid()
        other = uid()
        from labbily.identity import create_account
        from labbily.security import hash_password
        hashed = hash_password('test-postgresql-password-only')
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)', (other, 'reuse-' + other, now()))
            create_account(db, uid(), self.tenant, email_a, 'Admin', hashed, 'admin', now())
            create_account(db, uid(), other, email_b, 'Admin', hashed, 'admin', now())
        clients = {}
        for email in (email_a, email_b):
            client = TestClient(app_instance())
            client.headers['Origin'] = 'http://localhost:8000'
            self.assertEqual(client.post('/api/auth/login', json={'email': email, 'password': 'test-postgresql-password-only'}).status_code, 200)
            client.headers['X-CSRF-Token'] = client.get('/api/me').json()['csrf']
            clients[email] = client
        made = clients[email_a].post('/api/contacts', json={'name': 'Reuse', 'phone': '+9665' + uid()[:8].translate(str.maketrans('abcdef', '123456')), 'tags': ''})
        self.assertEqual(made.status_code, 201, made.text)
        for _ in range(3):
            self.assertIn(made.json()['id'], [c['id'] for c in clients[email_a].get('/api/contacts').json()])
            self.assertNotIn(made.json()['id'], [c['id'] for c in clients[email_b].get('/api/contacts').json()])

    def test_server_timing_reports_transactions_and_new_connections(self):
        client = TestClient(app_instance())
        timing = client.get('/api/catalog').headers['Server-Timing']
        self.assertRegex(timing, r'db;desc="\d+ transactions, \d+ new connections"')
        self.assertRegex(timing, r'app;dur=[\d.]+')


def app_instance():
    from labbily.main import app
    return app


if __name__ == '__main__':
    unittest.main()
