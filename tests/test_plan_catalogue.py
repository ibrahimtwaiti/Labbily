import unittest
import test_acceptance as base
from labbily.db import transaction,one

BASE={'name':'Growth','currency':'SAR','monthly_amount_minor':29900,'message_limit':10}

class PlanCatalogue(unittest.TestCase):
    setUp=base.Acceptance.setUp
    tearDown=base.Acceptance.tearDown
    login=base.Acceptance.login

    def create(self,**extra):
        self.login('provider')
        r=self.client.post('/api/admin/commerce/plans',json={**BASE,**extra});self.assertEqual(r.status_code,201,r.text)
        return r.json()['id']

    def plans(self):
        return {p['id']:p for p in self.client.get('/api/admin/commerce').json()['plans']}

    def test_catalogue_fields_round_trip_and_reach_public_list(self):
        pid=self.create(description='For a full sales team',yearly_monthly_minor=23900,features=['Automation','AI agent'],featured=True,currency='USD')
        p=self.plans()[pid];self.assertEqual(p['currency'],'USD')
        self.assertEqual((p['description'],p['yearly_monthly_minor'],p['features'],p['featured'],p['subscribers']),('For a full sales team',23900,['Automation','AI agent'],True,0))
        pub={x['id']:x for x in self.client.get('/api/public/plans').json()['plans']}[pid]
        self.assertEqual(pub['features'],['Automation','AI agent']);self.assertNotIn('subscribers',pub)

    def test_plans_without_catalogue_rows_read_with_defaults(self):
        pid=self.create()
        with transaction() as db:db.execute('DELETE FROM service_plan_catalogue WHERE plan_id=?',(pid,))
        p=self.plans()[pid]
        self.assertEqual((p['description'],p['yearly_monthly_minor'],p['features'],p['featured']),('',None,[],False))

    def test_only_one_plan_is_featured(self):
        a=self.create(featured=True);b=self.create(featured=True)
        p=self.plans();self.assertFalse(p[a]['featured']);self.assertTrue(p[b]['featured'])

    def test_yearly_price_cannot_exceed_monthly_and_features_are_bounded(self):
        self.login('provider')
        self.assertEqual(self.client.post('/api/admin/commerce/plans',json={**BASE,'yearly_monthly_minor':30000}).status_code,422)
        self.assertEqual(self.client.post('/api/admin/commerce/plans',json={**BASE,'features':['x'*81]}).status_code,422)
        self.assertEqual(self.client.post('/api/admin/commerce/plans',json={**BASE,'features':['f']*13}).status_code,422)

    def test_archive_hides_from_new_companies_and_keeps_subscribers(self):
        pid=self.create(featured=True)
        self.assertEqual(self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':pid,'status':'trial'}).status_code,200)
        self.assertEqual(self.plans()[pid]['subscribers'],1)
        r=self.client.post('/api/admin/commerce/plans/'+pid+'/active',json={'active':False});self.assertEqual(r.status_code,200,r.text)
        p=self.plans()[pid];self.assertEqual((p['active'],p['featured'],p['subscribers']),(0,False,1))
        self.assertNotIn(pid,[x['id'] for x in self.client.get('/api/public/plans').json()['plans']])
        self.assertEqual(self.client.put('/api/admin/commerce/subscriptions/b',json={'plan_id':pid,'status':'trial'}).status_code,404)
        with transaction() as db:self.assertEqual(one(db,'SELECT plan_id FROM service_subscriptions WHERE tenant_id=?',('a',))['plan_id'],pid)
        self.assertEqual(self.client.post('/api/admin/commerce/plans/'+pid+'/active',json={'active':True}).status_code,200)
        self.assertEqual(self.plans()[pid]['active'],1)
        self.assertEqual(self.client.post('/api/admin/commerce/plans/missing/active',json={'active':True}).status_code,404)

    def test_edit_can_move_existing_subscribers_to_the_new_version(self):
        pid=self.create(limits={'seats':4})
        self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':pid,'status':'trial'})
        r=self.client.patch('/api/admin/commerce/plans/'+pid,json={**BASE,'message_limit':50,'limits':{'seats':6}})
        self.assertEqual(r.json()['moved'],0)
        self.login();self.assertEqual(self.client.get('/api/v2/billing').json()['limits']['seats'],4)
        self.login('provider')
        r=self.client.patch('/api/admin/commerce/plans/'+pid,json={**BASE,'message_limit':50,'limits':{'seats':6},'migrate_subscribers':True})
        self.assertEqual((r.status_code,r.json()['moved'],r.json()['kept']),(200,1,0),r.text)
        self.login();b=self.client.get('/api/v2/billing').json();self.assertEqual((b['limits']['seats'],b['subscription']['status']),(6,'trial'))

    def test_moving_keeps_companies_whose_usage_exceeds_the_new_version(self):
        pid=self.create(limits={'seats':25})
        self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':pid,'status':'paused'})
        r=self.client.patch('/api/admin/commerce/plans/'+pid,json={**BASE,'limits':{'seats':1},'migrate_subscribers':True})
        self.assertEqual((r.json()['moved'],r.json()['kept']),(0,1),r.text)
        with transaction() as db:self.assertIn('"seats": 25',one(db,'SELECT snapshot FROM service_subscriptions WHERE tenant_id=?',('a',))['snapshot'])

    def test_companies_cannot_manage_the_catalogue(self):
        pid=self.create();self.login()
        self.assertIn(self.client.post('/api/admin/commerce/plans/'+pid+'/active',json={'active':False}).status_code,(401,403))
        self.assertIn(self.client.patch('/api/admin/commerce/plans/'+pid,json={**BASE,'migrate_subscribers':True}).status_code,(401,403))
        self.assertIn(self.client.post('/api/admin/commerce/plans',json=BASE).status_code,(401,403))

if __name__=='__main__':unittest.main()
