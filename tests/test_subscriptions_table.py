import unittest
import test_acceptance as base
from labbily.db import transaction
from labbily.saas import period

BASE={'name':'Growth','currency':'SAR','monthly_amount_minor':29900,'message_limit':100}

class SubscriptionsTable(unittest.TestCase):
    setUp=base.Acceptance.setUp
    tearDown=base.Acceptance.tearDown
    login=base.Acceptance.login

    def plan(self,**extra):
        self.login('provider')
        r=self.client.post('/api/admin/commerce/plans',json={**BASE,**extra});self.assertEqual(r.status_code,201,r.text)
        return r.json()['id']

    def rows(self):
        r=self.client.get('/api/admin/commerce/subscriptions');self.assertEqual(r.status_code,200,r.text)
        return {c['id']:c for c in r.json()['companies']}

    def test_every_company_is_listed_with_plan_usage_and_limits(self):
        pid=self.plan(limits={'seats':10,'channels':5,'meta_accounts':4})
        self.assertEqual(self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':pid,'status':'trial'}).status_code,200)
        with transaction() as db:db.execute("INSERT INTO service_usage_counters VALUES('a',?,'outbound_messages',42)",(period(),))
        rows=self.rows()
        self.assertIsNone(rows['b']['subscription'])
        a=rows['a'];s=a['subscription']
        self.assertEqual((a['name'],s['plan_id'],s['plan'],s['status'],s['billing_cycle'],s['outdated']),('Company a',pid,'Growth','trial','monthly',False))
        self.assertEqual((s['amount_minor'],s['currency']),(29900,'SAR'))
        self.assertEqual(a['usage']['messages'],{'used':42,'limit':100})
        self.assertEqual(a['usage']['seats'],{'used':4,'limit':10})
        self.assertEqual(a['usage']['channels']['limit'],5)
        self.assertEqual(a['usage']['meta_accounts']['limit'],4)
        self.assertEqual(rows['b']['usage']['seats']['limit'],None)

    def test_an_edited_plan_marks_older_copies_until_moved(self):
        pid=self.plan()
        self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':pid,'status':'trial'})
        self.client.patch('/api/admin/commerce/plans/'+pid,json={**BASE,'message_limit':200})
        self.assertTrue(self.rows()['a']['subscription']['outdated'])
        self.client.patch('/api/admin/commerce/plans/'+pid,json={**BASE,'message_limit':200,'migrate_subscribers':True})
        self.assertFalse(self.rows()['a']['subscription']['outdated'])

    def test_yearly_billing_needs_a_yearly_price_and_uses_it(self):
        plain=self.plan()
        r=self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':plain,'status':'trial','billing_cycle':'yearly'})
        self.assertEqual((r.status_code,r.json().get('detail')),(422,'yearly_price_missing'))
        yearly=self.plan(yearly_monthly_minor=23900)
        self.assertEqual(self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':yearly,'status':'paused','billing_cycle':'yearly'}).status_code,200)
        s=self.rows()['a']['subscription'];self.assertEqual((s['billing_cycle'],s['amount_minor'],s['status']),('yearly',23900,'paused'))
        self.assertEqual(self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':yearly,'status':'trial'}).status_code,200)
        self.assertEqual(self.rows()['a']['subscription']['billing_cycle'],'monthly')
        self.assertEqual(self.client.put('/api/admin/commerce/subscriptions/a',json={'plan_id':yearly,'status':'trial','billing_cycle':'weekly'}).status_code,422)

    def test_companies_cannot_read_the_subscriptions_list(self):
        self.login()
        self.assertIn(self.client.get('/api/admin/commerce/subscriptions').status_code,(401,403))

if __name__=='__main__':unittest.main()
