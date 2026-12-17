from datetime import datetime,timezone
import unittest
from unittest.mock import patch
import httpx
from test_followups import Fixture
from test_zernio_events import sample,submit
import test_zernio_social as social
from labbily import zernio_tiktok as tt,service,followup_dispatch
from labbily.db import one,transaction,uid


class Connection(unittest.TestCase):
    setUp=social.Social.setUp
    tearDown=social.Social.tearDown
    login=social.Social.login
    actor=social.Social.actor

    def connect(self,**fields):
        base='/api/v2/zernio/'
        result=self.client.post(base+'start',json=dict(channel='tiktok',**fields))
        result.raise_for_status()
        return self.client.post(base+'complete',json={'state':result.json()['state'],'decision':'allow'})

    def test_business_access_region_and_replacement(self):
        original=tt.observe
        for changes in [dict(tiktokAccountType='personal'),dict(advanced=False),dict(app='developer'),
                        dict(region='CH'),dict(region='GB'),dict(region='DE'),dict(messaging=False)]:
            with patch.object(tt,'observe',side_effect=lambda ext:dict(original(ext),**changes)):
                self.assertEqual(self.connect().status_code,409)
        account=self.connect().json()['account']
        self.assertEqual(self.connect(account=account,replace='confirmed').status_code,409)
        api='/api/v2/zernio/accounts/'
        self.client.post(api+account+'/disconnect',json={}).raise_for_status()
        self.assertEqual(self.connect().status_code,409)
        replacement=self.connect(account=account,replace='confirmed').json()['account']
        self.assertNotEqual(account,replacement)
        self.assertEqual(self.client.post(api+replacement+'/health',json={}).json()['status'],'active')
        self.assertEqual(self.connect(account=account).status_code,409)
        with transaction() as db:
            self.assertEqual(one(db,"SELECT COUNT(*) n FROM channel_bindings WHERE status='active'")['n'],1)
            self.assertEqual(one(db,"SELECT COUNT(*) n FROM channel_bindings WHERE status='revoked'")['n'],1)


class TikTok(Fixture,unittest.TestCase):
    channel='tiktok'

    def info(self):
        return self.client.get(self.path).json()['social']

    def test_tenth_reply_replay_and_account_error(self):
        for i in range(10):
            key=uid()
            sent=self.reply(key=key)
            sent.raise_for_status()
            self.assertEqual(self.reply(key=key).json()['id'],sent.json()['id'])
        self.assertEqual(self.info()['remaining'],0)
        self.assertEqual(self.reply().json()['detail'],'tiktok_capacity')
        with patch('labbily.zernio_social.mock_api',return_value=httpx.Response(400,json={'code':'PLATFORM_LIMITATION'})):
            self.assertTrue(service.send_outbox())
        self.assertFalse(self.info()['account_eligible'])
        with transaction() as db:
            self.assertEqual(one(db,"SELECT state FROM service_accounts WHERE id=?",(self.aid,))['state'],'reauthorize')
            self.assertEqual(one(db,"SELECT COUNT(*) n FROM channel_usage WHERE resource='tiktok_reply'")['n'],10)

    def test_boundaries_timeout_and_new_inbound(self):
        with transaction() as db:
            entry=tt.zernio.binding(db,self.actor,self.aid)
            stamp=self.ticket['last_customer_at']
            self.assertEqual(tt.status(db,entry,self.ticket,stamp+172799)['state'],'eligible')
            self.assertEqual(tt.status(db,entry,self.ticket,stamp+172800)['remaining'],0)
            self.assertEqual(tt.status(db,entry,self.ticket,stamp-1)['state'],'inbound_required')
        self.reply().raise_for_status()
        with patch('labbily.zernio_social.mock_api',side_effect=httpx.ReadTimeout('fixture')):
            self.assertTrue(service.send_outbox())
        self.assertEqual(self.info()['remaining'],9)
        self.assertEqual(self.reply().json()['detail'],'reconcile_before_retry')
        self.assertFalse(service.send_outbox())

    def test_new_question_changes_budget_and_stops_old_draft(self):
        self.reply().raise_for_status()
        event=sample('new-question','tiktok','ext-tiktok')
        event['conversation']['id']=event['message']['conversationId']='sample-chat'
        event['message']['sender']['id']='@demo'
        event['timestamp']=event['message']['sentAt']=datetime.now(timezone.utc).isoformat()
        with transaction() as db:
            db.execute("UPDATE service_messages SET occurred_at=occurred_at-5 WHERE direction='in'")
        submit(event,'fixture')
        self.assertTrue(service.process_event())
        self.assertEqual(self.info()['remaining'],10)
        with patch('labbily.zernio_social.mock_api') as adapter:
            self.assertTrue(service.send_outbox())
            adapter.assert_not_called()

    def test_inbound_image_has_no_remote_reference(self):
        data=sample('image','tiktok','ext-tiktok')
        data['message']['text']=''
        with self.assertRaises(ValueError):
            social.events.normalize(data)
        data['message'].update(tiktokMessageType='image',attachments=[dict(type='image',url='https://invalid.test/redacted')])
        entry=social.events.normalize(data)
        self.assertIn('Image',entry['body'])
        self.assertNotIn('redacted',str(entry))

    def test_expiry_at_dispatch(self):
        self.reply().raise_for_status()
        with patch('labbily.zernio_social.mock_api') as adapter:
            self.assertTrue(service.send_outbox(self.ticket['last_customer_at']+172800))
            adapter.assert_not_called()

    def test_image_provenance_and_dispatch_recheck(self):
        def image(size):
            ident=uid()
            with transaction() as db:
                db.execute("""INSERT INTO service_media(id,tenant_id,ticket_id,object_key,mime_type,size_bytes,sha256,
                    scan_state,created_at) VALUES(?,'a',?,?,'image/png',?,'fixture','ready',1)""",
                    (ident,self.tid,'tenants/a/attachments/'+ident,size))
            return self.client.post(self.path+'/messages',headers={'Idempotency-Key':uid()},
                json=dict(body='',direction='out',kind='image',attachment_id=ident,version=self.ticket['version']))
        self.assertEqual(image(5*1024*1024+1).json()['detail'],'attachment_too_large')
        image(500).raise_for_status()
        with patch('labbily.zernio_social.mock_api',wraps=social.social.mock_api) as adapter:
            self.assertTrue(service.send_outbox())
            self.assertEqual(adapter.call_args.args[2]['attachment']['type'],'image')
        self.ticket=self.client.get(self.path).json()
        image(800).raise_for_status()
        observe=tt.observe
        with patch.object(tt,'observe',side_effect=lambda ext:dict(observe(ext),images=False)), \
                patch('labbily.zernio_social.mock_api') as adapter:
            self.assertTrue(service.send_outbox())
            adapter.assert_not_called()

    def test_public_moderation_no_private_effect(self):
        page=self.client.get(self.url+'public').json()
        comment=page['items'][0]
        target=dict(thread=comment['thread_id'],parent=comment['platform_id'])
        path='/api/v2/zernio/tiktok/'+self.aid+'/moderate'
        params=dict(target,grant=page['grant'],confirmed=True,hide=True)
        self.client.post(path,json=params).raise_for_status()
        payload=dict(target,body='Public only')
        self.assertEqual(self.client.post(self.url+'public',json=payload).status_code,409)
        self.client.post(path,json=dict(params,hide=False)).raise_for_status()
        token=self.client.post(self.url+'public',json=payload).json()['confirmation']
        confirm=dict(payload,confirmation=token,confirm_public=True)
        self.assertEqual(self.client.post(self.url+'public',json=dict(confirm,body='Edit')).status_code,409)
        self.assertEqual(self.client.post(self.url+'public',json=confirm).json()['status'],'accepted')
        self.assertEqual(self.info()['remaining'],10)
        self.assertEqual(len(self.client.get(self.path).json()['messages']),1)
        usage=self.client.get('/api/v2/zernio/usage?account='+self.aid).json()
        self.assertEqual(usage['tiktok_local'],{'tiktok_moderation':2,'tiktok_public':1})
        self.assertTrue(all(item['calls']==0 for item in usage['meters']))
        self.login('admin-b')
        self.assertEqual(self.client.post(path,json=params).status_code,404)

    def test_optout_and_followup_share_reply_budget(self):
        self.start()
        at=self.run_info()['due_at']
        self.assertTrue(followup_dispatch.process_due(at))
        self.assertEqual(self.info()['remaining'],9)
        self.grant(revoke=True)
        with patch('labbily.zernio_social.mock_api') as adapter:
            self.assertTrue(service.send_outbox(at))
            adapter.assert_not_called()
        self.assertEqual(self.run_info()['state'],'stopped')
