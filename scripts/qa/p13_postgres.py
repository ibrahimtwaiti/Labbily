"""Local P13 integration runner. LABBILY_LOCAL_ONLY=1 PYTHONPATH=.:tests python -m scripts.qa.p13_postgres."""
import os
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import httpx
import psycopg
from psycopg import sql
from fastapi import Request,HTTPException

from scripts.p13_channel_load import isolated,seed,db,service
from labbily import followups as f, followup_dispatch as worker, zernio_social
from labbily import zernio_connect as connect,zernio,zernio_transfer as transfer


def dedicated():
    # Each group owns a newly created loopback database, including the tests that reconnect.
    for args in (['discover','-s','tests','-p','test_postgres.py','-v'],
                 ['discover','-s','tests','-p','test_pg_connection_reuse.py','-v'],
                 ['test_zernio_events.Concurrent','test_zernio_usage.ConcurrentUsage','test_zernio_transfer.Race','-v']):
        with isolated():
            env=dict(os.environ,LABBILY_TEST_DATABASE_URL=os.environ['DATABASE_URL'],LABBILY_ENV='development')
            subprocess.run([sys.executable,'-m','unittest',*args],env=env,check=True)


def upgrade():
    migrations=db.LATER_MIGRATIONS
    with patch.object(db,'LATER_MIGRATIONS',tuple(m for m in migrations if m[0]<39)),isolated():
        url=db.local_pg_url(os.environ['DATABASE_URL'])
        root,name=url.rsplit('/',1)
        with psycopg.connect(url) as c:
            c.execute("INSERT INTO tenants(id,name,created_at) VALUES('old','Old','2026')")
            c.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,created_at)
                       VALUES('account','old','whatsapp','123','Legacy','v27.0','2026')""")
            before=c.execute('SELECT * FROM service_accounts').fetchall()
        db.release_connection()
        with psycopg.connect(root+'/postgres',autocommit=True) as admin:
            backup=sql.Identifier(name+'_backup')
            admin.execute(sql.SQL('CREATE DATABASE {} TEMPLATE {}').format(backup,sql.Identifier(name)))
            try:
                with patch.object(db,'LATER_MIGRATIONS',migrations):
                    db.migrate()
                    db.migrate()
                for source,version in [(url,migrations[-1][0]),(url+'_backup',38)]:
                    with psycopg.connect(source) as c:
                        assert c.execute('SELECT * FROM service_accounts').fetchall()==before
                        assert c.execute('SELECT max(version) FROM schema_migrations').fetchone()[0]==version
            finally:
                admin.execute(sql.SQL('DROP DATABASE {}').format(backup))
    print('PG legacy snapshot, upgrade and reapply passed')


def restore_transfer():
    with isolated():
        actor=seed(1,True)
        del actor['provider_delegated']
        with db.transaction() as c:
            zernio.configure(c,dict(actor,provider_delegated=True),True)
            profile=connect.profile(c,actor)
            aid=zernio.bind(c,actor,connect.observe(profile,'messenger'))
        from labbily.zernio_social import sample_conversation as make_sample
        make_sample(aid,actor)
        while service.process_event():pass
        def transition(action):
            s=transfer.inspect(aid,actor)
            return transfer.transition(aid,dict(action=action,version=s['version'],revision=s['revision'],confirm='mock_only'),actor)
        assert transition('pause')['stage']=='paused'
        with db.transaction() as c:
            messages=db.rows(c,'SELECT id,tenant_id,provider_id FROM service_messages ORDER BY id')
            assert messages
        db.release_connection()
        url=db.local_pg_url(os.environ['DATABASE_URL'])
        root,name=url.rsplit('/',1)
        restore=sql.Identifier(name+'_restore')
        with psycopg.connect(root+'/postgres',autocommit=True) as admin:
            admin.execute(sql.SQL('CREATE DATABASE {} TEMPLATE {}').format(restore, sql.Identifier(name)))
            try:
                assert transition('switch')['stage']=='mock_meta'
                db.release_connection()
                with patch.dict(os.environ,DATABASE_URL=url+'_restore',DATABASE_URL_UNPOOLED=url+'_restore'):
                    assert transfer.inspect(aid,actor)['stage']=='paused'
                    assert transition('cancel')['stage']=='source'
                    with db.transaction() as c:
                        assert messages==db.rows(c,'SELECT id,tenant_id,provider_id FROM service_messages ORDER BY id')
                    db.release_connection()
                assert transfer.inspect(aid,actor)['stage']=='mock_meta'
                assert transition('rollback')['stage']=='restoring'
                assert transition('resume')['stage']=='source'
                print("Scoped PG backup restored paused transfer with matching conversation mappings. Original stayed independent.")
            finally:
                db.release_connection()
                admin.execute(sql.SQL('DROP DATABASE {}').format(restore))


def policy():
    actor=seed(1)
    actor.pop('provider_delegated')
    with db.transaction() as conn:
        aid=db.one(conn,'SELECT id FROM service_accounts')['id']
    zernio_social.sample_conversation(aid,actor)
    assert service.process_event()
    f.settings(f.FollowupSettings(enabled=True),actor)
    with db.transaction() as conn:
        t=db.one(conn,'SELECT * FROM service_tickets')
    seq=f.save(f.FollowupDraft(account=aid,spec=dict(name='PG',trigger='manual',steps=[dict(delay=60,text='Hello')])),actor)
    f.publish(seq['id'],f.FollowupPublish(reviewed=True,revision=1),actor)
    preview=f.FollowupPreview(account=aid,ticket=t['id'],step=dict(delay=60,text='Hi'))
    assert f.preview(preview,actor)['reason']=='CONSENT_REQUIRED'
    with db.transaction() as conn:
        conn.execute("INSERT INTO service_consents VALUES(?,?,?,'followup_service','fixture',?,NULL)",(db.uid(),actor['tenant_id'],t['identity_id'],int(time.time())))
    assert f.preview(preview,actor)['reason'] in ('ELIGIBLE','QUIET_HOURS')
    def attempt(i):
        req=Request(dict(type='http',headers=[(b'idempotency-key',db.uid().encode())]))
        try:
            return f.manual(seq['id'],f.FollowupManual(ticket=t['id']),req,actor)['id']
        except HTTPException as e:
            assert e.detail=='ALREADY_ENROLLED',e.detail
        finally:
            db.release_connection()
    with ThreadPoolExecutor(3) as pool:
        ids=list(filter(None,pool.map(attempt,range(3))))
    assert len(ids)==1
    f.cancel(ids[0],f.FollowupRevision(revision=1),actor)
    with db.transaction() as conn:
        assert db.one(conn,"SELECT reason FROM followup_runs")['reason']=='CANCELLED'
        assert not db.one(conn,'SELECT 1 FROM service_outbox')
    print('PG follow-up policy, immutable publish, concurrent admission, cancellation and no dispatch passed')


def provision():
    actor=seed(1)
    actor.pop('provider_delegated')
    with db.transaction() as conn:
        aid=db.one(conn,'SELECT id FROM service_accounts')['id']
    zernio_social.sample_conversation(aid,actor)
    assert service.process_event()
    f.settings(f.FollowupSettings(enabled=True),actor)
    with db.transaction() as conn:
        t=db.one(conn,'SELECT * FROM service_tickets')
        conn.execute("INSERT INTO service_consents VALUES(?,?,?,'followup_service','fixture',?,NULL)",
            (db.uid(),actor['tenant_id'],t['identity_id'],int(time.time())))
    seq=f.save(f.FollowupDraft(account=aid,spec=dict(name='PG',trigger='manual',steps=[dict(delay=60,text='Hello')])),actor)
    f.publish(seq['id'],f.FollowupPublish(reviewed=True,revision=1),actor)
    req=Request(dict(type='http',headers=[(b'idempotency-key',db.uid().encode())]))
    result=f.manual(seq['id'],f.FollowupManual(ticket=t['id']),req,actor)
    return actor,aid,t,result


def verify(mode):
    from test_zernio_events import submit,sample
    actor,aid,t,result=provision()
    clock=result['next_at']
    def attempt(i):
        try:
            return worker.process_due(clock)
        finally:
            db.release_connection()
    with ThreadPoolExecutor(3) as pool:
        assert sum(pool.map(attempt,range(3)))==1
    def send():
        try:
            return service.send_outbox(clock)
        finally:
            db.release_connection()
    called=threading.Event()
    released=threading.Event()
    def simulated(*args):
        called.set()
        if mode=='inflight':
            assert released.wait(15)
        if mode=='timeout':
            raise httpx.ReadTimeout('unconfirmed')
        return httpx.Response(200,json={'success':True,'data':{'messageId':'fixture'}})
    with patch.object(zernio_social,'mock_api',side_effect=simulated) as adapter:
        if mode=='restart':
            with db.transaction() as conn:
                conn.execute("UPDATE service_outbox SET state='sending',claimed_at=?",(clock-121,))
                conn.execute("UPDATE followup_occurrences SET state='dispatching'")
        if mode=='reply':
            event=sample('answer','facebook','t0')
            event['message'].update(sender={'id':'@demo'},sentAt=db.now(),conversationId='sample-chat')
            event['conversation']['id']='sample-chat'
            submit(event,'fixture')
            submit(event,'fixture')
            assert service.process_event()
            assert not service.process_event()
        if mode=='optout':
            from labbily.service_api import consent
            consent(t['identity_id'],dict(purpose='followup_service',revoke=True,source='fixture'),actor)
        if mode=='kill':
            f.settings(f.FollowupSettings(enabled=False),actor)
        with ThreadPoolExecutor(2) as pool:
            tasks=[pool.submit(send) for _ in range(2)]
            if mode=='inflight':
                assert called.wait(10)
                f.cancel(result['id'],f.FollowupRevision(revision=1),actor)
                released.set()
            assert sum(task.result() for task in tasks)==int(mode!='restart')
        assert adapter.call_count==int(mode in ['inflight','timeout','accepted'])
        assert not service.send_outbox(clock+300)
        with db.transaction() as conn:
            if mode=='accepted':
                for status in ('read','failed','delivered','read'):
                    service.apply_status(conn,aid,'fixture',status,clock+1)
            r=db.one(conn,'SELECT state FROM followup_runs')
            o=db.one(conn,'SELECT state FROM followup_occurrences')
            assert db.one(conn,'SELECT COUNT(*) n FROM service_outbox')['n']==1
            expected={'accepted':('completed','read'),'inflight':('stopped','accepted'),
                      'timeout':('paused','unknown'),'restart':('paused','unknown')}.get(mode,('stopped','blocked'))
            assert (r['state'],o['state'])==expected,(mode,r,o)
            print('PG',mode,expected,flush=True)

if __name__=='__main__':
    upgrade()
    dedicated()
    restore_transfer()
    with isolated():
        policy()
    for mode in ('accepted','reply','optout','kill','inflight','timeout','restart'):
        with isolated():
            verify(mode)
