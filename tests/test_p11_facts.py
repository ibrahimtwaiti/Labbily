"""P11.1 transaction-level telemetry with disposable synthetic tenants."""
import time
import unittest
import httpx
from unittest.mock import patch
from fastapi import HTTPException
import test_acceptance as base
import test_service_v2 as v2
from labbily import report_facts as facts, service
from labbily.db import transaction, one, rows, initialize


class ReportFacts(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    account = v2.ServiceV2.account
    incoming = v2.ServiceV2.incoming
    enqueue = v2.ServiceV2.enqueue
    create_contact = base.Acceptance.create_contact
    post = base.Acceptance.post

    def test_midnight_half_open_boundaries_and_dst(self):
        for day, hours in [('2026-03-08', 23), ('2026-11-01', 25)]:
            previous, start, end = facts.period(day, day, 'America/New_York')
            self.assertEqual((end-start, start-previous), (hours*3600, 86400))
        with self.assertRaises(HTTPException):
            facts.period('2026-01-02', '2026-01-01', 'UTC')

    def test_qualified_turns(self):
        def inbound(at):
            return dict(direction='in', occurred_at=at)
        def outbound(at, origin='human'):
            return dict(direction='out', occurred_at=at, origin=origin, accepted_at=at, author_id='sales-a')
        self.assertEqual(list(facts.turns([inbound(1), inbound(4), inbound(8), outbound(9,'ai'),
                                           outbound(61), outbound(70), inbound(85), outbound(265)])),
                         [('sales-a',61,60), ('sales-a',265,180)])
        delayed = dict(outbound(10),accepted_at=40)
        self.assertEqual(list(facts.turns([inbound(2),delayed,inbound(30),outbound(60)])), [('sales-a',40,38)])
        self.assertEqual(list(facts.turns([outbound(1), inbound(10), outbound(11,'campaign')])), [])

    def test_contact_snapshot_duplicate_erasure_and_tenant_isolation(self):
        self.login()
        cid = self.create_contact()
        path = f'/api/v2/crm/contacts/{cid}/stage'
        self.client.put(path, json={'stage': 'customer', 'revision': 0}).raise_for_status()
        self.login('admin-b')
        self.assertEqual(self.client.put(path, json={'stage': 'payment', 'revision': 1}).status_code, 404)
        with transaction() as db:
            facts.contact_event(db, 'a', cid, 'created', 'new', event_id='created:' + cid)
            facts.contact_event(db, 'b', cid, 'stage', 'customer')
            self.assertTrue(facts.archive_contact(db, 'a', cid, True, 'admin-a'))
            self.assertFalse(facts.archive_contact(db, 'a', cid, True, 'admin-a'))
            self.assertTrue(facts.archive_contact(db, 'a', cid, False, 'admin-a'))
            changes = rows(db,'SELECT * FROM report_contact_events WHERE contact_id=? ORDER BY recorded_at', (cid,))
            self.assertEqual([r['kind'] for r in changes], ['created','stage','archive','restore'])
            self.assertEqual((changes[1]['stage'], changes[1]['actor_id']), ('customer','admin-a'))
            db.execute('DELETE FROM contacts WHERE id=? AND tenant_id=?', (cid,'a'))
            self.assertFalse(rows(db, 'SELECT id FROM report_contact_events WHERE contact_id=?', (cid,)))

    def test_reopen_and_assignment_are_separate_from_first_resolution(self):
        aid, ticket, *_ = self.incoming(stamp=int(time.time())-120)
        ident = ticket['id']
        for action, values in [('assign', {'assignee_id':'sales-a'}), ('close', {'resolution':'answered'})]:
            version = self.client.get('/api/v2/tickets/'+ident).json()['version']
            self.client.post('/api/v2/inbox-actions', json={'action':action,
                             'tickets':[{'id':ident,'version':version}], **values}).raise_for_status()
        self.incoming(aid, mid='reopen')
        with transaction() as db:
            events = rows(db, 'SELECT * FROM report_ticket_events WHERE ticket_id=? ORDER BY revision', (ident,))
            self.assertEqual([e['kind'] for e in events], ['opened','assigned','closed','reopened'])
            self.assertEqual((events[1]['assignee_id'], events[2]['actor_id']), ('sales-a','admin-a'))

    def test_dispatch_is_idempotent_and_contains_no_content(self):
        _, ticket, *_ = self.incoming()
        self.enqueue(ticket).raise_for_status()
        with patch.object(service,'provider_request',return_value=httpx.Response(200,json={'messages':[{'id':'sent'}]})):
            self.assertTrue(service.send_outbox())
            self.assertFalse(service.send_outbox())
        initialize()
        with transaction() as db:
            outbound = one(db,"SELECT * FROM service_messages WHERE direction='out' AND ticket_id=?", (ticket['id'],))
            facts.dispatch(db, outbound, {'agent_id':'late'})
            snapshot = one(db, 'SELECT * FROM report_dispatch WHERE message_id=?', (outbound['id'],))
            self.assertEqual(snapshot['origin'],'human')
            self.assertIsNotNone(snapshot['accepted_at'])
            self.assertNotIn('body', snapshot)
