"""P2 inbox: drafts (IN-05), timeline paging (IN-04), reply quotes (IN-08), archive and block
(IN-09), filters (IN-02/03) and bulk actions with a per-item report (IN-11)."""
import time
import unittest
from uuid import uuid4

import test_service_v2 as v2
from labbily import service as s
from labbily.identity import create_account
from labbily.db import now, one, rows, transaction, uid


class InboxP2(unittest.TestCase):
    setUp = v2.ServiceV2.setUp
    tearDown = v2.ServiceV2.tearDown
    login = v2.ServiceV2.login
    account = v2.ServiceV2.account
    incoming = v2.ServiceV2.incoming

    def note(self, ticket, body='Internal', **extra):
        version = self.client.get('/api/v2/tickets/' + ticket).json()['version']
        return self.client.post('/api/v2/tickets/' + ticket + '/messages', json={'version': version, 'body': body, 'direction': 'note', **extra},
                                headers={'Idempotency-Key': str(uuid4())})

    def test_draft_isolated_per_member_and_cleared_by_send(self):
        _, t, _, _ = self.incoming()
        path = '/api/v2/tickets/' + t['id'] + '/draft'
        self.assertEqual(self.client.put(path, json={'body': 'half written', 'direction': 'note'}).json(), {'saved': True})
        self.assertEqual(self.client.get(path).json()['body'], 'half written')
        self.assertTrue(self.client.get('/api/v2/tickets').json()[0]['has_draft'])
        with transaction() as db:
            create_account(db, 'sup-a', 'a', 'sup-a@example.test', 'Supervisor', v2.baseline.HASH, 'supervisor', now())
        self.login('sup-a')
        self.assertEqual(self.client.get(path).json()['body'], '')
        self.login('admin-b')
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.put(path, json={'body': 'cross tenant'}).status_code, 404)
        self.login()
        self.assertEqual(self.note(t['id']).status_code, 201)
        self.assertEqual(self.client.get(path).json()['body'], '')
        self.assertFalse(self.client.get('/api/v2/tickets').json()[0]['has_draft'])

    def test_reply_quotes_only_messages_of_the_same_conversation(self):
        aid, t, _, _ = self.incoming()
        with transaction() as db:
            inbound = one(db, "SELECT id FROM service_messages WHERE ticket_id=? AND direction='in'", (t['id'],))['id']
        r = self.note(t['id'], 'About this', reply_to_id=inbound)
        self.assertEqual(r.status_code, 201, r.text)
        detail = self.client.get('/api/v2/tickets/' + t['id']).json()
        self.assertEqual([m['reply_to_id'] for m in detail['messages'] if m['direction'] == 'note'], [inbound])
        self.assertEqual(self.note(t['id'], 'Wrong', reply_to_id='other-message').status_code, 422)
        # A note is internal and cannot be quoted.
        self.assertEqual(self.note(t['id'], 'Again', reply_to_id=r.json()['id']).status_code, 422)

    def test_older_pages_are_stable_when_new_messages_arrive(self):
        aid, t, _, _ = self.incoming()
        with transaction() as db:
            db.execute('DELETE FROM service_messages WHERE ticket_id=?', (t['id'],))
            for n in range(5):
                db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at) VALUES(?,?,?,?,'in',?,'received',?,?)",
                           ('m%d' % n, 'a', t['id'], aid, 'Message %d' % n, 1000 + n, 1000 + n))
        page = self.client.get('/api/v2/tickets/%s/messages' % t['id'], params={'before': '1003|m3', 'limit': 2}).json()
        self.assertEqual([m['id'] for m in page['messages']], ['m1', 'm2'])
        self.assertTrue(page['more'])
        with transaction() as db:
            db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at) VALUES('m9','a',?,?,'in','late','received',2000,2000)", (t['id'], aid))
        again = self.client.get('/api/v2/tickets/%s/messages' % t['id'], params={'before': '1001|m1', 'limit': 2}).json()
        self.assertEqual(([m['id'] for m in again['messages']], again['more']), (['m0'], False))
        self.assertEqual(self.client.get('/api/v2/tickets/%s/messages' % t['id'], params={'before': 'bad'}).status_code, 422)
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/tickets/%s/messages' % t['id'], params={'before': '1003|m3'}).status_code, 404)

    def test_archive_reopens_on_inbound_unless_contact_blocked(self):
        aid, t, _, _ = self.incoming()
        act = lambda action, **extra: self.client.post('/api/v2/inbox-actions', json={'action': action, 'tickets': [{'id': t['id'], 'version': self.client.get('/api/v2/tickets/' + t['id']).json()['version']}], **extra})
        self.assertEqual(act('archive').status_code, 200)
        self.assertEqual(self.client.get('/api/v2/tickets').json(), [])
        self.assertEqual([x['id'] for x in self.client.get('/api/v2/tickets', params={'scope': 'archived'}).json()], [t['id']])
        self.incoming(aid, mid='m2')
        self.assertEqual([x['id'] for x in self.client.get('/api/v2/tickets').json()], [t['id']])
        # Block the linked contact: the next inbound is stored but stays archived and starts no AI run.
        with transaction() as db:
            db.execute("INSERT INTO contacts(id,tenant_id,name,phone,created_at) VALUES('c-1','a','Customer','+966500000003',?)", (now(),))
            db.execute("INSERT INTO contact_profiles(contact_id,stage,revision,blocked) VALUES('c-1','new',1,1)")
            db.execute("UPDATE service_identities SET customer_id='c-1' WHERE id=?", (t['identity_id'],))
            runs = db.execute('SELECT count(*) FROM agent_runs').fetchone()[0]
        # The list row carries the linked contact's stage, and the detail its id and revision (P8e-R header picker).
        self.assertEqual(self.client.get('/api/v2/tickets').json()[0]['contact_stage'], 'new')
        contact = self.client.get('/api/v2/tickets/' + t['id']).json()['contact']
        self.assertEqual((contact['stage_id'], contact['revision']), ('new', 1))
        self.assertEqual(act('archive').status_code, 200)
        self.incoming(aid, mid='m3')
        with transaction() as db:
            self.assertIsNotNone(one(db, 'SELECT archived_at FROM service_tickets WHERE id=?', (t['id'],))['archived_at'])
            self.assertEqual(db.execute("SELECT count(*) FROM service_messages WHERE ticket_id=? AND direction='in'", (t['id'],)).fetchone()[0], 3)
            self.assertEqual(db.execute('SELECT count(*) FROM agent_runs').fetchone()[0], runs)
        # Sales members may not archive.
        self.login('sales-a')
        self.assertIn(self.client.post('/api/v2/inbox-actions', json={'action': 'unarchive', 'tickets': [{'id': t['id'], 'version': 1}]}).status_code, (403, 404))

    def test_bulk_actions_report_each_item_and_filters_follow(self):
        aid, t, _, _ = self.incoming()
        _, second, _, _ = self.incoming(aid, mid='other')
        with transaction() as db:
            other = uid(); identity = uid()
            db.execute("INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)", (identity, 'a', aid, '966511111111', 'Second', now()))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at) VALUES(?,?,?,?,?)", (other, 'a', identity, int(time.time()), int(time.time())))
            db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES('c-2','a','Second','+966511111111','vip',?)", (now(),))
            db.execute("UPDATE service_identities SET customer_id='c-2' WHERE id=?", (identity,))
        current = {x['id']: x['version'] for x in self.client.get('/api/v2/tickets').json()}
        r = self.client.post('/api/v2/inbox-actions', json={'action': 'tag_add', 'tag': 'Lead', 'tickets': [{'id': t['id'], 'version': current[t['id']]}, {'id': other, 'version': current[other]}], 'partial': True})
        self.assertEqual(r.status_code, 200, r.text)
        report = {item['id']: item for item in r.json()['items']}
        self.assertEqual((report[other]['result'], report[t['id']]['reason']), ('updated', 'conversation_has_no_contact'))
        with transaction() as db:
            self.assertEqual(one(db, "SELECT tags FROM contacts WHERE id='c-2'")['tags'], 'vip, Lead')
        self.assertEqual([x['id'] for x in self.client.get('/api/v2/tickets', params={'tag': 'lead'}).json()], [other])
        # A stale version is skipped, the rest applies.
        r = self.client.post('/api/v2/inbox-actions', json={'action': 'assign', 'assignee_id': 'sales-a', 'tickets': [{'id': t['id'], 'version': 999}, {'id': other, 'version': current[other]}]})
        self.assertEqual(r.status_code, 409)  # all-or-nothing unless partial is requested
        r = self.client.post('/api/v2/inbox-actions', json={'action': 'assign', 'assignee_id': 'sales-a', 'partial': True, 'tickets': [{'id': t['id'], 'version': 999}, {'id': other, 'version': current[other]}]})
        self.assertEqual(r.json()['updated'], 1)
        self.assertEqual([x['id'] for x in self.client.get('/api/v2/tickets', params={'assignee': 'sales-a'}).json()], [other])
        self.assertNotIn(other, [x['id'] for x in self.client.get('/api/v2/tickets', params={'assignee': 'none'}).json()])
        self.assertEqual([x['id'] for x in self.client.get('/api/v2/tickets', params={'scope': 'not_replied'}).json()], [t['id']])
        bad = self.client.post('/api/v2/inbox-actions', json={'action': 'assign', 'assignee_id': 'admin-b', 'tickets': [{'id': other, 'version': 1}]})
        self.assertEqual(bad.status_code, 422)
        self.assertEqual(self.client.post('/api/v2/inbox-actions', json={'action': 'read', 'tickets': [{'id': x, 'version': 1} for x in ['t%d' % n for n in range(101)]]}).status_code, 422)


if __name__ == '__main__':
    unittest.main()
