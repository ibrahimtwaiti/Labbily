"""ADR-005: every API response says how many transactions and new database connections it needed."""
import re
import unittest

import test_acceptance as baseline


class ServerTiming(unittest.TestCase):
    setUp = baseline.Acceptance.setUp
    tearDown = baseline.Acceptance.tearDown
    login = baseline.Acceptance.login

    def test_api_responses_report_database_work(self):
        self.login()
        timing = self.client.get('/api/me').headers['Server-Timing']
        match = re.fullmatch(r'app;dur=[\d.]+, db;desc="(\d+) transactions, (\d+) new connections"', timing)
        self.assertIsNotNone(match, timing)
        transactions, connections = map(int, match.groups())
        self.assertGreaterEqual(transactions, 1)
        # SQLite opens a connection for every transaction; only PostgreSQL connections are reused.
        self.assertEqual(connections, transactions)
        self.assertNotIn('Server-Timing', self.client.get('/').headers)


class DiagnosticWindows(unittest.TestCase):
    setUp = baseline.Acceptance.setUp
    tearDown = baseline.Acceptance.tearDown
    login = baseline.Acceptance.login

    def test_bounded_provider_diagnostics_and_dependency_outage(self):
        import sqlite3
        from unittest.mock import patch
        from labbily.operation_metrics import Windows
        window = Windows()
        with patch('labbily.operation_metrics.perf_counter', return_value=256):
            for i in range(257):
                window.record('api', i, 429, {'connections': 1, 'secret': 'SENSITIVE'})
        stats = window.snapshot()['api']
        self.assertEqual(stats['samples'], 256)
        self.assertEqual(stats['latency_ms'], {'p50': 127000, 'p95': 243000, 'p99': 253000})
        self.assertEqual(stats['outcomes'], {'rate_limited': 256})
        self.assertNotIn('secret', str(stats))
        self.login()
        self.assertEqual(self.client.get('/api/admin/operations').status_code, 403)
        with patch('labbily.main.transaction', side_effect=sqlite3.OperationalError('SENSITIVE')):
            ready = self.client.get('/api/health/ready')
            self.assertEqual(ready.status_code, 503)
            self.assertNotIn('SENSITIVE', ready.text)
            self.assertEqual(self.client.get('/api/health/live').status_code, 200)
        self.login('provider')
        from labbily.db import transaction
        with transaction() as conn:
            conn.execute("INSERT INTO webhook_events(id,payload,status,error,created_at) VALUES('redacted','{}','dead','SENSITIVE','2026-01-01')")
        operations = self.client.get('/api/admin/operations')
        self.assertNotIn('SENSITIVE', operations.text)
        window = operations.json()['process_window']
        self.assertGreaterEqual(window['api']['outcomes']['unavailable'], 1)
        self.assertNotIn('SENSITIVE', str(window))

    def test_worker_failure_preserves_correlation_and_restores_context(self):
        from labbily.db import DB_STATS, REQUEST_ID
        from labbily.operation_metrics import measured_tick, recent

        @measured_tick
        def failing():
            self.assertEqual(REQUEST_ID.get(), 'existing-correlation')
            DB_STATS.get()['transactions'] = 2
            raise RuntimeError('SENSITIVE')

        token = REQUEST_ID.set('existing-correlation')
        counts = DB_STATS.set({'transactions': 1})
        try:
            with self.assertRaises(RuntimeError):
                failing()
            self.assertEqual(DB_STATS.get()['transactions'], 3)
            self.assertEqual(REQUEST_ID.get(), 'existing-correlation')
            self.assertNotIn('SENSITIVE', str(recent.snapshot()))
            self.assertGreaterEqual(recent.snapshot()['tick']['outcomes']['server_error'], 1)
        finally:
            REQUEST_ID.reset(token)
            DB_STATS.reset(counts)


if __name__ == "__main__":
    unittest.main()
