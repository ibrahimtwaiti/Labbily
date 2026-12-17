"""Cross-adapter fences exercised on the same candidate as the original channel contracts."""
import unittest
from unittest.mock import Mock,patch

from fastapi import HTTPException

import test_zernio_transfer as transitions
import test_zernio_phone as phones
import test_zernio_social as social
from test_followups import Fixture
from test_zernio_events import sample,submit
from labbily import service,zernio,zernio_social,zernio_phone,followup_dispatch,followups
from labbily.db import one,transaction,uid


class Mixed(unittest.TestCase):
    setUp=transitions.Rehearsal.setUp
    tearDown=transitions.Rehearsal.tearDown
    login=transitions.Rehearsal.login
    root=transitions.Rehearsal.root
    reply=transitions.Rehearsal.reply
    account=transitions.Rehearsal.account
    step=transitions.Rehearsal.step
    start=transitions.Rehearsal.start
    finish=transitions.Rehearsal.finish
    actor=social.Social.actor

    def test_x14_pause_during_sync_and_queue_does_not_stop_messenger(self):
        self.account('x')
        x,x_url=self.aid,self.url
        self.reply().raise_for_status()
        with transaction() as db:
            b=zernio.binding(db,self.actor,x)
            external=b['external_account']
            reader=Mock(return_value=dict(next='page2',records=[sample('older','twitter',external)]))
            zernio_social.import_page(db,self.actor,x,'dm',1,'',reader,consent=True)
        self.step('pause')
        with patch.object(service,'provider_request') as fallback,patch.object(zernio_social,'mock_api') as adapter:
            self.assertFalse(service.process_event())
            self.assertTrue(service.send_outbox())
            fallback.assert_not_called()
            adapter.assert_not_called()
        submit(sample('paused','twitter',external),'fixture')
        with self.assertRaises(HTTPException),transaction() as db:
            zernio_social.import_page(db,self.actor,x,'dm',1,'page2',reader,consent=True)
        reader.assert_called_once()
        self.account('messenger')
        self.reply().raise_for_status()
        self.assertTrue(service.send_outbox())
        with transaction() as db:
            self.assertEqual(one(db,'SELECT count(*) n FROM service_events WHERE account_id=?',(x,))['n'],2)
            self.assertEqual(one(db,'SELECT count(*) n FROM channel_items WHERE account_id=?',(x,))['n'],2)
            self.assertEqual(one(db,'SELECT count(*) n FROM channel_usage WHERE account_id=?',(x,))['n'],1)
            for aid,status in ((x,'blocked'),(self.aid,'accepted')):
                self.assertEqual(one(db,"SELECT status FROM service_messages WHERE account_id=? AND direction='out'",(aid,))['status'],status)
        self.url=x_url
        self.step('cancel')
        self.assertFalse(service.send_outbox())
        self.assertEqual(self.client.get(self.root+'usage?account='+x).json()['private_outbound'][0]['n'],1)


class Manual(Fixture,unittest.TestCase):
    channel='x'

    def test_x13_background_and_public_person_cannot_enroll(self):
        self.enable()
        self.grant()
        page=self.client.get(self.url+'public').json()
        item=page['items'][0]
        with transaction() as db:
            incoming=one(db,"SELECT id,occurred_at FROM service_messages WHERE direction='in'")
            for ticket in (self.tid,item['thread_id']):
                followups.signal(db,'a',ticket,'inbound',incoming['id'],incoming['occurred_at'])
            self.assertFalse(one(db,'SELECT 1 FROM followup_runs'))
            self.assertFalse(one(db,'SELECT 1 FROM service_outbox'))
            self.assertFalse(one(db,'SELECT 1 FROM channel_usage'))
        self.assertEqual(self.client.post(self.root+'/draft',json=self.draft).status_code,409)
        self.reply().raise_for_status()
        self.assertTrue(service.send_outbox())
        with transaction() as db:
            self.assertEqual(one(db,"SELECT count(*) n FROM channel_usage WHERE resource='dm_reply'")['n'],1)

    def test_x06_read_only_then_missing_grant_before_dispatch(self):
        with transaction() as db:
            db.execute("""UPDATE channel_bindings SET permissions='["dm.read"]' WHERE account_id=?""",(self.aid,))
        self.assertEqual(self.client.get(self.path).json()['social']['state'],'missing_grant')
        self.assertEqual(self.reply().status_code,403)
        with transaction() as db:
            db.execute("""UPDATE channel_bindings SET permissions='["dm.read","dm.reply"]' WHERE account_id=?""",(self.aid,))
        self.reply().raise_for_status()
        with transaction() as db:
            db.execute("UPDATE channel_bindings SET permissions='[]' WHERE account_id=?",(self.aid,))
        with patch.object(zernio_social,'mock_api') as mock:
            self.assertTrue(service.send_outbox())
            mock.assert_not_called()


class Telegram(Fixture,unittest.TestCase):
    channel='telegram'

    def test_sf06_revoked_recipient_before_dispatch(self):
        self.start()
        due=self.run_info()['due_at']
        self.assertTrue(followup_dispatch.process_due(due))
        self.grant(revoke=True)
        with patch.object(zernio_social,'mock_api') as adapter:
            self.assertTrue(service.send_outbox(due))
            adapter.assert_not_called()
        self.assertEqual(self.run_info()['state'],'stopped')


class PhoneLimit(unittest.TestCase):
    setUp=phones.Phone.setUp
    tearDown=phones.Phone.tearDown
    login=phones.Phone.login
    actor=phones.Phone.actor
    activate=phones.Phone.activate
    action=phones.Phone.action
    begin=phones.Phone.begin
    send_event=phones.Phone.send_event

    def test_c11_21st_dispatch_refused_in_same_second(self):
        self.activate()
        self.send_event(uid())
        with transaction() as db:
            bound=zernio.binding(db,self.actor,self.aid)
            link=zernio_phone.lookup(db,'a',self.aid)
            ticket=one(db,'SELECT * FROM service_tickets')
            payload=dict(kind='text')
            zernio_phone.authorize(db,bound,link,ticket,payload,True)
            with patch.object(zernio_phone.time,'time',return_value=link['checked_at']):
                for _ in range(20):
                    zernio_phone.authorize(db,bound,link,ticket,payload,False)
                with self.assertRaises(HTTPException) as exc:
                    zernio_phone.authorize(db,bound,link,ticket,payload,False)
                self.assertEqual(exc.exception.status_code,429)
