import os
import unittest
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

from labbily import db
from labbily.main import app


class DatabaseStartupTests(unittest.TestCase):
    def test_hosted_liveness_does_not_open_a_database_even_on_startup(self):
        env = {'VERCEL_ENV': 'production', 'LABBILY_ORIGIN': 'https://testserver'}
        with patch.dict(os.environ, env, clear=True), patch('psycopg.connect') as connect:
            with TestClient(app) as client:
                self.assertEqual(client.get('/api/health/live').status_code, 200)
                self.assertEqual(client.get('/api/health/ready').status_code, 503)
                self.assertEqual(client.get('/api/health').status_code, 503)
            connect.assert_not_called()

    def test_schema_gate_caches_success_but_refuses_missing_version(self):
        adapter = Mock()
        adapter.execute.return_value = [{'version': i} for i in range(1, 34)]
        with patch.object(db, '_verified_target', None), patch.object(db, '_verified_until', 0):
            db.check_schema(adapter, 'first')
            db.check_schema(adapter, 'first')
            adapter.execute.assert_called_once()
            adapter.execute.return_value.pop()
            for _ in range(2):
                with self.assertRaises(db.DatabaseSchemaError):
                    db.check_schema(adapter, 'other')
            self.assertEqual(adapter.execute.call_count, 3)

    def test_local_guard_blocks_remote_runtime_and_migration_targets(self):
        local = 'postgresql://qa@127.0.0.1/labbily_test'
        remote = 'postgresql://qa@neon.example/wasla'
        with patch.dict(os.environ, {'LABBILY_LOCAL_ONLY': '1', 'DATABASE_URL': remote}, clear=True):
            with self.assertRaisesRegex(RuntimeError, 'loopback'):
                db.pg_url()
        with patch.dict(os.environ, {'LABBILY_LOCAL_ONLY': '1', 'DATABASE_URL': local,
                                     'DATABASE_URL_UNPOOLED': remote}, clear=True), patch('psycopg.connect') as connect:
            with self.assertRaisesRegex(RuntimeError, 'loopback'):
                db.migrate()
            connect.assert_not_called()

    def test_preview_worker_denied_without_branch_opt_in(self):
        with patch.dict(os.environ, {'VERCEL_ENV': 'preview'}, clear=True), patch('labbily.jobs.tick') as tick:
            response = TestClient(app).post('/api/internal/drain-webhooks', json={})
            self.assertEqual(response.status_code, 403)
            tick.assert_not_called()

    def test_migration_comments_have_no_statement_separator(self):
        # The PostgreSQL migrator splits files on ';', so a semicolon inside a comment breaks the statement after it.
        for path in sorted((db.ROOT / 'migrations').glob('*.sql')):
            for number, line in enumerate(path.read_text().splitlines(), 1):
                comment = line.split('--', 1)[1] if '--' in line else ''
                self.assertNotIn(';', comment, f'{path.name}:{number}')
