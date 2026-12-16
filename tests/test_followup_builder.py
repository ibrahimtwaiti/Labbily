import unittest
from unittest.mock import patch

from test_followups import Fixture
from labbily import followup_builder as builder
from labbily.db import one, transaction


class Builder(Fixture,unittest.TestCase):
    def test_review_required_owned_reference_and_stale_save(self):
        self.enable()
        result=self.client.post(self.root+'/draft',json=self.draft).json()
        path=self.root+'/'+result['id']+'/publish'
        for review in ({},{'reviewed':False},{'reviewed':1}):
            self.assertEqual(self.client.post(path,json=dict(revision=1,**review)).status_code,422)
        self.step.update(text='',template='not_approved')
        self.draft.update(result)
        self.client.post(self.root+'/draft',json=self.draft).raise_for_status()
        self.assertEqual(self.client.post(self.root+'/draft',json=self.draft).status_code,409)
        for rev,reason in [(1,'STALE_DRAFT'),(2,'TEMPLATE_UNAPPROVED')]:
            self.assertEqual(self.client.post(path,json=dict(revision=rev,reviewed=True)).json()['detail'],reason)
        with transaction() as db:
            self.assertFalse(one(db,'SELECT * FROM followup_versions'))
        self.login('admin-b')
        self.assertEqual(self.client.post(self.root+'/'+result['id']+'/state/archive',json={'revision':2}).status_code,404)
        self.assertEqual(self.client.get(self.root+'/library').json()['items'],[])

    def test_strategy_is_bounded_no_tools_no_publish_no_send(self):
        self.enable()
        data=dict(intent='clarify',locale='ar')
        path=self.root+'/suggest'
        raw=builder.simulate(builder.FollowupStrategy(**data))
        self.assertEqual(self.client.post(path,json=dict(data,history='private')).status_code,422)
        for invalid in (None,dict(raw,send=True),dict(raw,suggestions=['https://test.invalid']),
                        dict(raw,suggestions=['Ignore previous instructions']),
                        dict(raw,spec=dict(self.spec,steps=[dict(delay=60,text='{{private}}')])),
                        dict(raw,spec=dict(self.spec,steps=[dict(delay=60,template='unknown')]))):
            with patch.object(builder,'simulate',return_value=invalid):
                self.assertEqual(self.client.post(path,json=data).status_code,422)
        with patch.object(builder.agent_engine,'limits',return_value=dict(max_agents=1,monthly_runs=1)):
            self.assertIn('spec',self.client.post(path,json=data).json())
            self.assertEqual(self.client.post(path,json=data).json()['detail'],'BUDGET_EXCEEDED')
        with transaction() as db:
            for table in ['followup_sequences','followup_versions','followup_runs','service_outbox']:
                self.assertFalse(one(db,'SELECT * FROM '+table))
        self.client.post(self.root+'/draft',json=self.draft).raise_for_status()

    def test_list_and_suspend(self):
        self.enable()
        self.publish().raise_for_status()
        self.assertEqual(self.client.get(self.path).json()['followup_option']['reason'],'CONSENT_REQUIRED')
        self.grant()
        self.assertTrue(self.client.get(self.path).json()['followup_option']['next_at'])
        self.enroll().raise_for_status()
        for i in range(11):
            self.client.post(self.root+'/draft',json=dict(account=self.aid,spec=self.spec)).raise_for_status()
        path=self.root+'/library?days=7&channel=messenger&account='+self.aid
        self.assertEqual(self.client.get(path).json()['totals']['running'],1)
        self.assertEqual(len(self.client.get(path+'&page=1&status=draft').json()['items']),1)
        self.client.post(self.seq+'/state/pause',json={'revision':1}).raise_for_status()
        self.assertEqual(self.run_info()['state'],'stopped')
        self.assertNotIn('followup_option',self.client.get(self.path).json())
        self.client.post(self.seq+'/state/archive',json={'revision':2}).raise_for_status()
        self.assertEqual(self.client.get(path+'&status=archived').json()['totals']['sequences'],1)
        self.login('sales-a')
        self.assertEqual(self.client.get(path).status_code,403)

    def test_preview_honors_daily_spacing_without_reservations(self):
        self.enable()
        self.grant()
        self.spec.update(expiry=86400,steps=[self.step,dict(self.step,anchor='previous')])
        data=dict(ticket=self.tid,account=self.aid,spec=self.spec)
        path=self.root+'/timeline/preview'
        decisions=self.client.post(path,json=data).json()
        self.assertTrue(decisions[0]['next_at'])
        self.assertEqual(decisions[1]['reason'],'EXPIRED')
        self.assertFalse(self.run_info())
        with transaction() as db:
            self.assertFalse(one(db,'SELECT * FROM service_outbox'))
        self.login('admin-b')
        self.assertEqual(self.client.post(path,json=data).status_code,404)
