import json
import secrets
import os
import time
import unittest
from unittest.mock import Mock
import httpx
from fastapi import HTTPException

import test_acceptance as base
from test_campaign_delivery import CampaignDelivery as _Campaign
from test_zernio_events import attach, sample, submit
from labbily import service, zernio_events, zernio, zernio_business as business
from labbily.db import transaction, one

class Business(unittest.TestCase):
    tearDown=base.Acceptance.tearDown
    login=base.Acceptance.login
    contact=_Campaign.contact
    actor=dict(id='admin-a',role='admin',tenant_id='a')

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.login()
        with transaction() as db:
            zernio.configure(db,dict(self.actor,provider_delegated=True),True)
            self.aid=attach(db,self.actor,'own-number','whatsapp')
        self.contact('Fixture',account=self.aid)
        self.contact('Blocked',account=self.aid,blocked=1)
        self.contact('Opted out',account=self.aid,consent=0)
        clock=int(time.time())
        with transaction() as db:
            iid=one(db,"SELECT id FROM service_identities WHERE name='Fixture'")['id']
            db.execute("""INSERT INTO service_tickets(id,tenant_id,identity_id,last_customer_at,created_at,updated_at)
                       VALUES('ticket','a',?,?,?,?)""",(iid,clock,clock,clock))
            db.execute("""INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at)
                       VALUES('t1','a',?,'updates','en','APPROVED',?,?)""",
                       (self.aid,json.dumps([{'type':'BODY','text':'Hi {{1}}'}]),clock))

    def test_verified_ownership_modes(self):
        with transaction() as db:
            p=business.profile(db,self.actor)
            proof=dict(profile=p['profile_id'],owner='a',waba='synthetic',eligible=True)
            for wrong in [None,dict(proof,owner='b'),proof]:
                with self.assertRaises(HTTPException):
                    business.signup(db,self.actor,'coexistence',wrong)
            for mode in ['cloud','coexistence']:
                intent=business.signup(db,self.actor,mode,dict(proof,business_app_eligible=True))
                self.assertFalse(intent['external_allowed'] or intent['number_release'])

    def test_stale_preview_cannot_submit(self):
        with transaction() as db:
            args=(db,self.actor,self.aid,'ticket','t1',['Fixture'])
            self.assertEqual(business.catalog(db,self.actor,self.aid)[0]['language'],'en')
            preview=business.preview(*args)
            self.assertEqual(preview['preview'],'Hi Fixture')
            db.execute('UPDATE service_tickets SET last_customer_at=1')
            with self.assertRaises(HTTPException):
                business.preview(*args,previous=preview['revision'])
            db.execute("UPDATE service_templates SET status='PAUSED'")
            with self.assertRaises(HTTPException):
                business.preview(*args)
            db.execute("UPDATE service_templates SET status='APPROVED'")
            db.execute("UPDATE service_consents SET revoked_at=1")
            with self.assertRaises(HTTPException):
                business.preview(*args)
            self.assertFalse(one(db,'SELECT id FROM service_outbox'))

    def test_campaign_preflight_cost_and_no_delivery(self):
        seg=self.client.post('/api/v2/crm/segments',json={'name':'All','filters':{}}).json()['id']
        cid=self.client.post('/api/v2/campaigns',json={'name':'Mock','channel':'whatsapp','segment_id':seg,'body':'Preview'}).json()['id']
        prefix='/api/v2/zernio/whatsapp/'+self.aid
        self.assertEqual(self.client.get(prefix+'/templates').json()[0]['name'],'updates')
        self.assertEqual(self.client.post(prefix+'/preflight/'+cid,json={}).json()['estimate_minor'],None)
        launch=self.client.post('/api/v2/campaigns/'+cid+'/launch',json={
            'account_id':self.aid,'revision':1,'steps':[{'template':'updates','language':'en'}]})
        self.assertEqual(launch.json()['detail'],'external_broadcast_disabled')
        with transaction() as db:
            data=business.preflight(db,self.actor,self.aid,cid,7)
            self.assertEqual((len(data['ledger']),data['eligible'],data['estimate_minor']),(3,1,7))
            self.assertFalse(data['dispatch'])
            self.assertFalse(one(db,'SELECT id FROM campaign_sends'))

    def test_media_scope_redirect_size_and_retention_key(self):
        fixture=sample('with-image','whatsapp','own-number')
        part={'type':'image','url':'http://localhost'}
        fixture['message']['attachments']=[part]
        self.assertIsNone(zernio_events.normalize(fixture)['media'])
        part['url']='https://zernio.com/api/v1/whatsapp/media/123?accountId=own-number'
        submit(fixture,secrets.token_hex())
        self.assertTrue(service.process_event())
        with transaction() as db:
            job=one(db,'SELECT * FROM service_media_jobs')
            self.assertEqual(json.loads(job['descriptor']),{'adapter':'zernio','id':'123'})
            message=job['message_id']
            fetch,store=Mock(),Mock()
            for actor,mid in [(dict(self.actor,tenant_id='b'),'123'),(self.actor,'http://localhost')]:
                with self.assertRaises(HTTPException):
                    business.media(db,actor,self.aid,message,mid,fetch,store)
            fetch.assert_not_called()
            for code,mime,raw in [(302,'image/png',b''),(200,'text/html',b'x'),(200,'image/png',b'bad'),
                                  (200,'image/png',b'x'*(6*1024*1024))]:
                fetch.return_value=httpx.Response(code,headers={'content-type':mime},content=raw)
                with self.assertRaises(HTTPException):
                    business.media(db,self.actor,self.aid,message,'123',fetch,store)
            store.assert_not_called()
            raw=b'\x89PNG\r\n\x1a\n'+bytes(400)
            fetch.return_value=httpx.Response(200,headers={'content-type':'image/png'},content=raw)
            business.media(db,self.actor,self.aid,message,'123',fetch,store)
            fetch.assert_called_with('/v1/whatsapp/media/123',accountId='own-number',follow_redirects=False)
            store.assert_called_once_with('tenants/a/attachments/'+job['id'],raw,'image/png')
            self.assertEqual(one(db,'SELECT ticket_id FROM service_media')['ticket_id'],one(db,'SELECT ticket_id FROM service_messages WHERE id=?',(message,))['ticket_id'])

del _Campaign
