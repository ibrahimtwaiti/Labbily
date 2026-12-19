from concurrent.futures import ThreadPoolExecutor
import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException
import test_acceptance as base
from test_zernio_events import attach
from labbily import zernio, zernio_usage as usage
from labbily.db import now, transaction, one, uid, local_pg_url, release_connection
from labbily.identity import create_account


def fixture(db,actor):
    zernio.configure(db,actor,True)
    return zernio.binding(db,actor,attach(db,actor,uid(),'x'))


class Usage(unittest.TestCase):
    tearDown=base.Acceptance.tearDown
    login=base.Acceptance.login
    actor=dict(id='admin-a',tenant_id='a',role='admin',provider_delegated=True)

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.login()
        with transaction() as db:
            self.bound=fixture(db,self.actor)
        self.month=usage.period()

    def test_price_boundaries(self):
        for n,price in [(0,0),(2,0),(3,6),(10,48),(11,51),(100,318),(101,319)]:
            self.assertEqual(usage.estimate(n,0)['accounts'],price*usage.USD)
        for n,price in [(0,0),(10000,0),(10001,100),(30000,2000000)]:
            self.assertEqual(usage.estimate(3,n)['outbound'],price)
        self.assertEqual(usage.estimate(1,0,[3000000])['numbers'],3000000)
        self.assertIsNone(usage.estimate(3,0)['meta'])
        with self.assertRaises(HTTPException):
            usage.estimate(0,1,[1])

    def test_conservative_reservation_and_reconciliation(self):
        with transaction() as db:
            for meter,units,error in [('dm_read',1,'budget_exhausted'),('public_reply',1,'price_unknown'),('dm_read',None,'price_unknown')]:
                with self.assertRaises(HTTPException) as err:
                    usage.reserve(db,self.bound,meter,'first',units)
                self.assertEqual(err.exception.detail,error)
            db.execute("INSERT INTO channel_cost_limits VALUES('a',?,1300000,0)",(self.month,))
            self.assertTrue(usage.reserve(db,self.bound,'dm_read','read',100))
            self.assertFalse(usage.reserve(db,self.bound,'dm_read','read',100))
            self.assertEqual(usage.budget(db,'a',self.month)['alert'],50)
            usage.reserve(db,self.bound,'dm_reply','write',20)
            usage.settle(db,'a','read',1000000)
            self.assertFalse(usage.settle(db,'a','read',1000000))
            usage.settle(db,'a','write')
            cost=usage.budget(db,'a',self.month)
            self.assertEqual((cost['alert'],cost['held_or_confirmed']),(100,1300000))
            with self.assertRaises(HTTPException):
                usage.reserve(db,self.bound,'dm_read','more',1)
            with self.assertRaises(HTTPException):
                usage.settle(db,'b','write',0)
        response=self.client.get('/api/v2/zernio/usage').json()
        self.assertEqual(sum(i['estimate'] or 0 for i in response['meters']),1300000)
        self.assertTrue(next(i for i in response['meters'] if i['resource']=='dm_reply')['delayed'])
        path='/api/admin/workspaces/a/zernio/reconcile'
        data={'month':self.month,'fixture_total_micros':1100000}
        self.assertEqual(self.client.post(path,json=data).status_code,403)
        self.login('provider')
        self.assertEqual(self.client.post(path,json=data).json()['unattributed'],100000)
        with transaction() as db:
            usage.settle(db,'a','write',released=True)
            usage.reserve(db,self.bound,'dm_read','new',4)
            self.assertEqual(usage.budget(db,'a',self.month)['alert'],80)
            db.execute('UPDATE channel_cost_limits SET suspended=1')
            with self.assertRaises(HTTPException) as err:
                usage.reserve(db,self.bound,'dm_read','another',1)
            self.assertEqual(err.exception.detail,'billing_block')

    def test_scope_and_unknown(self):
        with transaction() as db:
            other=fixture(db,self.actor)
            usage.reserve(db,other,'public_reply','p',1,fixture=True)
            usage.reserve(db,other,'dm_read','d',None,fixture=True)
        def report(aid):
            response=self.client.get('/api/v2/zernio/usage',params={'account':aid})
            return {m['resource']:m for m in response.json()['meters']}
        self.assertEqual(report(self.bound['account_id'])['dm_read']['estimate'],0)
        self.assertIsNone(report(other['account_id'])['public_reply']['estimate'])
        self.assertIsNone(report(other['account_id'])['dm_read']['units'])
        self.assertEqual(self.client.get('/api/v2/zernio/usage?month=2026-13').status_code,422)
        self.login('admin-b')
        with transaction() as db:
            fixture(db,dict(self.actor,id='admin-b',tenant_id='b'))
        self.assertEqual(self.client.get('/api/v2/zernio/usage?account='+other['account_id']).status_code,404)
        self.assertEqual(sum(m['calls'] for m in report('').values()),0)


@unittest.skipUnless(os.getenv('LABBILY_TEST_DATABASE_URL'),'Disposable PostgreSQL only')
class ConcurrentUsage(unittest.TestCase):
    def test_simultaneous_resources(self):
        url=local_pg_url(os.environ['LABBILY_TEST_DATABASE_URL'])
        tid=uid()
        actor=dict(id=uid(),tenant_id=tid,role='admin',provider_delegated=True)
        with patch.dict(os.environ,DATABASE_URL=url,LABBILY_LOCAL_ONLY='1'):
            with transaction() as db:
                db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tid,'Fixture',now()))
                create_account(db,actor['id'],tid,tid+'@example.test','Fixture','disabled','admin',now())
                bound=fixture(db,actor)
                db.execute('INSERT INTO channel_cost_limits VALUES(?,?,15000,0)',(tid,usage.period()))
            def attempt(i):
                try:
                    with transaction() as db:
                        return usage.reserve(db,bound,'dm_read' if i%2 else 'dm_reply',str(i),1)
                except HTTPException as exc:
                    self.assertEqual(exc.detail,'budget_exhausted')
                    return False
                finally:
                    release_connection()
            with ThreadPoolExecutor(6) as pool:
                self.assertEqual(sum(pool.map(attempt,range(12))),1)
            with transaction() as db:
                self.assertIn(usage.exposure(db,tid,usage.period()),(10000,15000))
                self.assertEqual(one(db,'SELECT count(*) AS n FROM channel_usage WHERE tenant_id=?',(tid,))['n'],1)
