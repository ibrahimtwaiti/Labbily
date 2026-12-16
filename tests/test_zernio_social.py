import json
import os
import secrets
import unittest
from unittest.mock import Mock, patch

import httpx
from fastapi import HTTPException
import test_acceptance as base
from test_zernio_events import attach, sample, submit
from labbily import service, zernio, zernio_events as events, zernio_social as social
from labbily.db import transaction, one, rows, uid


class Social(unittest.TestCase):
    tearDown=base.Acceptance.tearDown
    login=base.Acceptance.login
    actor={'id':'admin-a','role':'admin','tenant_id':'a'}

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.login()
        with transaction() as db:
            zernio.configure(db,dict(self.actor,provider_delegated=True),True)

    def bind(self,channel='x'):
        with transaction() as db:
            self.aid=attach(db,self.actor,'ext-'+channel,channel)
        self.url='/api/v2/zernio/social/'+self.aid+'/'
        return self.aid

    def incoming(self,channel):
        self.bind(channel)
        self.assertEqual(self.client.post(self.url+'sample',json={}).status_code,200)
        self.assertTrue(service.process_event())
        dm=self.client.get(self.url+'dm').json()
        self.assertTrue(dm['partial'])
        self.path='/api/v2/tickets/'+dm['items'][0]['ticket_id']
        self.assertEqual(self.client.get(self.path).json()['social']['audience'],'dm')

    def reply(self,body='Private reply',key=None):
        with transaction() as db:
            version=one(db,'SELECT version FROM service_tickets WHERE id=?',(self.path.split('/')[-1],))['version']
        return self.client.post(self.path+'/messages',headers={'Idempotency-Key':key or uid()},
            json={'body':body,'direction':'out','version':version})

    def test_instagram_and_page_windows_receipts(self):
        for channel in ('instagram','messenger'):
            self.incoming(channel)
            self.assertEqual(self.reply().status_code,201)
            self.assertTrue(service.send_outbox())
            with transaction() as db:
                db.execute('UPDATE service_tickets SET last_customer_at=1')
                self.assertEqual(one(db,"SELECT status FROM service_messages WHERE account_id=? AND direction='out'",(self.aid,))['status'],'accepted')
            self.assertEqual(self.reply().status_code,409)
            self.assertEqual(self.client.get(self.url+'public').status_code,403)
        for platform in ('instagram','facebook','telegram','twitter'):
            fixture=sample('receipt',platform)
            fixture['message']['direction']='outgoing'
            for status in ('delivered','read','failed'):
                data=dict(fixture,event='message.'+status,statusAt=fixture['timestamp'])
                if (platform,status) in [('instagram','read'),('facebook','read'),('facebook','delivered')]:
                    self.assertEqual(events.normalize(data)['status'],status)
                else:
                    with self.assertRaises(ValueError):
                        events.normalize(data)

    def test_bot_chat_not_sender(self):
        self.incoming('telegram')
        self.assertEqual(self.client.get(self.path).json()['identity']['provider_user_id'],'sample-chat')
        self.assertEqual(self.reply('x'*4001).status_code,422)
        self.assertEqual(self.reply().status_code,201)
        with patch.object(social,'mock_api',wraps=social.mock_api) as api:
            self.assertTrue(service.send_outbox())
            api.assert_called_once_with('POST','/v1/inbox/conversations/sample-chat/messages',
                                        {'accountId':'ext-telegram','message':'Private reply'})
        with self.assertRaises(HTTPException),transaction() as db:
            social.import_page(db,self.actor,self.aid,'dm',1,'',Mock(),consent=True)

    def test_opt_in_page_and_cursor_overlap(self):
        aid=self.bind()
        record=sample('old','twitter','ext-x')
        read=Mock(return_value={'next':'second','records':[record]})
        args=(self.actor,aid,'dm',1,'',read)
        with self.assertRaises(HTTPException),transaction() as db:
            social.import_page(db,*args,consent=False)
        read.assert_not_called()
        submit(record,secrets.token_hex())
        self.assertTrue(service.process_event())
        with transaction() as db:
            social.import_page(db,*args,consent=True)
        with self.assertRaises(HTTPException),transaction() as db:
            social.import_page(db,*args,consent=True)
        read.assert_called_once_with('/v1/inbox/conversations',accountId='ext-x',cursor='',limit=100,platform='twitter')
        with patch.object(service,'wake') as wake:
            self.assertTrue(service.process_event())
            wake.assert_not_called()
        self.assertEqual(len(self.client.get(self.url+'dm').json()['items']),1)

    def test_unknown_private_fences_retries(self):
        self.incoming('x')
        key=uid()
        first=self.reply(key=key)
        self.assertEqual(first.status_code,201,first.text)
        self.assertEqual(self.reply(key=key).json()['id'],first.json()['id'])
        with patch.object(social,'mock_api',side_effect=httpx.ReadTimeout('timeout')):
            self.assertTrue(service.send_outbox())
        self.assertEqual(self.reply().json()['detail'],'reconcile_before_retry')
        self.assertFalse(service.send_outbox())

    def test_x_grant_and_rate_limit(self):
        self.incoming('x')
        self.assertEqual(self.reply().status_code,201)
        with patch.object(social,'mock_api',return_value=httpx.Response(429)):
            self.assertTrue(service.send_outbox())
        with transaction() as db:
            self.assertEqual(one(db,'SELECT state FROM service_outbox')['state'],'retry')
            db.execute('UPDATE service_outbox SET next_attempt=0')
            db.execute('UPDATE channel_bindings SET permissions=?',(json.dumps(['dm.read']),))
        with patch.object(social,'mock_api') as api:
            self.assertTrue(service.send_outbox())
            api.assert_not_called()
        self.assertEqual(self.reply().status_code,403)
        self.assertFalse(self.client.get(self.url+'dm').json()['can_reply'])

    def test_public_confirmation_rechecks_audience_and_text(self):
        self.incoming('x')
        url=self.url+'public'
        item=self.client.get(url).json()['items'][0]
        self.assertEqual(item['author_ref'],self.client.get(self.url+'dm').json()['items'][0]['author_ref'])
        self.assertIsNone(item['ticket_id'])
        data={'thread':item['thread_id'],'parent':item['platform_id'],'body':'Hello publicly'}
        post=lambda payload:self.client.post(url,json=payload)
        self.assertEqual(post({'body':'Standalone'}).status_code,422)
        self.assertEqual(post(dict(data,parent='missing')).status_code,409)
        token=post(data).json()['confirmation']
        confirm=dict(data,confirmation=token,confirm_public=True)
        with patch.object(social,'mock_api',wraps=social.mock_api) as api:
            for changed in [dict(confirm,body='Edited'),dict(confirm,confirm_public=False),dict(confirm,thread='sample-chat')]:
                self.assertEqual(post(changed).status_code,409)
            self.assertEqual(post(confirm).json()['status'],'accepted')
            self.assertEqual(post(confirm).status_code,409)
            api.assert_called_once_with('POST','/v1/inbox/comments/sample-post',
                {'accountId':'ext-x','commentId':'sample-parent','message':'Hello publicly'})
        with transaction() as db:
            self.assertEqual(len(rows(db,'SELECT * FROM service_messages')),1)
        self.login('admin-b')
        self.assertEqual(self.client.get(url).status_code,404)

    def test_public_target_revoked_during_confirmation(self):
        self.incoming('x')
        url=self.url+'public'
        item=self.client.get(url).json()['items'][0]
        data={'thread':item['thread_id'],'parent':item['platform_id'],'body':'Test'}
        token=self.client.post(url,json=data).json()['confirmation']
        with transaction() as db:
            social.proof(db,zernio.binding(db,self.actor,self.aid),data['thread'],data['parent'],
                         item['author_ref'],own_post=False,mentioned=False,allowed=True)
        with patch.object(social,'mock_api') as api:
            self.assertEqual(self.client.post(url,json=dict(data,confirmation=token,confirm_public=True)).status_code,409)
            api.assert_not_called()

    def test_private_success_then_no_fabricated_delivery(self):
        self.incoming('x')
        self.assertEqual(self.reply().status_code,201)
        with patch.object(social,'mock_api',wraps=social.mock_api) as api:
            self.assertTrue(service.send_outbox())
            api.assert_called_once_with('POST','/v1/inbox/conversations/sample-chat/messages',
                                       {'accountId':'ext-x','message':'Private reply'})
        with transaction() as db:
            self.assertEqual(one(db,"SELECT status FROM service_messages WHERE direction='out'")['status'],'accepted')
            self.assertFalse(one(db,'SELECT 1 FROM service_status_history'))
