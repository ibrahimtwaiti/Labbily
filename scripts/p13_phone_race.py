"""PG17 Coexistence replay and human takeover. Only disposable loopback fixtures."""
from concurrent.futures import ThreadPoolExecutor
import time
from unittest.mock import patch
from fastapi import Request

from scripts.p13_channel_load import isolated,seed,db,service
from labbily import zernio, zernio_phone as phone, zernio_events as events
from labbily import followups, followup_dispatch, zernio_sandbox


def race():
    actor=seed(1)
    actor.pop('provider_delegated')
    with db.transaction() as conn:
        p=phone.profile(conn,actor)
        aid=zernio.bind(conn,actor,zernio.Observation(p['workspace_id'],p['profile_id'],'wa','whatsapp',zernio.REGISTRY['whatsapp']))
        hour=time.gmtime().tm_hour
        conn.execute('UPDATE tenants SET timezone=?',('Etc/GMT%+d'%(hour-12) if hour!=12 else 'UTC',))
    request=Request(dict(type='http',headers=[(b'cookie',b'labbily_session=synthetic')]))
    state=phone.start(aid,phone.PhoneIntent(mode='coexistence'),request,actor)['state']
    row=phone.complete(aid,phone.PhoneResult(state=state,decision='allow',history=True),request,actor)
    grant=row['grant']
    phone.perform(aid,phone.PhoneAction(action='activate',grant=grant),actor)

    def submit(i):
        try:
            with db.transaction() as conn:
                b=zernio.binding(conn,actor,aid)
                live=phone.fixture(b,'inbound')
                if not i:
                    events.sync_page(conn,actor,aid,'dm',grant,'','done',[live])
                else:
                    events.enqueue(conn,b,events.normalize(live),'live'+str(i),int(time.time()))
        finally:
            db.release_connection()

    def drain(_):
        try:
            while service.process_event():
                pass
        finally:
            db.release_connection()
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(submit,range(6)))
        list(pool.map(drain,range(4)))
        with db.transaction() as conn:
            assert db.one(conn,'SELECT COUNT(*) n FROM service_messages')['n']==1
            assert db.one(conn,'SELECT COUNT(*) n FROM channel_items WHERE imported=0')['n']==1
            ticket=db.one(conn,'SELECT * FROM service_tickets')
            conn.execute("INSERT INTO service_consents VALUES(?,?,?,'followup_service','fixture',?,NULL)",
                         (db.uid(),'t0',ticket['identity_id'],int(time.time())))
        followups.settings(followups.FollowupSettings(enabled=True),actor)
        draft=followups.save(followups.FollowupDraft(account=aid,spec=dict(
            name='fixture',trigger='manual',steps=[dict(delay=60,text='Hello')])),actor)
        followups.publish(draft['id'],followups.FollowupPublish(revision=1,reviewed=True),actor)
        op=Request(dict(type='http',headers=[(b'idempotency-key',db.uid().encode())]))
        run=followups.manual(draft['id'],followups.FollowupManual(ticket=ticket['id']),op,actor)
        assert followup_dispatch.process_due(run['next_at'])
        with db.transaction() as conn:
            b=zernio.binding(conn,actor,aid)
            echo=events.normalize(phone.fixture(b,'echo','whatsapp_business_app'))
            for i in range(8):
                events.enqueue(conn,b,echo,'echo'+str(i),int(time.time()))
        list(pool.map(drain,range(4)))
        with patch.object(zernio_sandbox,'mock_api') as provider:
            assert service.send_outbox(run['next_at'])
            provider.assert_not_called()
        with db.transaction() as conn:
            assert db.one(conn,'SELECT COUNT(*) n FROM channel_items')['n']==2
            assert db.one(conn,'SELECT COUNT(*) n FROM service_messages')['n']==2
            assert db.one(conn,'SELECT state FROM followup_runs')['state']=='paused'
            assert db.one(conn,'SELECT state FROM followup_occurrences')['state']=='blocked'
            assert db.one(conn,"SELECT COUNT(*) n FROM service_events WHERE state!='processed'")['n']==0
    print('PG phone history/live race, echo replay, takeover and zero calls passed')


if __name__=='__main__':
    with isolated():
        race()
