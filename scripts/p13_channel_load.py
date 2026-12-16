"""Local lab. Run with LABBILY_LOCAL_ONLY=1 PYTHONPATH=. python scripts/p13_channel_load.py [--quick].
For the matched journey run --direct from each checkout with PYTHONPATH=. and the same script.
Never dispatch. All test databases are randomly named children of a loopback-only PostgreSQL server.
"""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import hashlib
import hmac
import json
import math
import os
import resource
import secrets
import sys
import threading
import time
from time import perf_counter as clock
from unittest.mock import patch

import psycopg
from psycopg import sql
from fastapi import Request
from labbily import db, main, service, service_api

QUICK = '--quick' in sys.argv


@contextmanager
def isolated():
    if os.getenv('LABBILY_LOCAL_ONLY') != '1' or os.getenv('VERCEL_ENV') or not __debug__:
        raise RuntimeError('local assertions required')
    root = 'postgresql://127.0.0.1:%d/' % int(os.getenv('P13_PORT', '55493'))
    name = 'load_' + secrets.token_hex(10)
    ident = sql.Identifier(name)
    with psycopg.connect(db.local_pg_url(root+'postgres'), autocommit=True) as admin:
        admin.execute(sql.SQL('CREATE DATABASE {}').format(ident))
        try:
            with patch.dict(os.environ, DATABASE_URL=root+name, DATABASE_URL_UNPOOLED=root+name):
                db.migrate()
                yield
        finally:
            db.release_connection()
            admin.execute(sql.SQL('DROP DATABASE {}').format(ident))


def seed(n, direct=False):
    with db.transaction() as conn:
        for i in range(n):
            tid = f't{i}'
            actor = dict(id='admin'+tid, role='admin', tenant_id=tid, provider_delegated=True)
            conn.execute("INSERT INTO tenants(id,name,status,created_at) VALUES(?,?,'active',?)",(tid,tid,db.now()))
            from labbily.identity import add_membership
            address = tid+"@example.test"
            conn.execute("INSERT INTO identities(id,email,name,password_hash,created_at) VALUES(?,?,?,?,?)",
                         (actor["id"],address,tid,"disabled",db.now()))
            add_membership(conn,actor["id"],tid,"admin",tid,address,ident=actor["id"])
            if direct:
                conn.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at)
                             VALUES('a',?,'whatsapp','123','fixture','v27.0','verified',?)""",(tid,db.now()))
            else:
                from labbily import zernio
                zernio.configure(conn,actor,True)
                profile = db.one(conn,'SELECT profile_id FROM channel_profiles WHERE tenant_id=?',(tid,))
                zernio.bind(conn,actor,zernio.Observation('simulation',profile['profile_id'],tid,
                                                         'messenger',zernio.PRIVATE))
    return actor


@contextmanager
def measured(label):
    samples = defaultdict(list)
    execute = db.PgAdapter.execute
    counts = defaultdict(int)

    def counted(conn, statement, args=()):
        counts[threading.get_ident()] += 1
        return execute(conn,statement,args)

    start, cpu = clock(), time.process_time()
    with patch.object(db.PgAdapter, 'execute', counted):
        yield samples
    stats = {}
    for name, data in samples.items():
        data.sort()
        stats[name] = [len(data)] + [round(data[math.ceil(len(data)*p)-1]*1000,2) for p in (.5,.95,.99,1)]
    print(json.dumps(dict(case=label,seconds=round(clock()-start,3),cpu=round(time.process_time()-cpu,2),
                          rss_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,sql=sum(counts.values()),
                          n_p50_p95_p99_max_ms=stats)),flush=True)


def direct():
    actor = seed(1,True)
    with patch.dict(os.environ,LABBILY_CHANNEL_A_TOKEN="fixture"), measured("direct") as samples:
        for i in range(-10,10 if QUICK else 300):
            msg = {'from':'123456789','timestamp':str(int(time.time())),'type':'text',
                   'text':{'body':'fixture'},'id':'m'+str(i)}
            value = {'metadata':{'phone_number_id':'123'},'messages':[msg]}
            payload = {'object':'whatsapp_business_account','entry':[{'changes':[{'value':value}]}]}
            start = clock()
            assert service.persist_events('whatsapp',payload)==1
            ack = clock()
            assert service.process_event()
            visible = clock()
            with db.transaction() as conn:
                ticket = db.one(conn,'SELECT id,version FROM service_tickets')
            req = Request(dict(type='http',headers=[(b'idempotency-key',db.uid().encode())]))
            before = clock()
            service_api.enqueue(ticket['id'],dict(direction='out',body='reply',version=ticket['version']),req,actor)
            if i>=0:
                samples['ack'].append(ack-start)
                samples['visible'].append(visible-ack)
                samples['send'].append(clock()-before)
    assert samples['send'][math.ceil(len(samples['send'])*.95)-1] <= .5


def workload(n):
    from labbily import zernio_events as events
    actor = seed(n)
    secret = secrets.token_hex()
    total, burst = (300,200) if QUICK else (10000,3000)
    expected, submitted, completed = {}, {}, {}
    project = events.project
    stop = threading.Event()
    worker = threading.local()

    def observe(conn,account,event):
        worker.key = (event['id'],event['type'])
        return project(conn,account,event)

    def run():
        try:
            while not stop.is_set():
                if service.process_event():
                    completed[worker.key] = clock()
                else:
                    stop.wait(.018)
        finally:
            db.release_connection()

    def deliver(raw, signature, event_id, key, phase):
        before = clock()
        events.accept(raw,signature,event_id,secret)
        ack = clock()
        samples[phase].append(ack-before)
        submitted.setdefault(key,ack)
        return ack

    with (measured(n) as samples, patch.object(events,'project',observe),
          ThreadPoolExecutor(3) as pool, ThreadPoolExecutor(3) as ingress):
        futures = []
        peak = 0
        requests = []
        start = clock()
        try:
            for i in range(total):
                group, offset = divmod(i,10)
                # Deliberately queue a quarter second before starting three fresh consumers.
                if i==25:
                    futures = [pool.submit(run) for _ in range(3)]
                if i==burst//2:
                    stop.set()
                    for future in futures:
                        future.result()
                    stop.clear()
                    futures = [pool.submit(run) for _ in range(3)]
                tenant = 't'+str(0 if group%2==0 else 1+(group//2)%(n-1))
                if not offset:
                    stamp = db.now()
                mid = str(group)+'-'+str(0 if offset==7 else min(8,offset))
                key = (mid,'status' if offset==8 else 'message')
                event_id = '-'.join(key)
                sender = 'peer'+str(group)
                msg = dict(platform='facebook',direction='incoming' if offset<8 else 'outgoing',
                           id='item'+mid,platformMessageId=mid,text='fixture',sentAt=stamp,
                           sender=dict(id=sender),conversationId=sender)
                kind = 'message.received' if offset<8 else ('message.delivered' if offset==8 else 'message.sent')
                raw = json.dumps(dict(id=event_id,event=kind,timestamp=stamp,statusAt=stamp,message=msg,
                                      account=dict(id=tenant,platform='facebook'),conversation=dict(id=sender))).encode()
                signature = hmac.new(secret.encode(),raw,hashlib.sha256).hexdigest()
                due = start + min(i,burst)/100 + max(0,i-burst)/20
                time.sleep(max(0,due-clock()))
                phase = 'burst' if i<burst else 'nominal'
                requests.append(ingress.submit(deliver,raw,signature,event_id,key,phase))
                if offset<7:
                    expected[mid] = tenant
                peak = max(peak,len(submitted)-len(completed))
                if i==burst-1:
                    end = max(f.result() for f in requests)
                    burst_keys = list(submitted)
            ack = max(f.result() for f in requests)
            while len(completed)<len(submitted) and clock()-ack<120:
                time.sleep(.02)
        finally:
            stop.set()
            for future in futures:
                future.result()
        assert submitted.keys()==completed.keys(), (len(submitted),len(completed))
        drain = max(0,max(completed[k] for k in burst_keys)-end)
        print(dict(tenants=n,peak=peak,drain=round(drain,3),burst_s=round(end-start,3),
                   rate=round(total/(clock()-start),2)),flush=True)
        for mid,tid in expected.items():
            key = (mid,'message')
            samples['noisy' if tid=='t0' else 'others'].append(completed[key]-submitted[key])
        with db.transaction() as conn:
            actual = db.rows(conn,'SELECT provider_id,tenant_id FROM service_messages')
            assert len(actual)==len(expected) and {r['provider_id']:r['tenant_id'] for r in actual}==expected
            assert db.one(conn,'SELECT count(*) n FROM service_events')['n']==total*9//10
            assert not db.one(conn,"SELECT 1 FROM service_events WHERE state!='processed' OR attempts>0")
            assert not db.one(conn,"SELECT 1 FROM channel_receipts WHERE outcome!='queued'")
            assert db.one(conn,"SELECT count(*) n FROM channel_items WHERE status='delivered'")['n']==total//10
            assert db.one(conn,'SELECT count(*) n FROM channel_items')['n']==total*8//10
    for name,data in samples.items():
        assert data[math.ceil(len(data)*.95)-1] <= (.2 if name in ('burst','nominal') else 1)
    assert max(samples['burst']+samples['nominal'])<5 and drain<=120 and end-start<=burst/100+.5


    # Bounded backfill, including an echo and an exact repeat under a new delivery id.
    with db.transaction() as conn:
        aid = db.one(conn,'SELECT account_id FROM channel_bindings WHERE tenant_id=?',
                     (actor['tenant_id'],))['account_id']
    with measured('history-'+str(n)) as samples:
        cursor = ''
        for i in range(20):
            mid = 'old'+str(i)
            payload = dict(id='history'+mid,event='message.sent',timestamp=stamp,
                           account=dict(id=actor['tenant_id'],platform='facebook'),conversation=dict(id='old'),
                           message=dict(platform='facebook',direction='outgoing',id='item'+mid,platformMessageId=mid,
                                        text='fixture',sentAt=stamp,sender=dict(id='peer'),conversationId='old'))
            before = clock()
            with db.transaction() as conn:
                events.sync_page(conn,actor,aid,'dm',1,cursor,mid,[payload,dict(payload,id='duplicate'+mid)])
            assert service.process_event()  # commit the import before replaying the live echo
            raw = json.dumps(dict(payload,id='echo'+mid)).encode()
            events.accept(raw,hmac.new(secret.encode(),raw,hashlib.sha256).hexdigest(),'echo'+mid,secret)
            assert service.process_event() and not service.process_event()
            samples['page'].append(clock()-before)
            cursor = mid
        with db.transaction() as conn:
            assert db.one(conn,'SELECT count(*) n FROM channel_items WHERE imported=1')['n']==20
            assert db.one(conn,'SELECT count(*) n FROM service_messages')['n']==len(expected)


if __name__=='__main__':
    if '--direct' in sys.argv:
        with isolated():
            direct()
    else:
        for size in (30,100):
            with isolated():
                workload(size)
