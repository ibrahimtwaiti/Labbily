from dataclasses import replace
import os
import unittest
from unittest.mock import patch
from fastapi import HTTPException
import test_acceptance as base
from labbily import zernio_connect as connect
from labbily.db import one,transaction


class Connect(unittest.TestCase):
    login = base.Acceptance.login
    tearDown = base.Acceptance.tearDown
    root = '/api/v2/zernio/'

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.login('provider')
        for tid in ('a','b'):
            self.assertEqual(self.client.put(f'/api/admin/workspaces/{tid}/zernio',json={'enabled':True}).status_code,200)
        self.login()

    def start(self, **data):
        response=self.client.post(self.root+'start',json={'channel':'x',**data})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['return_path'],'/app/channels')
        return response.json()['state']

    def finish(self, state, decision='allow', **data):
        return self.client.post(self.root+'complete',json={'state':state,'decision':decision,**data})

    def test_csrf_replay_spoof_expiry_and_session(self):
        for data in ({'channel':'billing'},{'channel':'x','profileId':'other'},{'channel':'x','redirect':'https://example.invalid'}):
            self.assertEqual(self.client.post(self.root+'start',json=data).status_code,422)
        state=self.start()
        self.assertEqual(self.finish(state,account='spoof').status_code,422)
        csrf=self.client.headers.pop('X-CSRF-Token')
        self.assertEqual(self.finish(state).status_code,403)
        self.client.headers['X-CSRF-Token']=csrf
        self.assertEqual(self.finish(state,'deny').json()['reason'],'oauth_denied')
        self.assertEqual(self.finish(state).status_code,403)
        state=self.start()
        with transaction() as db:
            db.execute('UPDATE meta_data_sessions SET expires_at=0 WHERE kind=?',(connect.KIND,))
        self.assertEqual(self.finish(state).status_code,403)
        state=self.start()
        self.login('admin-b')
        self.assertEqual(self.finish(state).status_code,403)
        self.login()
        self.assertEqual(self.finish(state).status_code,403)
        self.assertEqual(self.client.get('/api/v2/accounts').json()['simulation']['linked'],[])

    def test_revocation_and_replacement_fence(self):
        state=self.start()
        aid=self.finish(state).json()['account']
        self.assertEqual(self.finish(state).status_code,403)
        self.assertEqual(self.finish(self.start()).status_code,409)
        url=self.root+'accounts/'+aid+'/'
        self.assertEqual(self.client.post(url+'health',json={}).json()['status'],'active')
        stale=self.start(account=aid)
        self.assertEqual(self.client.post(url+'disconnect',json={}).json()['status'],'revoked')
        self.assertEqual(self.finish(stale).status_code,409)
        observe=connect.observe
        with patch.object(connect,'observe',side_effect=lambda p,c:replace(observe(p,c),external='different')):
            self.assertEqual(self.finish(self.start(account=aid)).status_code,409)
        self.assertEqual(self.client.post(url+'health',json={}).json()['status'],'revoked')
        self.assertEqual(self.finish(self.start(account=aid)).json()['account'],aid)
        with patch.object(connect,'observe',side_effect=lambda p,c:replace(observe(p,c),permissions=frozenset())):
            self.assertEqual(self.client.post(url+'health',json={}).json()['status'],'expired')
        self.login('admin-b')
        self.assertEqual(self.client.post(url+'disconnect',json={}).status_code,404)

    def test_billing_and_profile_mismatch_consume_attempt(self):
        for reason in ('insufficient_balance','twitter_passthrough'):
            state=self.start()
            with patch.object(connect,'observe',side_effect=HTTPException(402,reason)):
                self.assertEqual(self.finish(state).status_code,402)
            self.assertEqual(self.finish(state).status_code,403)
        observe=connect.observe
        with patch.object(connect,'observe',side_effect=lambda p,c:replace(observe(p,c),profile='different')):
            self.assertEqual(self.finish(self.start()).status_code,409)
        self.assertEqual(self.client.get('/api/v2/accounts').json()['simulation']['linked'],[])

    def test_retention_manifest_preserves_direct_and_claims(self):
        with transaction() as db:
            db.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at)
                          VALUES('direct','a','whatsapp','123','Direct','v27.0','verified','2026')""")
        aid=self.finish(self.start(channel='whatsapp')).json()['account']
        data={'confirm':'retain_history','number_owner':'customer'}
        path=self.root+'offboard'
        self.assertEqual(self.client.post(path,json={'delete':True}).status_code,422)
        self.assertEqual(self.client.post(path,json=data).status_code,409)
        self.client.post(self.root+'accounts/'+aid+'/disconnect',json={})
        state=self.start()
        result=self.client.post(path,json=data).json()
        self.assertEqual(result['profile_delete_impact'],[aid])
        self.assertFalse(result['delete'] or result['release'])
        self.assertEqual(self.finish(state).status_code,409)
        with transaction() as db:
            self.assertEqual(one(db,"SELECT state FROM service_accounts WHERE id='direct'")['state'],'verified')
            self.assertEqual(one(db,'SELECT status FROM channel_bindings WHERE account_id=?',(aid,))['status'],'revoked')
