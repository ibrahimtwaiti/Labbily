import time
import unittest
import test_acceptance as base
from labbily.db import transaction, now

URL = '/api/admin/dashboard'


class ProviderDashboard(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def get(self, query=''):
        self.login('provider')
        r = self.client.get(URL + query)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def seed(self):
        clock = int(time.time())
        with transaction() as db:
            db.execute("UPDATE tenants SET status='active' WHERE id='a'")
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('acc-a','a','whatsapp','p1','A','v1','verified',?)", (now(),))
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('acc-b','b','instagram','p2','B','v1','reauthorize',?)", (now(),))
            db.execute("INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES('id-a','a','acc-a','u1','Customer',?)", (now(),))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at) VALUES('t-a','a','id-a',?,?)", (clock, clock))
            for i, direction in enumerate(['in', 'in', 'out', 'note']):
                db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
                           (f'm{i}', 'a', 't-a', 'acc-a', direction, 'secret-body-text', 'received', clock, clock))
            db.execute("INSERT INTO service_events(id,account_id,event_key,payload,state,received_at) VALUES('ev','acc-a','k','secret-payload','dead',?)", (clock,))
            db.execute("INSERT INTO agent_meter(id,tenant_id,operation,model,input_tokens,output_tokens,estimated_usd,created_at) VALUES('c1','a','reply','m',1,1,'1.25',?)", (now(),))
            db.execute("INSERT INTO agent_meter(id,tenant_id,operation,model,input_tokens,output_tokens,estimated_usd,created_at) VALUES('c2','a','reply','m',1,1,NULL,?)", (now(),))
            db.execute("INSERT INTO agent_meter(id,tenant_id,operation,model,input_tokens,output_tokens,estimated_usd,created_at) VALUES('c3','b','reply','m',1,1,'',?)", (now(),))
            db.execute("INSERT INTO service_plans VALUES('plan','Starter','SAR',0,100,1,?)", (now(),))
            db.execute("INSERT INTO service_subscriptions VALUES('a','plan','{}','trial',?)", (now(),))
            db.execute("INSERT INTO service_subscriptions VALUES('b','plan','{}','paused',?)", (now(),))
            db.execute("INSERT INTO service_registrations(tenant_id,user_id,status,terms_version,created_at) SELECT 'b',id,'pending','v1',? FROM users WHERE email='admin-b@example.test'", (now(),))
            db.execute("INSERT INTO support_tickets(id,tenant_id,requester_id,reference,kind,subject,status,created_at,updated_at) SELECT 'st','a',id,'S-1','problem','secret-subject','open',?,? FROM users WHERE email='admin-a@example.test'", (clock * 1000, clock * 1000))

    def test_provider_only(self):
        for role in ['admin-a', 'sales-a', 'reader-a']:
            self.login(role)
            self.assertEqual(self.client.get(URL).status_code, 403, role)

    def test_empty_period_shapes_and_days_clamp(self):
        data = self.get('?days=7')
        self.assertEqual(data['period']['days'], 7)
        for key in ['companies', 'new_companies', 'messages', 'ai_cost']:
            self.assertEqual(len(data['kpis'][key]['series']), 7, key)
        self.assertEqual(data['kpis']['messages']['value'], 0)
        self.assertEqual(len(data['trend']['inbound']), 7)
        self.assertEqual(self.get('?days=13')['period']['days'], 30)
        self.assertEqual(self.get('?days=abc')['period']['days'], 30)
        self.assertEqual(data['kpis']['ai_cost']['value'], '0.00')
        self.assertIsNone(data['kpis']['ai_cost']['top'])

    def test_aggregates_from_stored_rows(self):
        self.seed()
        data = self.get()
        k = data['kpis']
        self.assertEqual(k['companies']['value'], 1)
        self.assertEqual(k['companies']['total'], 2)
        self.assertEqual(k['companies']['series'][-1], 2)
        self.assertEqual(k['new_companies']['value'], 2)
        self.assertEqual(k['messages']['value'], 3)
        self.assertEqual(data['trend']['inbound'][-1], 2)
        self.assertEqual(data['trend']['outbound'][-1], 1)
        self.assertEqual(k['ai_cost']['value'], '1.25')
        self.assertEqual(k['ai_cost']['top'], {'id': 'a', 'name': 'Company a'})
        self.assertEqual(data['subscriptions'], {'trial': 1, 'paused': 1, 'none': 0, 'suspended': 0})
        att = data['attention']
        self.assertEqual(att['channels'], {'count': 1, 'tenants': ['Company b']})
        self.assertEqual(att['failures']['count'], 1)
        self.assertEqual(att['registrations']['count'], 1)
        self.assertEqual(att['support']['count'], 1)
        self.assertEqual(att['paused'], {'count': 1, 'tenants': ['Company b']})
        first = data['companies'][0]
        self.assertEqual((first['id'], first['plan'], first['subscription'], first['channels']), ('a', 'Starter', 'trial', ['whatsapp']))
        self.assertIsNotNone(first['last_activity'])
        self.assertIn({'queue': 'inbound', 'state': 'dead', 'count': 1}, data['operations'])
        self.assertNotIn('secret-', self.client.get(URL).text)

    def test_suspended_wins_in_subscription_ring(self):
        self.seed()
        with transaction() as db:
            db.execute("UPDATE tenants SET status='suspended' WHERE id='b'")
        self.assertEqual(self.get()['subscriptions'], {'trial': 1, 'paused': 0, 'none': 0, 'suspended': 1})


if __name__ == '__main__':
    unittest.main()
