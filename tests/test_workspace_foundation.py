import json
import os
import time
import unittest

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

import test_acceptance as base
from labbily import email_verification as mail, service
from labbily.access_policy import notify
from labbily.identity import create_account
from labbily.db import now, one, rows, transaction, uid
from labbily.main import app
from labbily.service_oauth import cipher


class WorkspaceFoundation(unittest.TestCase):
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ.update(LABBILY_TOKEN_ENCRYPTION_KEY=Fernet.generate_key().decode(), LABBILY_EMAIL_MODE='local')
        with transaction() as db:
            for ident, role in [('sup-a', 'supervisor'), ('sup-a2', 'supervisor'), ('sales-a2', 'sales')]:
                create_account(db, *(ident, 'a', ident + '@example.test', ident, base.HASH, role, now()))
            for aid, tid, pid in [('acc-1', 'a', '901'), ('acc-2', 'a', '902'), ('acc-b', 'b', '903')]:
                db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',
                           (aid, tid, 'messenger', pid, 'Account ' + aid, 'v26.0', 'verified', now()))

    def ticket(self, account, team='support', assignee=None, tenant='a'):
        ident, identity = uid(), uid()
        with transaction() as db:
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)',
                       (identity, tenant, account, uid(), 'Customer', now()))
            db.execute('INSERT INTO service_tickets(id,tenant_id,identity_id,category,team,source,assignee_id,last_customer_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
                       (ident, tenant, identity, 'general', team, 'messenger', assignee, 0, int(time.time()), int(time.time())))
        return ident

    def visible(self):
        return {t['id'] for t in self.client.get('/api/v2/tickets').json()}

    def team(self, name, members, manager=None, routing='none'):
        r = self.client.post('/api/v2/workspace/teams', json={'name': name, 'members': members, 'manager_id': manager, 'routing': routing})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()['id']

    def test_channel_grants_restrict_every_ticket_reader(self):
        restricted, open_ticket = self.ticket('acc-1'), self.ticket('acc-2')
        self.login()
        support = self.team('Support', ['sup-a2'])
        self.assertEqual(self.client.put('/api/v2/workspace/channel-grants/acc-1', json={'users': ['sales-a2']}).status_code, 200)
        listing = {a['id']: a for a in self.client.get('/api/v2/workspace/channel-grants').json()}
        self.assertTrue(listing['acc-1']['restricted']); self.assertFalse(listing['acc-2']['restricted'])
        self.assertNotIn('acc-b', listing)
        self.assertEqual(self.visible(), {restricted, open_ticket})  # admins are never restricted
        self.login('sup-a')
        self.assertEqual(self.visible(), {open_ticket})
        for path in ('', '/customer-timeline', '/copilot'):
            self.assertEqual(self.client.get(f'/api/v2/tickets/{restricted}{path}').status_code, 404, path)
        self.assertEqual(self.client.post(f'/api/v2/tickets/{restricted}/seen', json={}).status_code, 404)
        # A team grant opens the channel to that team's members only.
        self.login()
        self.client.put('/api/v2/workspace/channel-grants/acc-1', json={'users': ['sales-a2'], 'teams': [support]}).raise_for_status()
        self.login('sup-a2')
        self.assertIn(restricted, self.visible())
        self.login('sup-a')
        self.assertNotIn(restricted, self.visible())
        # Assignment and mentions require channel access.
        self.login()
        version = self.client.get(f'/api/v2/tickets/{restricted}').json()
        body = {k: version[k] for k in ('status', 'priority', 'category', 'team', 'language')} | {'version': version['version'], 'summary': '', 'resolution_code': ''}
        self.assertEqual(self.client.patch(f'/api/v2/tickets/{restricted}', json={**body, 'assignee_id': 'sales-a'}).status_code, 422)
        self.assertEqual(self.client.patch(f'/api/v2/tickets/{restricted}', json={**body, 'assignee_id': 'sales-a2'}).status_code, 200)
        note = self.client.post(f'/api/v2/tickets/{restricted}/messages', json={'direction': 'note', 'body': 'Look', 'mention_id': 'sup-a', 'version': version['version'] + 1}, headers={'Idempotency-Key': 'k' * 20})
        self.assertEqual(note.status_code, 422, note.text)
        self.login('sales-a2')
        self.assertEqual(self.client.get('/api/v2/notifications').json()['items'][0]['kind'], 'assignment')
        # Grants are validated against the caller's tenant.
        self.login('admin-b')
        self.assertEqual(self.client.put('/api/v2/workspace/channel-grants/acc-1', json={'users': []}).status_code, 404)
        self.assertEqual(self.client.put('/api/v2/workspace/channel-grants/acc-b', json={'users': ['sales-a']}).status_code, 422)
        self.assertEqual(self.client.put('/api/v2/workspace/channel-grants/acc-b', json={'teams': [support]}).status_code, 404)
        self.login('sup-a')
        self.assertEqual(self.client.get('/api/v2/workspace/channel-grants').status_code, 403)
        # Clearing grants reopens the channel.
        self.login()
        self.assertFalse(self.client.put('/api/v2/workspace/channel-grants/acc-1', json={}).json()['restricted'])
        self.login('sup-a')
        self.assertIn(restricted, self.visible())

    def test_mentions_reach_only_eligible_active_teammates_of_the_tenant(self):
        ticket = self.ticket('acc-2')
        with transaction() as db:
            create_account(db, *('sup-off', 'a', 'sup-off@example.test', 'sup-off', base.HASH, 'supervisor', now()))
            db.execute("UPDATE users SET active=0 WHERE id='sup-off'")
        self.login()

        def note(mention, n):
            version = self.client.get(f'/api/v2/tickets/{ticket}').json()['version']
            return self.client.post(f'/api/v2/tickets/{ticket}/messages', headers={'Idempotency-Key': f'mention-{n:02d}'.ljust(20, 'x')},
                                    json={'direction': 'note', 'body': 'Look', 'mention_id': mention, 'version': version})

        start = self.client.get(f'/api/v2/tickets/{ticket}').json()['version']
        # Another tenant's admin, an unknown id, an inactive supervisor, roles without inbox access, and a sales
        # member who is not the assignee are all refused, and a refused note leaves the ticket untouched.
        for n, mention in enumerate(['admin-b', 'missing-user', 'sup-off', 'services-a', 'reader-a', 'sales-a']):
            response = note(mention, n)
            self.assertEqual(response.status_code, 422, mention)
            self.assertEqual(response.json()['detail'], 'mention_requires_ticket_access', mention)
        self.assertEqual(self.client.get(f'/api/v2/tickets/{ticket}').json()['version'], start)
        self.assertEqual(note('sup-a2', 10).status_code, 201)
        with transaction() as db:
            kinds = {(r['user_id'], r['kind']) for r in rows(db, "SELECT user_id,kind FROM notifications WHERE kind='mention'")}
        self.assertEqual(kinds, {('sup-a2', 'mention')})

    def test_team_manager_sees_own_team_only(self):
        own, member, other, mine = (self.ticket('acc-2', 'Support'), self.ticket('acc-2', 'booking', 'sales-a'),
                                    self.ticket('acc-2', 'booking'), self.ticket('acc-2', 'booking', 'sup-a'))
        self.login()
        self.assertEqual(self.client.post('/api/v2/workspace/teams', json={'name': 'X', 'members': ['sales-a'], 'manager_id': 'sales-a'}).status_code, 422)
        self.assertEqual(self.client.post('/api/v2/workspace/teams', json={'name': 'X', 'members': ['sales-a'], 'manager_id': 'sup-a'}).status_code, 422)
        self.team('Support', ['sup-a', 'sales-a'], 'sup-a')
        self.login('sup-a')
        self.assertEqual(self.visible(), {own, member, mine})
        self.assertEqual(self.client.get(f'/api/v2/tickets/{other}').status_code, 404)
        self.login('sup-a2')  # manages no team: tenant-wide view is unchanged
        self.assertEqual(self.visible(), {own, member, other, mine})

    def test_round_robin_least_loaded_availability_and_fallback(self):
        self.login()
        team = self.team('Support', ['sales-a', 'sales-a2', 'sup-a'], 'sup-a', 'round_robin')
        tickets = [self.ticket('acc-2', 'booking') for _ in range(4)]

        def route(ident):
            version = self.client.get(f'/api/v2/tickets/{ident}').json()['version']
            r = self.client.post(f'/api/v2/tickets/{ident}/route', json={'team_id': team, 'version': version})
            self.assertEqual(r.status_code, 200, r.text)
            return r.json()['assignee_id']
        self.assertEqual([route(t) for t in tickets[:3]], ['sales-a', 'sales-a2', 'sup-a'])
        # Availability: members set their own, the manager may set anyone's, others may not.
        self.login('sales-a2')
        self.assertEqual(self.client.put(f'/api/v2/workspace/teams/{team}/availability', json={'user_id': 'sales-a', 'available': False}).status_code, 403)
        self.client.put(f'/api/v2/workspace/teams/{team}/availability', json={'user_id': 'sales-a2', 'available': False}).raise_for_status()
        self.login('sup-a')
        self.client.put(f'/api/v2/workspace/teams/{team}/availability', json={'user_id': 'sup-a', 'available': False}).raise_for_status()
        self.login()
        self.assertEqual(route(tickets[3]), 'sales-a')
        self.assertEqual(sorted(self.client.get('/api/v2/workspace/teams').json()[0]['unavailable']), ['sales-a2', 'sup-a'])
        # Channel access and capacity are part of eligibility; none eligible means unassigned.
        self.client.put('/api/v2/workspace/channel-grants/acc-1', json={'users': ['sales-a2']}).raise_for_status()
        self.assertIsNone(route(self.ticket('acc-1', 'booking')))
        with transaction() as db:
            db.execute("INSERT INTO service_settings(tenant_id,settings,updated_at) VALUES('a',?,0)", (json.dumps({'max_active': 2}),))
        self.assertIsNone(route(self.ticket('acc-2', 'booking')))  # sales-a already holds 2 open tickets
        # Least loaded picks the member with fewest open tickets.
        with transaction() as db:
            db.execute("UPDATE workspace_teams SET routing='least_loaded' WHERE id=?", (team,))
            db.execute('UPDATE workspace_team_members SET available=1 WHERE team_id=?', (team,))
            db.execute("DELETE FROM service_settings WHERE tenant_id='a'")
        # Open loads: sales-a 2, sales-a2 1, sup-a 1; ties break on member id.
        self.assertEqual(route(self.ticket('acc-2', 'booking')), 'sales-a2')
        self.login('sales-a')
        self.assertEqual(self.client.post(f'/api/v2/tickets/{tickets[0]}/route', json={'team_id': team, 'version': 0}).status_code, 403)
        self.login('admin-b')
        self.assertEqual(self.client.post(f'/api/v2/tickets/{tickets[0]}/route', json={'team_id': team, 'version': 0}).status_code, 404)

    def test_inbound_ticket_routes_through_matching_team(self):
        self.login()
        self.team('support', ['sales-a', 'sales-a2'], routing='round_robin')
        for sender in ('801', '802'):
            payload = {'object': 'page', 'entry': [{'id': '902', 'messaging': [{'sender': {'id': sender}, 'recipient': {'id': '902'},
                       'timestamp': int(time.time() * 1000), 'message': {'mid': 'm' + sender, 'text': 'hello'}}]}]}
            service.persist_events('messenger', payload)
            service.process_event()
        with transaction() as db:
            owners = [r['assignee_id'] for r in rows(db, "SELECT assignee_id FROM service_tickets WHERE team='support' ORDER BY created_at,assignee_id")]
        self.assertEqual(sorted(owners), ['sales-a', 'sales-a2'])

    def test_tag_catalogue_rename_delete_and_isolation(self):
        self.login()
        with transaction() as db:
            for ident, tags in [('c1', 'VIP, lead'), ('c2', 'vip'), ('c3', 'lead, Gold')]:
                db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,?,?)', (ident, 'a', ident, '+96650000000' + ident[1], tags, now()))
            db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,?,?)', ('cb', 'b', 'cb', '+966500000009', 'VIP', now()))
        created = self.client.post('/api/v2/workspace/tags', json={'name': 'VIP', 'color': 'amber'})
        self.assertEqual(created.status_code, 201, created.text)
        tag = created.json()['id']
        self.assertEqual(self.client.post('/api/v2/workspace/tags', json={'name': ' vip '}).status_code, 409)
        self.assertEqual(self.client.post('/api/v2/workspace/tags', json={'name': 'a,b'}).status_code, 422)
        listing = self.client.get('/api/v2/workspace/tags').json()
        self.assertEqual(listing['items'][0]['contacts'], 2)
        self.assertEqual(listing['unmanaged'][0], {'name': 'lead', 'contacts': 2})
        gold = self.client.post('/api/v2/workspace/tags', json={'name': 'Gold'}).json()['id']
        self.assertEqual(self.client.put(f'/api/v2/workspace/tags/{tag}', json={'name': 'gold', 'revision': 1}).status_code, 409)
        r = self.client.put(f'/api/v2/workspace/tags/{tag}', json={'name': 'Premium', 'color': 'amber', 'revision': 1})
        self.assertEqual(r.json()['contacts_updated'], 2)
        self.assertEqual(self.client.put(f'/api/v2/workspace/tags/{tag}', json={'name': 'Again', 'revision': 1}).status_code, 409)
        self.client.request('DELETE', f'/api/v2/workspace/tags/{gold}', json={}).raise_for_status()
        with transaction() as db:
            got = {r['id']: (r['tags'], r['name']) for r in rows(db, 'SELECT id,tags,name FROM contacts')}
        self.assertEqual(got['c1'], ('Premium, lead', 'c1'))
        self.assertEqual(got['c2'], ('Premium', 'c2'))
        self.assertEqual(got['c3'], ('lead', 'c3'))
        self.assertEqual(got['cb'][0], 'VIP')  # other tenant untouched
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/workspace/tags').json()['items'], [])
        self.assertEqual(self.client.request('DELETE', f'/api/v2/workspace/tags/{tag}', json={}).status_code, 404)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/workspace/tags').status_code, 200)
        self.assertEqual(self.client.post('/api/v2/workspace/tags', json={'name': 'New'}).status_code, 403)

    def test_notifications_dedupe_mute_and_quiet_hours(self):
        with transaction() as db:
            self.assertTrue(notify(db, 'sales-a', 'One', 'e1', 'assignment', 'k1'))
            self.assertFalse(notify(db, 'sales-a', 'One again', 'e1', 'assignment', 'k1'))
            db.execute('INSERT INTO inbox_preferences(user_id,mentions,muted_until) VALUES(?,1,?)', ('sales-a', int(time.time()) + 600))
            notify(db, 'sales-a', 'Muted', 'e2', 'assignment', 'k2')
        self.login('sales-a')
        data = self.client.get('/api/v2/notifications').json()
        self.assertEqual(data['unread'], 2)  # mute keeps the count
        self.assertEqual({i['title']: i['silent'] for i in data['items']}, {'One': 0, 'Muted': 1})
        p = '/api/v2/workspace/notifications'
        self.assertEqual(self.client.put(p, json={'mentions': True, 'muted_until': int(time.time()) + 40 * 86400}).status_code, 422)
        self.client.put(p, json={'mentions': True, 'muted_until': 0}).raise_for_status()
        self.assertEqual(self.client.get(p).json()['muted_until'], 0)

    def reset_token(self, address):
        with transaction() as db:
            job = one(db, "SELECT j.ciphertext FROM email_jobs j JOIN users u ON u.id=j.user_id WHERE u.email=? AND j.kind='password_reset' ORDER BY j.created_at DESC LIMIT 1", (address,))
        if not job:
            return None
        mail.process_email()
        with transaction() as db:
            job = one(db, "SELECT j.ciphertext,j.state FROM email_jobs j JOIN users u ON u.id=j.user_id WHERE u.email=? AND j.kind='password_reset' AND j.state<>'superseded' ORDER BY j.created_at DESC LIMIT 1", (address,))
        self.assertEqual(job['state'], 'local')
        return json.loads(cipher().decrypt(job['ciphertext'].encode()))['url'].split('#')[1]

    def test_password_reset_is_uniform_single_use_and_revokes_sessions(self):
        self.login('sales-a')
        old_session = dict(self.client.cookies)
        guest = TestClient(app)
        guest.headers.update({'Origin': 'http://localhost:8000'})
        for address in ('sales-a@example.test', 'nobody@example.test', 'provider@example.test'):
            r = guest.post('/api/auth/password-reset', json={'email': address})
            self.assertEqual((r.status_code, r.json()), (202, {'status': 'reset_requested_if_eligible'}))
        self.assertIsNone(self.reset_token('nobody@example.test'))
        self.assertIsNone(self.reset_token('provider@example.test'))
        token = self.reset_token('sales-a@example.test')
        self.assertEqual(guest.post('/api/auth/password-reset/complete', json={'token': token, 'password': 'short'}).status_code, 422)
        r = guest.post('/api/auth/password-reset/complete', json={'token': token, 'password': 'brand-new-password-123'})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(guest.post('/api/auth/password-reset/complete', json={'token': token, 'password': 'brand-new-password-456'}).status_code, 409)
        self.assertEqual(self.client.get('/api/me').status_code, 401)  # the old session was revoked
        self.assertTrue(old_session)
        self.assertEqual(guest.post('/api/auth/login', json={'email': 'sales-a@example.test', 'password': base.PASSWORD}).status_code, 401)
        self.assertEqual(guest.post('/api/auth/login', json={'email': 'sales-a@example.test', 'password': 'brand-new-password-123'}).status_code, 200)
        # A newer request supersedes the older token, and expired tokens fail.
        guest.post('/api/auth/password-reset', json={'email': 'admin-a@example.test'})
        first = self.reset_token('admin-a@example.test')
        guest.post('/api/auth/password-reset', json={'email': 'admin-a@example.test'})
        second = self.reset_token('admin-a@example.test')
        self.assertEqual(guest.post('/api/auth/password-reset/complete', json={'token': first, 'password': 'brand-new-password-789'}).status_code, 409)
        with transaction() as db:
            db.execute("UPDATE password_resets SET expires_at=1 WHERE user_id='admin-a'")
        self.assertEqual(guest.post('/api/auth/password-reset/complete', json={'token': second, 'password': 'brand-new-password-789'}).status_code, 409)
        with transaction() as db:
            self.assertNotIn(second, json.dumps(rows(db, 'SELECT * FROM audit')))
        guest.close()


if __name__ == '__main__':
    unittest.main()
