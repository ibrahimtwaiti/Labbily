"""P1 closure: WS-04 checklist, WS-06 release on deactivation, WS-08 scoped reports and
legacy conversations, WS-10 tag consistency with workflows, WS-13 provider change audit."""
import json
import unittest

import test_acceptance as base
from fastapi.testclient import TestClient
from labbily.db import now, one, rows, transaction, uid
from labbily.main import app
import test_workspace_foundation as foundation


class P1Closure(unittest.TestCase):
    setUp = foundation.WorkspaceFoundation.setUp
    tearDown = foundation.WorkspaceFoundation.tearDown
    login = foundation.WorkspaceFoundation.login
    ticket = foundation.WorkspaceFoundation.ticket
    team = foundation.WorkspaceFoundation.team

    def test_checklist_follows_real_events_not_clicks(self):
        self.login()
        state = lambda: self.client.get('/api/v2/workspace-setup').json()
        with transaction() as db:
            db.execute("UPDATE users SET active=0 WHERE tenant_id='a' AND id<>'admin-a'")
            db.execute("UPDATE service_accounts SET state='pending' WHERE tenant_id='a'")
        self.assertFalse(any(state().values()))
        # Sending an invitation is a click; only an accepted member counts.
        r = self.client.post('/api/v2/workspace/invitations', json={'email': 'joiner@example.test', 'role': 'sales'})
        self.assertFalse(state()['team'])
        guest = TestClient(app); guest.headers.update({'Origin': 'http://localhost:8000'})
        guest.post('/api/auth/invitations/accept', json={'token': r.json()['accept_path'].split('#', 1)[1], 'name': 'Joiner', 'password': 'joiner-long-password-1'}).raise_for_status()
        guest.close()
        self.assertTrue(state()['team'])
        with transaction() as db:
            db.execute("UPDATE service_accounts SET state='verified' WHERE id='acc-1'")
        self.assertTrue(state()['channel'])
        self.client.post('/api/v2/contact-stages', json={'name': 'Qualified'})
        self.ticket('acc-1')
        self.assertTrue(state()['conversation'])

    def test_deactivation_releases_access_and_hands_over_open_work(self):
        mine, other = self.ticket('acc-1', assignee='sales-a2'), self.ticket('acc-2', assignee='sales-a2')
        done = self.ticket('acc-2', assignee='sales-a2')
        with transaction() as db:
            db.execute("UPDATE service_tickets SET status='closed' WHERE id=?", (done,))
            db.execute("INSERT INTO tasks(id,tenant_id,owner_id,title,due_at,created_at) VALUES('task-1','a','sales-a2','Call back','2026-12-10T00:00:00+00:00',?)", (now(),))
        self.login()
        team = self.team('Desk', ['sales-a2', 'sup-a'], manager='sup-a')
        self.client.put('/api/v2/workspace/channel-grants/acc-1', json={'users': ['sales-a2']}).raise_for_status()
        self.assertEqual(self.client.patch('/api/team/sales-a2', json={'role': 'sales', 'active': False, 'transfer_to': 'reader-a'}).status_code, 422)
        self.assertEqual(self.client.patch('/api/team/sales-a2', json={'role': 'sales', 'active': False, 'transfer_to': 'sales-b-missing'}).status_code, 422)
        r = self.client.patch('/api/team/sales-a2', json={'role': 'sales', 'active': False, 'transfer_to': 'sup-a'})
        self.assertEqual(r.status_code, 200, r.text)
        with transaction() as db:
            owners = {t['id']: t['assignee_id'] for t in rows(db, 'SELECT id,assignee_id FROM service_tickets WHERE id IN (?,?,?)', (mine, other, done))}
            # acc-1 is restricted to the departed member, so its ticket returns to the queue.
            self.assertEqual(owners, {mine: None, other: 'sup-a', done: 'sales-a2'})
            self.assertEqual(one(db, "SELECT owner_id FROM tasks WHERE id='task-1'")['owner_id'], 'sup-a')
            self.assertIsNone(one(db, "SELECT 1 x FROM workspace_channel_grants WHERE subject_id='sales-a2'"))
            self.assertIsNone(one(db, "SELECT 1 x FROM workspace_team_members WHERE user_id='sales-a2'"))
        self.client.patch('/api/team/sup-a', json={'role': 'sales', 'active': False}).raise_for_status()
        with transaction() as db:
            self.assertIsNone(one(db, 'SELECT manager_id FROM workspace_teams WHERE id=?', (team,))['manager_id'])
            self.assertIsNone(one(db, 'SELECT assignee_id FROM service_tickets WHERE id=?', (other,))['assignee_id'])

    def test_reports_export_and_legacy_conversations_follow_channel_grants(self):
        restricted, visible = self.ticket('acc-1'), self.ticket('acc-2')
        self.login()
        self.assertEqual(self.client.get('/api/v2/reports').json()['tickets'], 2)
        self.client.put('/api/v2/workspace/channel-grants/acc-1', json={'users': ['sales-a2']}).raise_for_status()
        self.assertEqual(self.client.get('/api/v2/reports').json()['tickets'], 2)
        for who in ('sup-a', 'reader-a'):
            self.login(who)
            self.assertEqual(self.client.get('/api/v2/reports').json()['tickets'], 1, who)
        self.login('sup-a')
        self.assertEqual(self.client.get('/api/v2/reports?channel=messenger').json()['channels']['messenger']['tickets'], 1)
        with transaction() as db:
            db.execute("INSERT INTO contacts VALUES('lc','a','Legacy','+966500000009','',0,'',NULL,NULL,?)", (now(),))
            db.execute("INSERT INTO channels(id,tenant_id,phone_id,token_env,status) VALUES('ch','a','p1','UNUSED','verified')")
            db.execute("INSERT INTO conversations(id,tenant_id,contact_id,channel_id,owner_id,created_at,updated_at) VALUES('lv','a','lc','ch','sales-a',?,?)", (now(), now()))
        self.assertEqual(self.client.get('/api/conversations').json(), [])
        self.assertEqual(self.client.get('/api/conversations/lv/messages').status_code, 404)
        self.login()
        self.assertEqual([c['id'] for c in self.client.get('/api/conversations').json()], ['lv'])

    def test_tag_catalogue_stays_consistent_with_contacts_and_workflows(self):
        self.login()
        tag = self.client.post('/api/v2/workspace/tags', json={'name': 'VIP', 'color': 'amber'}).json()['id']
        flow = self.client.post('/api/v2/workflows', json={'name': 'Tagger', 'trigger': 'manual', 'steps': [{'action': 'tag', 'value': 'vip'}]})
        self.assertEqual(flow.status_code, 201, flow.text)
        with transaction() as db:
            self.assertEqual(json.loads(one(db, 'SELECT draft FROM workspace_flows WHERE id=?', (flow.json()['id'],))['draft'])[0]['value'], 'VIP')
        self.assertEqual(self.client.post('/api/v2/workflows', json={'name': 'Bad', 'trigger': 'manual', 'steps': [{'action': 'tag', 'value': 'a, b'}]}).status_code, 422)
        contact = self.client.post('/api/contacts', json={'name': 'Tagged', 'phone': '+966500000002', 'email': '', 'source': 'manual', 'consent': 'yes', 'tags': 'vip, Vip, new'})
        self.assertIn(contact.status_code, (200, 201), contact.text)
        with transaction() as db:
            self.assertEqual(one(db, "SELECT tags FROM contacts WHERE name='Tagged'")['tags'], 'VIP, new')
        revision = self.client.get('/api/v2/workspace/tags').json()['items'][0]['revision']
        renamed = self.client.put('/api/v2/workspace/tags/' + tag, json={'name': 'Priority', 'color': 'amber', 'revision': revision})
        self.assertEqual((renamed.json()['contacts_updated'], renamed.json()['workflows_updated']), (1, 1))
        with transaction() as db:
            self.assertEqual(json.loads(one(db, 'SELECT draft FROM workspace_flows WHERE id=?', (flow.json()['id'],))['draft'])[0]['value'], 'Priority')
        self.assertEqual(self.client.request('DELETE', '/api/v2/workspace/tags/' + tag, json={}).status_code, 409)
        with transaction() as db:
            self.assertEqual(one(db, "SELECT tags FROM contacts WHERE name='Tagged'")['tags'], 'Priority, new')

    def test_provider_changes_are_audited_and_admin_routes_stay_closed_to_customers(self):
        self.login('provider')
        with transaction() as db:
            db.execute("INSERT INTO deletion_jobs(id,tenant_id,requester_id,scope,targets,remote_ciphertext,remote_status,created_at,source_key) VALUES('dj','a','admin-a','user','{}','','pending',1,'')")
        self.client.post('/api/admin/privacy/deletions/dj/retry', json={}).raise_for_status()
        self.assertEqual(self.client.patch('/api/admin/workspaces/a/members/sales-a2', json={'role': 'sales', 'active': False}).status_code, 200)
        with transaction() as db:
            self.assertIsNotNone(one(db, "SELECT id FROM audit WHERE action='provider.privacy.deletion_retry' AND entity_id='dj'"))
            change = one(db, "SELECT tenant_id,actor_id,detail FROM audit WHERE action='user.updated' AND entity_id='sales-a2'")
        self.assertEqual((change['tenant_id'], change['actor_id']), ('a', 'provider'))
        self.assertTrue(change['detail'].startswith('provider_delegated'))
        self.login()
        for route in app.routes:
            path = getattr(route, 'path', '')
            if not path.startswith('/api/admin/'):
                continue
            url = path.replace('{', '').replace('}', '')
            for method in sorted(getattr(route, 'methods', set()) - {'HEAD', 'OPTIONS'}):
                response = self.client.request(method, url, json={} if method != 'GET' else None)
                self.assertFalse(200 <= response.status_code < 300, (method, path, response.status_code))




class ActivityCorrelation(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def test_audit_entries_carry_outcome_and_request_correlation(self):
        self.login()
        r = self.client.post('/api/v2/workspace/invitations', json={'email': 'corr@example.test', 'role': 'sales'}, headers={'X-Request-ID': 'req-1234567890'})
        self.assertEqual(r.headers['x-request-id'], 'req-1234567890')
        items = self.client.get('/api/v2/workspace/activity?correlation_id=req-1234567890').json()['items']
        self.assertEqual([(i['action'], i['outcome']) for i in items], [('invitation.created', 'success')])
        generated = self.client.post('/api/v2/workspace/invitations', json={'email': 'corr2@example.test', 'role': 'sales'}, headers={'X-Request-ID': 'bad id!'})
        self.assertRegex(generated.headers['x-request-id'], r'^[0-9a-f]{32}$')
        self.assertEqual(self.client.get('/api/v2/workspace/activity?outcome=denied').json()['items'], [])
        self.assertEqual(self.client.get('/api/v2/workspace/activity?outcome=maybe').status_code, 422)


if __name__ == '__main__':
    unittest.main()
