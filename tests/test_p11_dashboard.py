import unittest
import test_acceptance as base
import test_service_v2 as v2

from labbily.dashboard import insight


class Dashboard(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    post = base.Acceptance.post
    incoming = v2.ServiceV2.incoming
    account = v2.ServiceV2.account

    def view(self, name='executive', **filters):
        return self.client.post('/api/v2/dashboard/summary',json=dict(view=name,**filters))

    def test_snapshot_and_period(self):
        aid,*_ = self.incoming()
        for name in ('executive','operations','automation','crm'):
            r = self.view(name)
            self.assertEqual(r.status_code,200,r.text)
            self.assertEqual(r.json()['view'],name)
        data = self.view('operations',channel_id=aid).json()
        self.assertEqual(sum(map(sum,data['peak'])),1)
        self.assertEqual(sum(r['created'] for r in data['trend'].values()),data['created'])
        self.assertEqual(data['active'],1)
        self.assertEqual(data['waiting'],0)
        self.assertEqual(sum(data['first_distribution'].values()),data['first_samples'])
        self.assertEqual(sum(data['resolution_distribution'].values()),0)
        self.assertEqual(sum(data['team_load'].values()),1)
        self.assertFalse(data['comparable'])
        self.assertNotIn('previous_created',data['trend'][data['start']])
        runs=self.view('automation').json()
        self.assertEqual(sum(row['runs'] for row in runs['run_trend'].values()),runs['runs'])
        self.assertEqual(self.view('automation',channel_id=aid).status_code,422)
        self.assertIsNone(data['csat'])
        self.assertEqual(self.view(team_id='no').status_code,404)
        self.assertEqual(self.view(start='2025-01-01',end='2025-04-01').status_code,422)
        self.login('admin-b')
        self.assertEqual(self.view(channel_id=aid).status_code,404)
        self.assertEqual(self.view().json()['created'],0)

    def test_preferences_revision_and_permission(self):
        def save(widgets,revision=0,view='executive'):
            return self.client.put('/api/v2/dashboard/preferences',json=dict(view=view,widgets=widgets,revision=revision))
        self.login()
        w = dict(key='actions',size='full',hidden=True)
        self.assertEqual(save([w,w]).status_code,422)
        self.assertEqual(save([dict(w,key='invalid')]).status_code,422)
        self.assertEqual(save([w]).status_code,200)
        self.assertEqual(save([w]).status_code,409)
        self.assertEqual(self.view().json()['widgets'][0],w)
        self.login('reader-a')
        self.assertEqual(self.view().json()['views'],['executive'])
        self.assertEqual(self.view().json()['revision'],0)
        self.assertEqual(self.view('automation').status_code,403)
        self.assertTrue({'team_load','funnel','cohort','handled','runs'}.isdisjoint(self.view().json()))
        self.assertEqual(save([],view='automation').status_code,403)
        self.login('sales-a')
        self.assertEqual(self.view().status_code,403)
        self.login('admin-a')
        self.assertEqual(save([],1).json()['widgets'][0]['key'],'volume')

    def test_insight_minimum(self):
        self.assertIsNone(insight(19,40))
        self.assertIsNone(insight(101,100))
        self.assertEqual(insight(120,100)['change'],20)
        self.assertEqual(insight(20,40)['change'],-50)
