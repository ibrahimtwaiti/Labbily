"""R11 account and member profiles: own details, availability that routing obeys, admin-only organization fields,
teams and channel access, and two-organization isolation."""
import os
import time
import unittest

from cryptography.fernet import Fernet

from labbily.db import now, one, rows, transaction, uid
from labbily.identity import create_account
from tests import test_acceptance as base


class MemberProfiles(unittest.TestCase):
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ.update(LABBILY_TOKEN_ENCRYPTION_KEY=Fernet.generate_key().decode())
        with transaction() as db:
            create_account(db, 'sales-a2', 'a', 'sales-a2@example.test', 'sales-a2', base.HASH, 'sales', now())
            for aid, tid, pid in [('acc-1', 'a', '901'), ('acc-2', 'a', '902'), ('acc-b', 'b', '903')]:
                db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',
                           (aid, tid, 'messenger', pid, 'Account ' + aid, 'v26.0', 'verified', now()))

    def team(self, name, members, routing='least_loaded'):
        r = self.client.post('/api/v2/workspace/teams', json={'name': name, 'members': members, 'routing': routing})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()['id']

    def ticket(self, account='acc-1'):
        ident, identity = uid(), uid()
        with transaction() as db:
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)',
                       (identity, 'a', account, uid(), 'Customer', now()))
            db.execute('INSERT INTO service_tickets(id,tenant_id,identity_id,category,team,source,last_customer_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
                       (ident, 'a', identity, 'general', 'support', 'messenger', 0, int(time.time()), int(time.time())))
        return ident

    def route(self, team, account='acc-1'):
        ident = self.ticket(account)
        with transaction() as db:
            version = one(db, 'SELECT version FROM service_tickets WHERE id=?', (ident,))['version']
        r = self.client.post(f'/api/v2/tickets/{ident}/route', json={'team_id': team, 'version': version})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()['assignee_id']

    def test_own_profile_saves_personal_details_and_refuses_organization_fields(self):
        self.login('sales-a')
        me = self.client.get('/api/v2/me/profile').json()
        self.assertEqual((me['email'], me['role'], me['own'], me['can_edit_organization']), ('sales-a@example.test', 'sales', True, False))
        r = self.client.put('/api/v2/me/profile', json={'name': ' Sara  Ali ', 'phone': '+44 7700 900123', 'phone_country': 'GB', 'job_title': 'Agent', 'locale': 'en'})
        self.assertEqual(r.status_code, 200, r.text)
        saved = self.client.get('/api/v2/me/profile').json()
        self.assertEqual((saved['name'], saved['phone'], saved['phone_country'], saved['job_title'], saved['locale']),
                         ('Sara Ali', '+447700900123', 'GB', 'Agent', 'en'))
        self.assertEqual(self.client.put('/api/v2/me/profile', json={'phone_country': 'FR'}).json()['detail'], 'phone_country_mismatch')
        for field in ({'conversation_limit': 99}, {'teams': []}, {'channels': ['acc-1']}, {'email': 'x@example.test'}, {'role': 'admin'}):
            self.assertEqual(self.client.put('/api/v2/me/profile', json=field).status_code, 422, field)
        self.assertEqual(self.client.put('/api/v2/workspace/members/sales-a/profile', json={'conversation_limit': 99}).status_code, 403)
        self.assertEqual(self.client.get('/api/v2/workspace/members/admin-a/profile').status_code, 403)

    def test_availability_is_real_routing_obeys_it_and_login_default_applies(self):
        self.login('admin-a')
        team = self.team('Sales', ['sales-a', 'sales-a2'])
        self.login('sales-a')
        self.assertEqual(self.client.put('/api/v2/me/availability', json={'accepting': False}).status_code, 200)
        self.assertFalse(self.client.get('/api/me').json()['accepting'])
        self.login('admin-a')
        for _ in range(2):
            self.assertEqual(self.route(team), 'sales-a2')
        # A member's own limit caps their load: sales-a2 has two open conversations and a limit of two.
        self.assertEqual(self.client.put('/api/v2/workspace/members/sales-a2/profile', json={'conversation_limit': 2, 'accept_on_login': 'on'}).status_code, 200)
        self.assertEqual(self.client.put('/api/v2/workspace/members/sales-a/profile', json={'accept_on_login': 'on'}).status_code, 200)
        self.assertIsNone(self.route(team))
        # Logging in with "accept on login" turns availability back on.
        self.login('sales-a')
        self.assertTrue(self.client.get('/api/me').json()['accepting'])
        self.login('admin-a')
        self.assertEqual(self.route(team), 'sales-a')

    def test_roles_that_receive_no_conversations_have_no_switch(self):
        self.login('reader-a')
        self.assertFalse(self.client.get('/api/me').json()['assignable'])
        self.assertEqual(self.client.put('/api/v2/me/availability', json={'accepting': True}).status_code, 403)

    def test_admin_edits_teams_channel_access_and_limits_within_the_organization(self):
        self.login('admin-a')
        support = self.team('Support', [], routing='none')
        r = self.client.put('/api/v2/workspace/members/sales-a/profile',
                            json={'job_title': 'Lead', 'conversation_limit': 5, 'teams': [support], 'channels': ['acc-1'], 'primary_account_id': 'acc-1'})
        self.assertEqual(r.status_code, 200, r.text)
        member = self.client.get('/api/v2/workspace/members/sales-a/profile').json()
        self.assertEqual((member['job_title'], member['conversation_limit'], member['primary_account_id']), ('Lead', 5, 'acc-1'))
        self.assertEqual([t['id'] for t in member['teams'] if t['member']], [support])
        grants = {c['id']: c for c in member['channels']}
        self.assertTrue(grants['acc-1']['granted'] and grants['acc-1']['restricted'])
        self.assertFalse(grants['acc-2']['granted'])
        self.assertNotIn('acc-b', grants)
        # The grant is enforced: another sales member no longer sees conversations on acc-1.
        restricted = self.ticket('acc-1')
        self.login('sales-a2')
        self.assertNotIn(restricted, {t['id'] for t in self.client.get('/api/v2/tickets').json()})
        self.login('admin-a')
        for bad in ({'channels': ['acc-b']}, {'teams': ['missing']}, {'primary_account_id': 'acc-b'}, {'conversation_limit': -1}):
            self.assertEqual(self.client.put('/api/v2/workspace/members/sales-a/profile', json=bad).status_code, 422, bad)
        self.assertEqual(self.client.put('/api/v2/workspace/members/reader-a/profile', json={'channels': ['acc-1']}).status_code, 422)
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/workspace/members/sales-a/profile').status_code, 404)
        self.assertEqual(self.client.put('/api/v2/workspace/members/sales-a/profile', json={'job_title': 'x'}).status_code, 404)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT job_title FROM users WHERE id=?', ('sales-a',))['job_title'], 'Lead')
            self.assertTrue(rows(db, "SELECT * FROM audit WHERE action='member.profile.updated'"))


if __name__ == '__main__':
    unittest.main()
