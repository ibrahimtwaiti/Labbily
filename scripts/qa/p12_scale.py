"""Synthetic P12 analytics smoke. Run once on a fresh, initialized loopback case_p12_* database."""
import json
import os
import re
import resource
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from statistics import median
from unittest.mock import patch
from urllib.parse import urlsplit


def guard():
    raw = os.environ['DATABASE_URL']
    url = urlsplit(raw)
    if not (url.scheme == 'postgresql' and url.hostname == '127.0.0.1' and url.port == 55436
            and re.fullmatch(r'/case_p12_[a-z0-9_]+', url.path) and not url.query and not url.fragment
            and os.environ.get('LABBILY_ENV') == 'development' and os.environ.get('LABBILY_LOCAL_ONLY') == '1'
            and os.environ.get('LABBILY_TEST_DATABASE_URL') == raw and not os.getenv('DATABASE_URL_UNPOOLED')):
        raise SystemExit('Requires isolated development PostgreSQL')


def populate(db, account, target, tenants):
    # Fixed dates, one group of ten consecutive events per turn. 80% of groups on 20 tickets.
    db.execute("""INSERT INTO service_messages
        (id,tenant_id,ticket_id,account_id,provider_id,direction,kind,body,status,author_id,occurred_at,created_at)
        SELECT 'mix-'||n,'a','ticket-'||(CASE WHEN g%5=4 THEN 20+(g/5)%80 ELSE (g/5*4+g%5)%20 END),
            ?,'mix-'||n,CASE WHEN n%10=9 THEN 'out' ELSE 'in' END,'text','synthetic',
            CASE WHEN n%10=9 THEN 'delivered' ELSE 'received' END,
            CASE WHEN n%10=9 AND g%7<>0 THEN 'admin-a' END,1767225600+n,1767225600+n
        FROM (SELECT n,n/10 g FROM generate_series(?,?::int) n) groups""", (account, 0 if target == 30000 else 30000, target-1))
    db.execute("""INSERT INTO report_dispatch(message_id,tenant_id,origin,accepted_at)
        SELECT id,tenant_id,CASE WHEN author_id IS NULL THEN 'agent' ELSE 'human' END,occurred_at
        FROM service_messages WHERE tenant_id='a' AND direction='out' ON CONFLICT DO NOTHING""")
    for number in range(3 if tenants == 30 else 31, tenants + 1):
        tid = f'bg{number}'
        db.execute("INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)", (tid, tid, '2026-01-01'))
        db.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at)
            VALUES(?,?,'whatsapp',?,?,'v26.0','verified','2026-01-01')""", (tid, tid, tid, tid))
        db.execute("""INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at)
            VALUES(?,?,?,?,?,'2026-01-01')""", (tid,)*5)
        db.execute("""INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at)
            VALUES(?,?,?,1767225600,1767225600)""", (tid,)*3)
        db.execute("""INSERT INTO service_messages
            (id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at)
            SELECT ?||'-'||n,?,?,?,'in','synthetic','received',1767225600+n,1767225600+n
            FROM generate_series(1,3000) n""", (tid,)*4)
    for table in ('service_messages', 'report_dispatch', 'service_tickets', 'report_ticket_events',
                  'service_accounts', 'service_identities', 'campaign_sends', 'campaign_recipients'):
        db.execute('ANALYZE ' + table)


def benchmark(fixture, target, destination):
    from labbily.db import PgAdapter
    execute = PgAdapter.execute
    for report in ('messages', 'responses', 'conversations'):
        def explain(db, sql, args=()):
            if 'WITH ranked' in sql:
                plan = execute(db, 'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + sql, args).fetchone()[0][0]
                (destination / f'{target}-{report}.json').write_text(json.dumps(plan))
                print(report, plan['Execution Time'], 'ms, temp writes', plan['Plan']['Temp Written Blocks'], flush=True)
            return execute(db, sql, args)

        def request(_):
            start = time.perf_counter()
            response = fixture.read(report, start='2026-01-01', end='2026-01-03')
            response.raise_for_status()
            body = response.json()
            assert len(body['options']['accounts']) == 1
            metrics = body['metrics']
            if report == 'messages':
                assert metrics['inbound']['value'] == target * 9 // 10
                assert metrics['outbound']['value'] == target // 10
            if report == 'responses':
                assert metrics['reply_mean']['samples'] == target // 10 - (target // 10 + 6) // 7
            if report == 'conversations':
                assert metrics['opened']['value'] == 100
            return round((time.perf_counter() - start)*1000, 2)

        first = request(None)
        with patch.object(PgAdapter, 'execute', explain):
            request(None)
        with ThreadPoolExecutor(max_workers=4) as pool:
            samples = sorted(pool.map(request, range(20)))
        print(target, report, 'first', first, 'median', median(samples), 'p95', samples[18],
              'range', samples[0], samples[-1], 'peak KiB', resource.getrusage(resource.RUSAGE_SELF).ru_maxrss, flush=True)


def main():
    guard()
    from test_p11_reports import Reports
    from labbily.db import transaction
    destination = Path('qa-reports/p12') / urlsplit(os.environ['DATABASE_URL']).path[1:]
    with transaction() as db:
        if db.execute('SELECT 1 FROM tenants LIMIT 1').fetchone():
            raise SystemExit('Requires empty initialized database')
    destination.mkdir(parents=True)
    r = Reports()
    r.setUp()
    try:
        account = r.account()
        with transaction() as db:
            db.execute("""INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at)
                SELECT 'identity-'||n,'a',?,'id-'||n,'synthetic','2026-01-01' FROM generate_series(0,99) n""", (account,))
            db.execute("""INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at)
                SELECT 'ticket-'||n,'a','identity-'||n,1767225600,1767225600 FROM generate_series(0,99) n""")
            db.execute("""INSERT INTO report_ticket_events
                SELECT 'a',id,1,'opened',1767225600,NULL,NULL,'support','system','inbox'
                FROM service_tickets WHERE tenant_id='a'""")
        for target, tenants in [(30000, 30), (90000, 100)]:
            with transaction() as db:
                populate(db, account, target, tenants)
            benchmark(r, target, destination)
    finally:
        r.tearDown()


if __name__ == '__main__':
    main()
