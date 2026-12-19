import json
import time
import unittest
import test_acceptance as base
import test_provider_dashboard as dash
from labbily.db import transaction, now

LIST = '/api/admin/companies'


class ProviderCompanies(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    seed = dash.ProviderDashboard.seed

    def get(self, path):
        self.login('provider')
        r = self.client.get(path)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_provider_only(self):
        for role in ['admin-a', 'sales-a', 'reader-a', 'admin-b']:
            self.login(role)
            self.assertEqual(self.client.get(LIST).status_code, 403, role)
            self.assertEqual(self.client.get(LIST + '/a').status_code, 403, role)

    def test_unknown_company_is_404(self):
        self.login('provider')
        self.assertEqual(self.client.get(LIST + '/missing').status_code, 404)

    def test_empty_shapes(self):
        data = self.get(LIST)
        self.assertEqual(data['summary']['total'], 2)
        row = next(c for c in data['companies'] if c['id'] == 'a')
        self.assertEqual((row['messages'], row['ai_cost'], row['channels'], row['attention'], row['subscription']), (0, '0.00', [], [], 'none'))
        self.assertEqual(len(row['series']), 30)
        detail = self.get(LIST + '/a')
        self.assertEqual(detail['company']['id'], 'a')
        self.assertEqual(detail['kpis']['messages'], {'value': 0, 'previous': 0})
        self.assertEqual(detail['channels'], [])
        self.assertEqual(detail['subscription'], {'status': 'none', 'plan': '', 'message_limit': 0})

    def test_list_aggregates_and_attention(self):
        self.seed()
        data = self.get(LIST)
        a = next(c for c in data['companies'] if c['id'] == 'a')
        b = next(c for c in data['companies'] if c['id'] == 'b')
        self.assertEqual((a['messages'], a['series'][-1], a['ai_cost'], a['channels'], a['plan'], a['subscription']), (3, 3, '1.25', ['whatsapp'], 'Starter', 'trial'))
        self.assertEqual(a['attention'], ['support'])
        self.assertEqual(a['support'], 1)
        self.assertGreaterEqual(a['users'], 1)
        self.assertEqual(sorted(b['attention']), ['channels', 'paused'])
        self.assertEqual(b['ai_cost'], '0.00')
        self.assertEqual(data['summary'], {'total': 2, 'active': 1, 'setup': 1, 'suspended': 0, 'attention': 2, 'new_month': 2})
        self.assertNotIn('secret-', json.dumps(data))

    def test_detail_is_scoped_to_one_company(self):
        self.seed()
        with transaction() as db:
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('acc-z','a','telegram','z:acc-z','telegram','v1','verified',?)", (now(),))
            db.execute("UPDATE service_subscriptions SET snapshot=? WHERE tenant_id='a'", (json.dumps({'limits': {'seats': 3}}),))
        d = self.get(LIST + '/a')
        self.assertEqual(d['company']['name'], 'Company a')
        self.assertTrue(d['company']['owner'])
        self.assertEqual({c['id'] for c in d['channels']}, {'acc-a', 'acc-z'})
        sources = {c['id']: c['source'] for c in d['channels']}
        self.assertEqual(sources, {'acc-a': 'meta', 'acc-z': 'zernio'})
        self.assertEqual(d['kpis']['messages']['value'], 3)
        self.assertEqual(d['kpis']['open_conversations'], 1)
        self.assertEqual(d['kpis']['ai_cost'], '1.25')
        self.assertEqual(d['kpis']['seats']['limit'], 3)
        self.assertEqual(d['subscription'], {'status': 'trial', 'plan': 'Starter', 'message_limit': 100})
        self.assertEqual(set(d['visibility']), {'meta', 'zernio'})
        self.assertNotIn('secret-', json.dumps(d))
        b = self.get(LIST + '/b')
        self.assertEqual([c['id'] for c in b['channels']], ['acc-b'])
        self.assertEqual(b['kpis']['messages']['value'], 0)

    def test_events_are_provider_actions_on_that_company(self):
        self.login('provider')
        r = self.client.patch('/api/admin/tenants/a', json={'status': 'active'})
        self.assertEqual(r.status_code, 200, r.text)
        with transaction() as db:
            db.execute("INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at) VALUES('tenant-own','a',NULL,'contact.deleted','x','private-detail',?)", (now(),))
        d = self.get(LIST + '/a')
        actions = [e['action'] for e in d['events']]
        self.assertIn('tenant.status', actions)
        self.assertNotIn('contact.deleted', actions)
        self.assertEqual(set(d['events'][0]), {'action', 'created_at', 'actor_name'})
        self.assertEqual(self.get(LIST + '/b')['events'], [])

    def test_events_include_visibility_and_delegated_actions(self):
        # Security review (P15 gates): visibility changes listing several companies and delegated actions logged
        # in the company's own audit were missing from the company page.
        self.login('provider')
        with transaction() as db:
            db.execute("INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at) VALUES('vis','',NULL,'provider.channel_visibility','zernio','selected:b,a',?)".replace("''","NULL",1), (now(),))
            db.execute("INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at) VALUES('del','a',NULL,'zernio.pause','a','provider_delegated',?)", (now(),))
            db.execute("INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at) VALUES('vis-c','',NULL,'provider.channel_visibility','zernio','selected:ab',?)".replace("''","NULL",1), (now(),))
        actions = [e['action'] for e in self.get(LIST + '/a')['events']]
        self.assertEqual(actions.count('provider.channel_visibility'), 1)
        self.assertIn('zernio.pause', actions)
        self.assertNotIn('zernio.pause', [e['action'] for e in self.get(LIST + '/b')['events']])


if __name__ == '__main__':
    unittest.main()
