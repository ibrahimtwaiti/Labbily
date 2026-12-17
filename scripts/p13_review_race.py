"""Competing confirmations on the same local review and provider grant."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from fastapi import HTTPException

from scripts.p13_channel_load import isolated,seed,db
from labbily import zernio,zernio_reviews as reviews,zernio_connect as connect


def race():
    actor=seed(1)
    actor.pop('provider_delegated')
    with db.transaction() as conn:
        base=connect.observe(connect.profile(conn,actor),'googlebusiness')
        observed,loc=reviews.verify(base,'north')
        aid=zernio.bind(conn,actor,observed)
        conn.execute("INSERT INTO channel_locations VALUES(?,?,?,'north')",('t0',aid,loc))
    for _ in range(2):
        page=reviews.listing(aid,0,actor)
        reviews.sync(aid,dict(page_token=page['page_token'],grant=1),actor)
    barrier=Barrier(3,timeout=20)

    def confirm(index):
        try:
            params=dict(grant=1,location='north',version=1,operation='reply',message='Local '+str(index))
            token=reviews.action(aid,'a',params,actor)['confirmation']
            barrier.wait()
            return reviews.action(aid,'a',dict(params,confirmation=token,confirm_public=True),actor)['state']
        except HTTPException as err:
            assert err.status_code==409
            return err.detail
        finally:
            db.release_connection()
    with patch.object(reviews,'mock_write',wraps=reviews.mock_write) as adapter,ThreadPoolExecutor(3) as pool:
        results=list(pool.map(confirm,range(3)))
        assert sorted(results)==['accepted','refresh_location','refresh_location'],results
        assert adapter.call_count==1
    page=reviews.listing(aid,0,actor)
    assert page['metrics']['total']==2 and page['metrics']['replied']==1
    print('PG review race: three previews, one confirmed, two stale and one simulated call')


if __name__=='__main__':
    with isolated():
        race()
