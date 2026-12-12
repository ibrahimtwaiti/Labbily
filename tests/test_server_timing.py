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


if __name__ == '__main__':
    unittest.main()
