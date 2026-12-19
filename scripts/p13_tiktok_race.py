"""Race the last TikTok reply in a disposable loopback PostgreSQL database."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from fastapi import HTTPException, Request

from scripts.p13_channel_load import isolated,seed,db,service
from labbily import zernio,zernio_social as social,service_api


def race():
    actor=seed(1)
    actor.pop('provider_delegated')
    with db.transaction() as conn:
        profile=db.one(conn,'SELECT profile_id FROM channel_profiles')
        aid=zernio.bind(conn,actor,zernio.Observation('simulation',profile['profile_id'],'tt','tiktok',
                                                    zernio.REGISTRY['tiktok']))
    social.sample_conversation(aid,actor)
    assert service.process_event()
    barrier=Barrier(4,timeout=15)

    def send(concurrent):
        try:
            with db.transaction() as conn:
                ticket=db.one(conn,'SELECT id,version FROM service_tickets')
            if concurrent:
                barrier.wait()
            request=Request(dict(type='http',headers=[(b'idempotency-key',db.uid().encode())]))
            service_api.enqueue(ticket['id'],dict(body='Local',direction='out',version=ticket['version']),request,actor)
            return 'queued'
        except HTTPException as exc:
            assert exc.status_code==409,exc
            return exc.detail
        finally:
            db.release_connection()

    for _ in range(9):
        assert send(False)=='queued'
    with ThreadPoolExecutor(4) as pool:
        results=list(pool.map(send,[True]*4))
    assert results.count('queued')==1,results
    assert send(False)=='tiktok_capacity'
    with patch.object(social,'mock_api',wraps=social.mock_api) as adapter:
        while service.send_outbox():
            pass
        assert adapter.call_count==10,adapter.call_count
    with db.transaction() as conn:
        assert db.one(conn,"SELECT COUNT(*) n FROM channel_usage WHERE resource='tiktok_reply'")['n']==10
        assert db.one(conn,"SELECT COUNT(*) n FROM service_messages WHERE status='accepted'")['n']==10
    print('PG TikTok: four contenders, one final slot, ten accepted, no excess calls')


if __name__=='__main__':
    with isolated():
        race()
