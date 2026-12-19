from datetime import datetime, timezone
import json
import os
import time
import unittest
from unittest.mock import patch
from zoneinfo import ZoneInfo

import test_zernio_social as social
from labbily import followups as f, followup_policy as policy, service
from labbily.db import now, one, transaction, uid
from test_zernio_events import sample,submit


class Fixture:
    login=social.Social.login
    tearDown=social.Social.tearDown
    bind=social.Social.bind
    incoming=social.Social.incoming
    reply=social.Social.reply
    actor=social.Social.actor
    root='/api/v2/followups'
    channel='messenger'

    def setUp(self):
        social.Social.setUp(self)
        self.incoming(self.channel)
        self.ticket=self.client.get(self.path).json()
        self.tid=self.ticket['id']
        self.peer=self.ticket['identity_id']
        self.consent='/api/v2/identities/'+self.peer+'/consents'
        self.step=dict(delay=60,text='Hi {{customer.first_name}}')
        self.spec=dict(name='Service',trigger='manual',steps=[self.step])
        self.draft=dict(account=self.aid,spec=self.spec)
        self.key=uid()

    def enable(self,limit=10):
        self.client.put(self.root+'/settings',json=dict(enabled=True,daily_limit=limit)).raise_for_status()

    def grant(self,revoke=False,purpose='followup_service'):
        self.client.post(self.consent,json=dict(purpose=purpose,revoke=revoke,source='fixture')).raise_for_status()

    def publish(self):
        saved=self.client.post(self.root+'/draft',json=self.draft)
        saved.raise_for_status()
        self.draft.update(saved.json())
        self.seq=self.root+'/'+self.draft['id']
        return self.client.post(self.seq+'/publish',json=dict(reviewed=True,revision=self.draft['revision']))

    def enroll(self):
        return self.client.post(self.seq+'/enroll',json=dict(ticket=self.tid),headers={'Idempotency-Key':self.key})

    def start(self):
        self.enable()
        self.grant()
        self.publish().raise_for_status()
        return self.enroll().json()['id']

    def receive(self,body='answer'):
        msg=sample(uid(),'facebook','ext-messenger')
        msg['message'].update(sentAt=now(),text=body,sender=dict(id='peer'))
        with transaction() as db:
            msg['message']['sender']['id']=one(db,'SELECT provider_user_id FROM service_identities WHERE id=?',(self.peer,))['provider_user_id']
        submit(msg,'fixture')
        self.assertTrue(service.process_event())

    def run_info(self):
        with transaction() as db:
            return one(db,'SELECT * FROM followup_runs WHERE ticket_id=?',(self.tid,))


class Domain(Fixture,unittest.TestCase):
    def test_revision_trigger_validation_and_isolation(self):
        self.assertEqual(self.client.post(self.root+'/draft',json=self.draft).status_code,409)
        self.enable()
        for steps in ([],[self.step]*4,[dict(self.step,anchor='previous')],[dict(self.step,goto=0)],
                      [dict(self.step,text='{{customer.phone}}')],[self.step,self.step]):
            bad=dict(self.draft,spec=dict(self.spec,steps=steps))
            self.assertEqual(self.client.post(self.root+'/draft',json=bad).status_code,422)
        self.publish().raise_for_status()
        self.assertEqual(self.enroll().json()['detail'],'CONSENT_REQUIRED')
        self.grant()
        first=self.enroll().json()['id']
        self.assertEqual(first,self.enroll().json()['id'])
        self.key=uid()
        self.assertEqual(self.enroll().status_code,409)
        self.spec['name']='Next'
        self.publish().raise_for_status()
        self.assertEqual(self.run_info()['version'],1)
        with transaction() as db:
            self.assertEqual(json.loads(one(db,'SELECT spec FROM followup_versions WHERE revision=1')['spec'])['name'],'Service')
        self.draft=dict(account=self.aid,spec=self.spec)
        self.assertEqual(self.publish().json()['detail'],'DUPLICATE_TRIGGER')
        self.login('admin-b')
        self.assertEqual(self.client.post(self.root+'/runs/'+first+'/stop',json=dict(revision=1)).status_code,404)
        self.assertEqual(self.client.get(self.root).json()['sequences'],[])
        self.login('sales-a')
        self.assertEqual(self.client.get(self.root).status_code,403)

    def test_trusted_event_reply_and_no_implicit_restart(self):
        self.spec['trigger']='inbound'
        self.enable()
        self.grant()
        self.publish().raise_for_status()
        self.assertEqual(self.enroll().status_code,409)
        self.receive()
        self.assertEqual(self.run_info()['state'],'active')
        self.receive()
        self.receive()
        self.assertEqual(self.run_info()['reason'],'REPLIED')
        with transaction() as db:
            self.assertEqual(one(db,'SELECT count(*) n FROM followup_runs')['n'],1)
            self.assertFalse(one(db,'SELECT 1 FROM service_outbox'))

    def test_handoff_and_sticky_optout(self):
        self.start()
        self.reply().raise_for_status()
        self.assertEqual(self.run_info()['state'],'paused')
        self.grant(True)
        self.assertEqual(self.run_info()['reason'],'OPT_OUT')
        self.grant()
        self.assertEqual(self.run_info()['state'],'stopped')

    def test_goal_and_rollback(self):
        self.spec['goal']='customer'
        self.start()
        with transaction() as db:
            f.signal(db,'a',self.tid,'stage_changed',uid(),int(time.time()),goal='customer')
        self.assertEqual(self.run_info()['reason'],'GOAL_REACHED')
        self.client.put(self.root+'/settings',json=dict(enabled=False)).raise_for_status()
        self.assertEqual(self.enroll().status_code,409)

    def test_dst_fold_gap_and_window(self):
        zone=ZoneInfo('America/New_York')
        gap=policy.local_instant(datetime(2026,3,8,2,15),zone)
        fold=policy.local_instant(datetime(2026,11,1,1,15),zone)
        self.assertEqual(datetime.fromtimestamp(gap,zone).hour,3)
        self.assertEqual(datetime.fromtimestamp(fold,timezone.utc).hour,5)
        self.enable()
        self.grant()
        clock=int(datetime(2030,1,2,10,tzinfo=timezone.utc).timestamp())
        with transaction() as db:
            a=one(db,'SELECT * FROM service_accounts WHERE id=?',(self.aid,))
            t=one(db,'SELECT * FROM service_tickets WHERE id=?',(self.tid,))
            t['last_customer_at']=clock-86399
            db.execute('UPDATE service_messages SET occurred_at=?',(clock-86399,))
            step=f.FollowupStep(**self.step).model_dump()
            check=lambda at:policy.assess(db,self.actor,a,t,step,at,clock+200000,clock)['reason']
            self.assertEqual(check(clock),'ELIGIBLE')
            self.assertEqual(check(clock+1),'WINDOW_CLOSED')
            t['last_customer_at']=clock
            db.execute('UPDATE service_messages SET occurred_at=?',(clock,))
            self.assertEqual(check(clock+8*3600),'QUIET_HOURS')
            db.execute('UPDATE followup_settings SET daily_limit=0')
            self.assertEqual(check(clock),'BUDGET_EXCEEDED')

    def test_template_category_language_and_freshness(self):
        self.enable()
        self.grant()
        self.grant(purpose='template_messages')
        clock=int(datetime(2030,1,2,10,tzinfo=timezone.utc).timestamp())
        with transaction() as db,patch.object(service,'token',return_value='fixture'):
            a=one(db,'SELECT * FROM service_accounts WHERE id=?',(self.aid,))
            a.update(channel='whatsapp',provider_id='fixture')
            t=one(db,'SELECT * FROM service_tickets WHERE id=?',(self.tid,))
            db.execute("""INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at,category)
                VALUES(?,'a',?,'booking','ar','APPROVED',?,?,'UTILITY')""",
                (uid(),self.aid,json.dumps([dict(type='BODY',text='Booking')]),clock))
            def check(language):
                step=f.FollowupStep(delay=60,template='booking',language=language).model_dump()
                return policy.assess(db,self.actor,a,t,step,clock,clock+1000,clock)['reason']
            self.assertEqual(check('ar'),'ELIGIBLE')
            self.assertEqual(check('en'),'TEMPLATE_UNAPPROVED')
            db.execute("UPDATE service_templates SET status='REJECTED'")
            self.assertEqual(check('ar'),'TEMPLATE_UNAPPROVED')


class ManualOnly(Fixture,unittest.TestCase):
    channel='x'

    def test_x_preview_has_no_side_effect(self):
        self.enable()
        info=self.client.post(self.root+'/preview',json=dict(ticket=self.tid,account=self.aid,step=self.step))
        self.assertEqual(info.json()['reason'],'X_MANUAL_ONLY')
        self.assertEqual(self.client.post(self.root+'/draft',json=self.draft).status_code,409)
        with transaction() as db:
            self.assertFalse(one(db,'SELECT 1 FROM service_outbox'))
        self.reply().raise_for_status()
