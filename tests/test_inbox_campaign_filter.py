"""P10.9 IN-03: the inbox filters by the campaign a conversation came from, inside the organization only."""
import time
import unittest

import test_acceptance as baseline
from labbily.db import now, one, transaction, uid


class CampaignFilter(unittest.TestCase):
    setUp = baseline.Acceptance.setUp
    tearDown = baseline.Acceptance.tearDown
    login = baseline.Acceptance.login

    def conversation(self, tenant='a'):
        account, identity, ticket = 'wa-' + tenant, uid(), uid()
        with transaction() as db:
            if not one(db, 'SELECT id FROM service_accounts WHERE id=?', (account,)):
                db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,'whatsapp',?,'WA','v26.0','verified',?)", (account, tenant, account, now()))
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)', (identity, tenant, account, uid(), 'Sara', now()))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,category,team,source,last_customer_at,created_at,updated_at) VALUES(?,?,?,'general','support','whatsapp',?,?,?)",
                       (ticket, tenant, identity, int(time.time()), int(time.time()), int(time.time())))
        return ticket

    def test_campaign_filter_matches_exactly_and_stays_in_the_organization(self):
        ramadan, other = self.conversation(), self.conversation()
        foreign = self.conversation('b')
        with transaction() as db:
            for ticket, name in ((ramadan, 'Ramadan offer'), (other, 'Ramadan offer 2'), (foreign, 'Ramadan offer')):
                db.execute('UPDATE service_tickets SET campaign=? WHERE id=?', (name, ticket))
        self.login()
        found = self.client.get('/api/v2/tickets', params={'campaign': 'Ramadan offer'})
        self.assertEqual(found.status_code, 200, found.text)
        self.assertEqual([t['id'] for t in found.json()], [ramadan])
        self.assertEqual(len(self.client.get('/api/v2/tickets').json()), 2)
        self.assertEqual(self.client.get('/api/v2/tickets', params={'campaign': 'x' * 121}).status_code, 422)
        self.login('admin-b')
        self.assertEqual([t['id'] for t in self.client.get('/api/v2/tickets', params={'campaign': 'Ramadan offer'}).json()], [foreign])

    def test_saved_filter_keeps_the_campaign(self):
        self.login()
        saved = self.client.post('/api/v2/inbox-views', json={'name': 'Ramadan', 'criteria': {'campaign': 'Ramadan offer'}})
        self.assertEqual(saved.status_code, 201, saved.text)
        views = self.client.get('/api/v2/inbox-views').json()
        self.assertEqual(views[0]['criteria']['campaign'], 'Ramadan offer')


if __name__ == '__main__':
    unittest.main()
