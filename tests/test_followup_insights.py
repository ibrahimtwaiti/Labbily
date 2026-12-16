import json
import time
import unittest
from unittest.mock import patch

from test_followups import Fixture
from labbily import followup_dispatch as worker, followup_policy, followups, service
from labbily.followup_insights import aggregate,FollowupRange
from labbily.db import transaction,one,uid


class Insights(Fixture,unittest.TestCase):
    report=Fixture.root+'/insights'

    def test_cohort_receipts_reply_and_goal_attribution(self):
        run=self.start()
        info=self.run_info()
        at=info['due_at']
        worker.process_due(at)
        service.send_outbox(at)
        first=self.client.post(self.report,json={}).json()
        self.assertEqual(first['totals']['pending'],1)
        self.assertEqual(first['reply_rate']['status'],'unavailable')
        with transaction() as db:
            msg=one(db,"SELECT * FROM service_messages WHERE direction='out'")
            for status in ('delivered','read','read','failed'):
                service.apply_status(db,self.aid,msg['provider_id'],status,at+1)
            peer=self.ticket['identity_id']
            from labbily.followup_facts import attribute
            for stamp in (at-1,info['expires_at'],at+3,at+3):
                attribute(db,'a',peer,'event',stamp,info['expires_at']+1,'reply')
            result=aggregate(db,self.actor,FollowupRange(),info['expires_at']+1)
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM followup_facts WHERE run_id=?',(run,))['n'],2)
        for key in ('eligible','enrolled','accepted','delivered','mature','scheduled','replied','goals'):
            self.assertEqual(result['totals'][key],1,key)
        self.assertEqual(result['totals']['failed'],0)
        self.assertEqual(result['reply_rate']['value'],100)
        self.assertEqual(result['goal_rate']['denominator'],1)
        self.assertIsNone(result['costs']['meta_invoice'])
        self.assertEqual(self.client.post(self.report+'/export',json={'snapshot':first['snapshot']}).status_code,409)

    def test_export_permission_scope_and_unavailable(self):
        self.start()
        filters=dict(channel='telegram')
        summary=self.client.post(self.report,json=filters).json()
        self.assertEqual(summary['totals']['enrolled'],0)
        self.assertIsNone(summary['goal_rate']['value'])
        path=self.report+'/export'
        payload=dict(filters,snapshot=summary['snapshot'])
        self.assertEqual(self.client.post(path,json=payload).json(),summary)
        self.assertNotIn(self.peer,json.dumps(summary))
        self.assertEqual(self.client.post(self.report,json=dict(start='2023-12-03',end='2025-01-01')).status_code,422)
        self.login('admin-b')
        self.assertEqual(self.client.post(path,json=payload).status_code,409)
        self.assertEqual(self.client.post(self.report,json=dict(account=self.aid)).status_code,404)
        self.login('sales-a')
        self.assertEqual(self.client.post(path,json=payload).status_code,403)
        self.assertEqual(self.client.post(self.report,json={}).status_code,403)

    def test_cap_blocks_before_queue_and_distinguishes_failure(self):
        self.start()
        at=self.run_info()['due_at']
        with patch.object(followup_policy,'GLOBAL_DAILY_LIMIT',0):
            self.assertTrue(worker.process_due(at))
        report=self.client.post(self.report,json={}).json()
        self.assertEqual(report['reasons'],[dict(reason='BUDGET_EXCEEDED',total=1)])
        self.assertEqual(report['totals']['blocked'],1)
        self.assertEqual(report['totals']['failed'],0)
        self.assertEqual(report['totals']['reserved'],0)
        self.assertFalse(service.send_outbox(at))

    def test_failed_delivery_keeps_accepted_quota(self):
        self.start()
        at=self.run_info()['due_at']
        worker.process_due(at)
        service.send_outbox(at)
        with transaction() as db:
            msg=one(db,"SELECT * FROM service_messages WHERE direction='out'")
            service.apply_status(db,self.aid,msg['provider_id'],'failed',at+1)
            self.assertEqual(followup_policy.quota(db,'a',self.aid,self.peer,at+1,10,''),'FREQUENCY_CAP')
        totals=self.client.post(self.report,json={}).json()['totals']
        self.assertEqual([totals[k] for k in ('accepted','failed','delivered','blocked')],[1,1,0,0])

    def test_goal_deduplication_and_cascading_retention(self):
        self.spec['goal']='customer'
        self.start()
        at=int(time.time())
        with transaction() as db:
            for _ in range(2):
                followups.signal(db,'a',self.tid,'stage_changed','event',at,goal='customer')
            result=aggregate(db,self.actor,FollowupRange(),at+300000)
            self.assertEqual(result['goal_rate']['value'],100)
            db.execute('DELETE FROM followup_runs WHERE ticket_id=?',(self.tid,))
            self.assertFalse(one(db,'SELECT * FROM followup_facts'))

    def test_campaign_started_after_queue_prevents_dispatch(self):
        self.start()
        at=self.run_info()['due_at']
        worker.process_due(at)
        with transaction() as db:
            db.execute("""INSERT INTO workspace_campaigns(id,tenant_id,name,channel,body,state,created_at)
                       VALUES('c','a','demo','messenger','hello','active','2026')""")
            db.execute("""INSERT INTO campaign_recipients(id,tenant_id,campaign_id,contact_id,identity_id,state,due_at,updated_at)
                       VALUES('recipient','a','c','dummy',?,'queued',?,?)""",(self.peer,at,at))
        with patch('labbily.zernio_social.mock_api') as adapter:
            self.assertTrue(service.send_outbox(at))
            adapter.assert_not_called()
        report=self.client.post(self.report,json={}).json()
        self.assertEqual(report['reasons'],[dict(reason='CAMPAIGN_ACTIVE',total=1)])
        self.assertEqual(report['totals']['accepted'],0)
