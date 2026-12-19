import os
import time
import unittest
from unittest.mock import patch

import test_acceptance as base
from test_zernio_events import attach,submit
from labbily import service,zernio,zernio_phone as phone,zernio_events as events,zernio_sandbox
from labbily.db import one,transaction,uid
from fastapi import HTTPException


class Phone(unittest.TestCase):
    login=base.Acceptance.login
    tearDown=base.Acceptance.tearDown
    actor=dict(id='admin-a',role='admin',tenant_id='a')

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.login()
        with transaction() as db:
            zernio.configure(db,dict(self.actor,provider_delegated=True),True)
            self.aid=attach(db,self.actor,'external','whatsapp')
        self.path='/api/v2/zernio/phone/'+self.aid

    def begin(self,mode='coexistence'):
        start=self.client.post(self.path+'/start',json={'mode':mode})
        start.raise_for_status()
        return start.json()['state']

    def action(self,key,**kw):
        return self.client.post(self.path+'/action',json=dict(grant=self.grant,action=key,**kw))

    def activate(self,history=False,mode='coexistence'):
        result=self.client.post(self.path+'/complete',json=dict(state=self.begin(mode),decision='allow',history=history))
        result.raise_for_status()
        self.assertFalse(result.json()['active'])
        self.grant=result.json()['grant']
        self.assertTrue(self.action('activate').json()['active'])

    def send_event(self,key,source=''):
        with transaction() as db:
            data=phone.fixture(zernio.binding(db,self.actor,self.aid),key,source)
        data['id']=uid()
        submit(data,'fixture')
        self.assertTrue(service.process_event())

    def test_single_use_server_proof_expiry_and_isolation(self):
        state=self.begin()
        path=self.path+'/complete'
        result=dict(state=state,decision='allow')
        self.assertEqual(self.client.post(path,json=dict(result,waba='mine')).status_code,422)
        with transaction() as db:
            db.execute('UPDATE meta_data_sessions SET expires_at=0')
        self.assertEqual(self.client.post(path,json=result).status_code,403)
        state=self.begin()
        self.assertFalse(self.client.post(path,json=dict(state=state,decision='deny')).json()['connected'])
        self.assertEqual(self.client.post(path,json=dict(state=state,decision='allow')).status_code,403)
        original=phone.observed
        for wrong in [dict(owner='other'),dict(number='other'),dict(registered=False),dict(business_app_eligible=False)]:
            state=self.begin()
            with patch.object(phone,'observed',side_effect=lambda *a:dict(original(*a),**wrong)):
                self.assertEqual(self.client.post(path,json=dict(state=state,decision='allow')).status_code,409)
        self.assertIsNone(self.client.get(self.path).json()['mode'])
        state=self.begin()
        self.login('admin-b')
        with transaction() as db:
            zernio.configure(db,dict(id='admin-b',tenant_id='b',role='admin',provider_delegated=True),True)
        self.assertEqual(self.client.post(path,json=dict(state=state,decision='allow')).status_code,403)
        self.assertEqual(self.client.get(self.path).status_code,404)
        self.login('sales-a')
        self.assertEqual(self.client.get(self.path).status_code,403)

    def test_import_bounded_overlap_and_decline(self):
        self.activate(True)
        self.action('history').raise_for_status()
        self.assertEqual(self.action('history').status_code,409)
        self.action('history',cursor='page2').raise_for_status()
        while service.process_event():
            pass
        result=self.client.get(self.path).json()
        self.assertEqual((result['messages'],result['contacts'],result['history']),(2,1,'partial'))
        with transaction() as db:
            for table in ['service_tickets','service_messages','followup_runs','agent_jobs','service_outbox']:
                self.assertFalse(one(db,'SELECT * FROM '+table))
        with transaction() as db:
            delayed=phone.fixture(zernio.binding(db,self.actor,self.aid),'prior-done',days=2)
        delayed['id']=uid()
        submit(delayed,'fixture')
        self.assertTrue(service.process_event())
        with transaction() as db:
            self.assertFalse(one(db,'SELECT 1 FROM service_messages'))
        self.send_event('prior-page2')
        self.send_event('prior-page2')
        with transaction() as db:
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM service_messages')['n'],1)
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM channel_items')['n'],2)
        self.action('decline').raise_for_status()
        self.assertEqual(self.action('history').status_code,409)

    def test_phone_fences_queued_and_requires_explicit_resumption(self):
        self.activate()
        self.send_event('new')
        with transaction() as db:
            t=one(db,'SELECT * FROM service_tickets')
        url='/api/v2/tickets/'+t['id']+'/messages'
        def send():
            version=self.client.get(url[:-9]).json()['version']
            return self.client.post(url,headers={'Idempotency-Key':uid()},
                                    json=dict(direction='out',version=version,body='Hello'))
        send().raise_for_status()
        self.send_event('echo','cloud_api')
        self.send_event('phone','whatsapp_business_app')
        self.send_event('phone','whatsapp_business_app')
        with patch.object(zernio_sandbox,'mock_api') as adapter:
            self.assertTrue(service.send_outbox())
            adapter.assert_not_called()
        self.assertEqual(send().status_code,409)
        with transaction() as db:
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM channel_items')['n'],3)
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM service_messages')['n'],2)
            c=one(db,'SELECT * FROM channel_control')
            self.assertEqual(c['owner'],'other')
        self.action('resume',thread=c['thread_id'],changed_at=c['changed_at']).raise_for_status()
        self.assertEqual(self.action('resume',thread=c['thread_id'],changed_at=c['changed_at']).status_code,409)
        send().raise_for_status()
        self.assertTrue(service.send_outbox())
        with transaction() as db:
            self.assertEqual(one(db,"SELECT COUNT(*) n FROM followup_occurrences")['n'],0)
            self.assertEqual(one(db,"SELECT COUNT(*) n FROM service_usage_counters WHERE metric='phone_second'")['n'],1)

    def test_valid_token_disconnected_phone_and_rebind(self):
        self.activate()
        self.assertEqual(self.action('history').status_code,409)
        self.send_event('incoming')
        self.send_event('agent','meta_business_agent')
        self.send_event('unknown','future')
        self.assertIn('unknown',[r['send_origin'] for r in self.client.get(self.path).json()['sources']])
        result=self.action('disconnect').json()
        self.assertEqual(result['health'],'phone_disconnected')
        self.assertFalse(result['active'])
        self.assertEqual(self.action('check').status_code,409)
        self.activate()
        self.assertEqual(self.client.post(self.path+'/start',json=dict(mode='cloud')).status_code,409)
        with transaction() as db:
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM channel_phone_links')['n'],1)
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM channel_items')['n'],3)
        self.action('rollback').raise_for_status()
        self.assertFalse(self.client.get(self.path).json()['active'])

    def test_cloud_has_no_phone_actions_or_groups_and_stale_health_is_closed(self):
        self.activate(mode='cloud')
        self.assertEqual(self.action('phone_reply').status_code,409)
        with transaction() as db:
            db.execute('UPDATE channel_phone_links SET checked_at=1')
            data=phone.fixture(zernio.binding(db,self.actor,self.aid),'m')
        for key in ['group','call']:
            data['conversation']['type']=key
            with self.assertRaises(ValueError):
                events.normalize(data)
        self.assertFalse(self.client.get(self.path).json()['active'])
        self.assertTrue(self.action('check').json()['active'])
        with transaction() as db:
            for _ in range(20):
                zernio_sandbox.reserve(db,'a','slot','phone_second',20)
            with self.assertRaises(HTTPException):
                zernio_sandbox.reserve(db,'a','slot','phone_second',20)
