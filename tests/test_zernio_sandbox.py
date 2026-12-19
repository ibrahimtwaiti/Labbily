from datetime import datetime, timezone
import os
import secrets
import time
import unittest
from unittest.mock import patch
import httpx
import test_acceptance as base
from test_zernio_events import attach, sample, submit
from labbily import service, zernio, zernio_sandbox as sandbox
from labbily.db import one, transaction, uid


class Sandbox(unittest.TestCase):
    tearDown=base.Acceptance.tearDown
    login=base.Acceptance.login

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.login()
        actor=dict(tenant_id='a',role='admin',id='admin-a',provider_delegated=True)
        with transaction() as db:
            zernio.configure(db,actor,True)
            self.aid=attach(db,actor,'wa','whatsapp')
            self.second=attach(db,actor,'wa-2','whatsapp')
        self.url='/api/v2/zernio/sandbox/'
        self.assertEqual(self.start(self.aid).json()['state'],'pending')
        self.assertEqual(self.start(self.second).status_code,409)
        event=sample('inbound','whatsapp','wa')
        event['message']['sender']['id']=sandbox.PHONE
        event['message']['sentAt']=datetime.now(timezone.utc).isoformat()
        submit(event,secrets.token_hex())
        self.assertTrue(service.process_event())
        self.assertEqual(self.start(self.aid).json()['state'],'active')
        with transaction() as db:
            self.ticket=one(db,'SELECT * FROM service_tickets')
        self.path='/api/v2/tickets/'+self.ticket['id']

    def start(self,aid):
        return self.client.post(self.url+aid,json={'consent':True})

    def send(self,key=None,**extra):
        return self.client.post(self.path+'/messages',headers={'Idempotency-Key':key or uid()},
            json={'direction':'out','version':self.ticket['version'],'body':'Fixture',**extra})

    def outcome(self):
        with transaction() as db:
            return one(db,'SELECT * FROM service_outbox')

    def test_reservation_and_ambiguous_timeout(self):
        key=uid()
        r=self.send(key)
        self.assertEqual(r.status_code,201,r.text)
        self.assertEqual(r.json()['id'],self.send(key).json()['id'])
        with transaction() as db:
            self.assertEqual(one(db,"SELECT used FROM service_usage_counters WHERE metric='sandbox_run'")['used'],1)
        with patch.object(sandbox,'mock_api',side_effect=httpx.ReadTimeout('fixture')) as fake:
            self.assertTrue(service.send_outbox())
            self.assertFalse(service.send_outbox())
            fake.assert_called_once()
        self.assertEqual(self.outcome()['state'],'unknown')
        result=self.client.get(self.path).json()
        self.assertEqual(result['sandbox']['state'],'active')
        self.assertEqual(result['messages'][-1]['body'],'Fixture')
        self.assertEqual(result['messages'][-1]['status'],'unknown')
        self.ticket['version']=result['version']
        self.assertEqual(self.send().json()['detail'],'reconcile_before_retry')

    def test_buttons_and_accepted_not_delivered(self):
        r=self.send(kind='interactive',interactive={'type':'button','body':'Choose','buttons':[{'title':'Yes'}]})
        self.assertEqual(r.status_code,201,r.text)
        with patch.object(sandbox,'mock_api',wraps=sandbox.mock_api) as send:
            self.assertTrue(service.send_outbox())
            send.assert_called_once_with('POST','/v1/inbox/conversations/thread/messages',
                {'accountId':'wa','message':'Choose','buttons':[{'title':'Yes','payload':'b1'}]})
        self.assertEqual(self.outcome()['state'],'accepted')

    def test_revocation_expiry_and_quota(self):
        with transaction() as db:
            for i in range(10):
                sandbox.reserve(db,'a','run','sandbox_run',10)
            with self.assertRaises(sandbox.HTTPException):
                sandbox.reserve(db,'a','run','sandbox_run',10)
            sandbox.reserve(db,'a',str(int(time.time())//86400),'sandbox_day',50)
            db.execute("UPDATE service_usage_counters SET used=50 WHERE metric='sandbox_day'")
        self.assertEqual(self.send().status_code,429)
        with transaction() as db:
            db.execute("UPDATE service_usage_counters SET used=0 WHERE metric='sandbox_day'")
            db.execute("INSERT INTO service_consents VALUES(?,?,?,'sandbox_reply','fixture',1,2)",
                       (uid(),'a',self.ticket['identity_id']))
        self.assertEqual(self.send().json()['detail'],'sandbox_consent_revoked')
        with transaction() as db:
            db.execute("UPDATE channel_sandbox SET expires_at=1")
        self.assertEqual(self.send().json()['detail'],'sandbox_inactive')
        self.assertIsNone(self.outcome())

    def test_window_and_fence(self):
        with transaction() as db:
            db.execute("UPDATE service_tickets SET last_customer_at=1")
        self.assertEqual(self.send().status_code,409)
        with transaction() as db:
            db.execute("UPDATE service_tickets SET last_customer_at=?",(int(time.time()),))
        self.assertEqual(self.send().status_code,201)
        with transaction() as db:
            db.execute('UPDATE channel_profiles SET revision=revision+1')
        with patch.object(sandbox,'mock_api') as transport:
            self.assertTrue(service.send_outbox())
            transport.assert_not_called()
        self.assertEqual(self.outcome()['state'],'blocked')


def refusal(code,expected):
    def run(self):
        self.assertEqual(self.send().status_code,201)
        with patch.object(sandbox,'mock_api',return_value=httpx.Response(code,headers={'Retry-After':'61'})) as mock:
            self.assertTrue(service.send_outbox())
            mock.assert_called_once()
        outcome=self.outcome()
        self.assertEqual(outcome['state'],expected)
        if code==429:
            self.assertGreaterEqual(outcome['next_attempt'],int(time.time())+59)
    return run


for code,outcome in [(401,'blocked'),(402,'blocked'),(403,'blocked'),(429,'retry'),(503,'unknown')]:
    setattr(Sandbox,'test_http_'+str(code),refusal(code,outcome))
