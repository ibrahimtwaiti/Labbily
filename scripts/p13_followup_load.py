"""SF22. LABBILY_LOCAL_ONLY=1 python -m scripts.p13_followup_load [--quick].

Isolated PostgreSQL, signed local input, one scheduler and a serial simulated sender.
Advance the one-minute timer between batches, never during measured claims.
"""
from datetime import datetime,timezone
import hashlib
import hmac
import json
import secrets
import sys
import time
from unittest.mock import patch

from scripts.p13_channel_load import isolated,measured,seed,db,service,clock
from labbily import followups as domain, followup_dispatch as worker, zernio_events as events, zernio_social


def workload(quick):
    n,batches=(4,4) if quick else (100,250)
    width=min(n,20)
    seed(n)
    secret=secrets.token_hex()
    observed=set()
    accounts={}
    mock=zernio_social.mock_api
    def record(method,path,payload):
        key=payload['accountId'],path
        assert method=='POST' and key not in observed
        assert '/peer-'+key[0]+'-' in path
        observed.add(key)
        return mock(method,path,payload)

    utc=datetime.now(timezone.utc)
    zone='Etc/GMT%+d' % (utc.hour-12)
    if utc.hour==12:
        zone='UTC'
    with db.transaction() as conn:
        conn.execute('UPDATE tenants SET timezone=?',(zone,))
        for a in db.rows(conn,'SELECT * FROM service_accounts'):
            accounts[a['tenant_id']]=a
            tid=a['tenant_id']
            user=dict(id='admin'+tid,role='admin',tenant_id=tid)
            conn.execute('INSERT INTO followup_settings VALUES(?,1,50,1)',(tid,))
            spec=domain.FollowupSpec(name='fixture',trigger='manual',steps=[dict(delay=60,text='Check in')])
            conn.execute("""INSERT INTO followup_sequences
                (tenant_id,id,account_id,revision,published,draft,active_trigger,updated_at)
                VALUES(?,?,?,1,1,?,'manual',?)""",(tid,tid,a['id'],spec.model_dump_json(),int(time.time())))
            conn.execute('INSERT INTO followup_versions VALUES(?,?,?,1,?,?,?,?)',
                (tid,tid,a['id'],spec.model_dump_json(),domain.policy.binding_key(conn,a),user['id'],int(time.time())))
    peak=0
    poll=.05
    with patch.object(zernio_social,'mock_api',record),patch.object(service,'provider_request',side_effect=AssertionError), \
            measured('followups') as samples:
        for batch in range(batches):
            group=[]
            for j in range(width):
                index=batch*width+j
                tid='t'+str(index%n)
                peer='peer-'+tid+'-'+str(batch)
                mid='msg-'+str(index)
                stamp=db.now()
                message=dict(platform='facebook',direction='incoming',platformMessageId=mid,id=mid,text='Hello',
                             sender=dict(id=peer),conversationId=peer,sentAt=stamp)
                raw=json.dumps(dict(id=mid,event='message.received',timestamp=stamp,message=message,
                    account=dict(id=tid,platform='facebook'),conversation=dict(id=peer))).encode()
                start=clock()
                events.accept(raw,hmac.new(secret.encode(),raw,hashlib.sha256).hexdigest(),mid,secret)
                assert service.process_event()
                samples['incoming'].append(clock()-start)
                group.append((tid,mid,(batch*width//n+j)%2))
            with db.transaction() as conn:
                anchor=int(time.time())
                for tid,mid,cancel in group:
                    ticket=db.one(conn,"""SELECT t.* FROM service_tickets t JOIN service_messages m
                        ON m.ticket_id=t.id AND m.tenant_id=t.tenant_id WHERE m.provider_id=? AND m.tenant_id=?""",(mid,tid))
                    peer=db.one(conn,'SELECT * FROM service_identities WHERE id=?',(ticket['identity_id'],))
                    assert peer['account_id']==accounts[tid]['id']
                    conn.execute("INSERT INTO service_consents VALUES(?,?,?,'followup_service','fixture',?,NULL)",
                                 (db.uid(),tid,peer['id'],anchor))
                    seq=db.one(conn,'SELECT * FROM followup_sequences WHERE tenant_id=?',(tid,))
                    item=domain.enroll(conn,seq,ticket,peer,'manual',mid,anchor,anchor)
                    assert item.get('next_at')==anchor+60,item
                    if cancel:
                        domain.stop(conn,tid,'CANCELLED',run=item['id'])
            due=anchor+60
            peak=max(peak,width//2)
            start=clock()
            time.sleep(.6 if batch==batches//2 else poll)
            for _ in range(width//2):
                assert worker.process_due(due+int(clock()-start))
                samples['due_to_committed_claim'].append(clock()-start)
            assert not worker.process_due(due+int(clock()-start))
            for _ in range(width//2):
                before=clock()
                assert service.send_outbox(due+int(before-start))
                samples['simulated_dispatch'].append(clock()-before)
            assert not service.send_outbox(due+int(clock()-start))
            samples['drain'].append(clock()-start)
    count=width*batches
    assert len(observed)==count//2
    with db.transaction() as conn:
        for table,condition,expected in [
            ('followup_runs',"state='completed'",count//2),('followup_runs',"reason='CANCELLED'",count//2),
            ('followup_occurrences',"state='accepted'",count//2),('service_events',"state='processed'",count),
            ('service_messages',"direction='in'",count),('service_messages',"direction='out'",count//2),
            ('followup_runs',"state='active'",0)]:
            assert db.one(conn,'SELECT COUNT(*) n FROM '+table+' WHERE '+condition)['n']==expected,table
        cells=db.rows(conn,"""SELECT r.tenant_id,COUNT(*) n FROM followup_runs r JOIN followup_occurrences o
            ON o.tenant_id=r.tenant_id AND o.run_id=r.id JOIN service_messages m ON m.tenant_id=r.tenant_id
            AND m.account_id=r.account_id AND m.ticket_id=r.ticket_id AND m.id=o.message_id
            JOIN report_dispatch d ON m.tenant_id=d.tenant_id AND d.message_id=m.id AND d.origin='followup'
            GROUP BY r.tenant_id""")
        assert len(cells)==n and all(x['n']==count//(2*n) for x in cells)
    print(json.dumps(dict(tenants=n,inbound=count,cancelled=count//2,accepted=count//2,peak_due=peak,
                          poll_seconds=poll,duplicates=0,leaks=0,remaining=0)))
    assert samples['due_to_committed_claim'][int(.95*count/2)-1]<=max(5,2*poll)
    assert max(samples['drain'])<30


def race():
    """Separate tenant locks, one shared slot. Gate the second claimant before creating a message."""
    from concurrent.futures import ThreadPoolExecutor
    import threading
    from fastapi import HTTPException
    from labbily.followup_insights import aggregate,FollowupRange
    from labbily.saas import lock_tenant
    from labbily import followup_policy
    seed(2)
    cases=[]
    for index in range(2):
        tid='t'+str(index)
        actor=dict(id='admin'+tid,role='admin',tenant_id=tid)
        with db.transaction() as conn:
            aid=db.one(conn,'SELECT id FROM service_accounts WHERE tenant_id=?',(tid,))['id']
        zernio_social.sample_conversation(aid,actor)
        assert service.process_event()
        domain.settings(domain.FollowupSettings(enabled=True),actor)
        draft=domain.save(domain.FollowupDraft(account=aid,spec=dict(
            name='check',trigger='manual',steps=[dict(delay=60,text='Check')])),actor)
        domain.publish(draft['id'],domain.FollowupPublish(revision=1,reviewed=True),actor)
        with db.transaction() as conn:
            stamp=int(time.time())
            ticket=db.one(conn,'SELECT * FROM service_tickets WHERE tenant_id=?',(tid,))
            peer=db.one(conn,'SELECT * FROM service_identities WHERE tenant_id=?',(tid,))
            conn.execute("INSERT INTO service_consents VALUES(?,?,?,'followup_service','fixture',?,NULL)",
                         (db.uid(),tid,peer['id'],stamp))
            seq=db.one(conn,'SELECT * FROM followup_sequences WHERE tenant_id=?',(tid,))
            domain.enroll(conn,seq,ticket,peer,'manual',db.uid(),stamp,stamp)
            cases.append((actor,db.one(conn,'SELECT * FROM followup_runs WHERE tenant_id=?',(tid,))))
    barrier=threading.Barrier(2)
    def attempt(pair):
        actor,run=pair
        try:
            with db.transaction() as conn:
                lock_tenant(conn,actor['tenant_id'])
                barrier.wait(10)
                worker.queue(conn,run,run['due_at'])
            return 'queued'
        except HTTPException as exc:
            return exc.detail
        finally:
            db.release_connection()
    with patch.object(followup_policy,'GLOBAL_DAILY_LIMIT',1),ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(attempt,cases))==['BUDGET_EXCEEDED','queued']
    with db.transaction() as conn:
        reports=[aggregate(conn,actor,FollowupRange(),run['due_at']) for actor,run in cases]
        assert [r['totals']['enrolled'] for r in reports]==[1,1]
        assert sum(r['totals']['reserved'] for r in reports)==1
    for actor,_ in cases:
        domain.settings(domain.FollowupSettings(enabled=False),actor)
    with patch.object(zernio_social,'mock_api') as adapter:
        for _,run in cases:
            service.send_outbox(run['due_at']+1)
        adapter.assert_not_called()
    with db.transaction() as conn:
        assert not db.one(conn,"SELECT id FROM followup_runs WHERE state='active'")
        assert db.one(conn,"SELECT state FROM followup_occurrences")['state']=='blocked'
    print('SF21/23 concurrent reservation, report isolation and pending rollback passed',flush=True)


if __name__=='__main__':
    with isolated():
        race()
    with isolated():
        workload('--quick' in sys.argv)
