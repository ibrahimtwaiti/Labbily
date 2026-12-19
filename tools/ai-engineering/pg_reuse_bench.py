#!/usr/bin/env python3
"""ADR-005 measurement: database connections and latency per API request, reuse on vs off.

Runs only against a disposable loopback PostgreSQL named by LABBILY_TEST_DATABASE_URL (never production). Logs in
one administrator through the real API, then repeats the reads a workspace screen opens, first with
LABBILY_DB_REUSE=0 (connect per transaction) and then with reuse, in the same process and order, followed by a
load run of 8 parallel callers with the peak number of server backends. Counts come from the Server-Timing header
the app now sends. Prints one JSON object.

    LABBILY_TEST_DATABASE_URL=postgresql://user@127.0.0.1:5432/db python tools/ai-engineering/pg_reuse_bench.py [rounds]
"""
import json
import os
import re
import statistics
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

URL = os.environ['LABBILY_TEST_DATABASE_URL']
os.environ.update(DATABASE_URL=URL, DATABASE_URL_UNPOOLED=URL, LABBILY_ENV='development', LABBILY_ORIGIN='http://localhost:8000')
sys.path.insert(0, os.getcwd())

from fastapi.testclient import TestClient  # noqa: E402
from labbily.db import initialize, local_pg_url, now, transaction, uid  # noqa: E402
from labbily.identity import create_account  # noqa: E402
from labbily.main import app  # noqa: E402
from labbily.security import hash_password  # noqa: E402

SCREEN = ['/api/me', '/api/v2/tickets?limit=51', '/api/team', '/api/v2/replies', '/api/v2/inbox-views',
          '/api/v2/crm/settings', '/api/contacts', '/api/v2/workflows', '/api/v2/agents', '/api/notifications']
TIMING = re.compile(r'app;dur=([\d.]+), db;desc="(\d+) transactions, (\d+) new connections"')


def seed():
    local_pg_url(URL)
    initialize()
    tenant, email, password = uid(), 'bench-%s@example.test' % uid(), 'bench-password-local-only'
    with transaction() as db:
        db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)', (tenant, 'bench-' + tenant, now()))
        create_account(db, uid(), tenant, email, 'Bench', hash_password(password), 'admin', now())
    return email, password


def run(client, rounds):
    durations, transactions, connections = [], 0, 0
    for _ in range(rounds):
        for path in SCREEN:
            started = time.perf_counter()
            response = client.get(path)
            durations.append((time.perf_counter() - started) * 1000)
            match = TIMING.search(response.headers.get('Server-Timing', ''))
            if response.status_code >= 400 or not match:
                raise SystemExit('%s answered %s (%s)' % (path, response.status_code, response.headers.get('Server-Timing')))
            transactions += int(match[2])
            connections += int(match[3])
    requests = rounds * len(SCREEN)
    durations.sort()
    return {'requests': requests, 'transactions': transactions, 'new_connections': connections,
            'connections_per_screen': round(connections / rounds, 2), 'transactions_per_screen': round(transactions / rounds, 2),
            'median_ms': round(statistics.median(durations), 2), 'p95_ms': round(durations[int(len(durations) * .95) - 1], 2)}


def backends():
    import psycopg
    with psycopg.connect(URL, autocommit=True) as conn:
        return conn.execute("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()").fetchone()[0]


def load(client, clients, screens):
    """`clients` parallel callers each open `screens` screens; peak server backends sampled every 10 ms."""
    peak, done = [backends()], threading.Event()
    def sample():
        while not done.wait(.01):
            peak.append(backends())
    def caller(_):
        for _ in range(screens):
            for path in SCREEN:
                if client.get(path).status_code >= 400:
                    raise SystemExit(path)
    watcher = threading.Thread(target=sample)
    watcher.start()
    started = time.perf_counter()
    with ThreadPoolExecutor(clients) as pool:
        list(pool.map(caller, range(clients)))
    elapsed = time.perf_counter() - started
    done.set()
    watcher.join()
    return {'clients': clients, 'requests': clients * screens * len(SCREEN), 'requests_per_s': round(clients * screens * len(SCREEN) / elapsed, 1),
            'peak_server_backends': max(peak)}


def main():
    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    email, password = seed()
    result = {'screen_requests': len(SCREEN), 'rounds': rounds}
    # One portal for the whole run, as a long-running server keeps one event loop and its worker threads.
    with TestClient(app) as client:
        client.headers['Origin'] = 'http://localhost:8000'
        assert client.post('/api/auth/login', json={'email': email, 'password': password}).status_code == 200
        for label, flag in (('connect_per_transaction', '0'), ('reuse', '1')):
            os.environ['LABBILY_DB_REUSE'] = flag
            run(client, 2)  # warm-up: imports, schema check, first connection per worker thread
            result[label] = run(client, rounds)
            result[label]['load'] = load(client, 8, 5)
    print(json.dumps(result, indent=1))


if __name__ == '__main__':
    main()
