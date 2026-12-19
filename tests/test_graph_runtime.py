"""P4a durable graph runtime: T09 wait/reply, T10 transient retry, T11 worker loss,
T12 duplicate events, T13 recursion, T16 reply ownership, typed conditions and validation."""
import json
import os
import time
import unittest
from unittest.mock import patch

import test_acceptance as base
from labbily import flow_runtime, graph_runtime
from labbily.db import now, one, rows, transaction, uid
from labbily.graph_runtime import Permanent, Transient, check


def node(ident, kind, **config):
    return {'id': ident, 'type': kind, 'config': config}


def graph(nodes, edges):
    return {'schema_version': 2, 'nodes': nodes, 'edges': [dict(zip(('source', 'port', 'target'), e)) for e in edges]}


class GraphRuntime(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def conversation(self, tenant='a', last=None):
        os.environ['LABBILY_CHANNEL_WA1_TOKEN'] = 'synthetic-test-token'
        identity, ticket, contact = uid(), uid(), uid()
        with transaction() as db:
            if not one(db, "SELECT id FROM service_accounts WHERE id='wa1'"):
                db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('wa1','a','whatsapp','555','WA','v26.0','verified',?)", (now(),))
            db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,?,?)', (contact, tenant, 'Sara Ali', '+9665' + str(time.time_ns())[-8:], 'VIP', now()))
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)', (identity, tenant, 'wa1', uid(), 'Sara', contact, now()))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,category,team,source,last_customer_at,created_at,updated_at) VALUES(?,?,?,'general','support','whatsapp',?,?,?)",
                       (ticket, tenant, identity, last or int(time.time()), int(time.time()), int(time.time())))
        return ticket, contact

    def publish(self, g, name='Flow'):
        created = self.client.post('/api/v2/workflows/graph', json={'name': name, 'graph': g})
        self.assertEqual(created.status_code, 201, created.text)
        published = self.client.post('/api/v2/workflows/%s/graph/publish' % created.json()['id'], json={'revision': 1})
        self.assertEqual(published.status_code, 200, published.text)
        return created.json()['id']

    def drain(self, limit=50):
        count = 0
        while graph_runtime.process_graph() and count < limit:
            count += 1
        return count

    def run_of(self, flow):
        with transaction() as db:
            return one(db, 'SELECT * FROM workflow_runs WHERE flow_id=? ORDER BY created_at DESC,id DESC LIMIT 1', (flow,))

    def outbound(self, ticket):
        with transaction() as db:
            return [m['body'] for m in rows(db, "SELECT body FROM service_messages WHERE ticket_id=? AND direction='out' ORDER BY created_at,id", (ticket,))]

    def test_condition_dsl_is_typed_and_explicit(self):
        ctx = {'contact': {'tags': ['VIP', 'Lead'], 'stage': 'customer', 'score': 7, 'email': None, 'opted': True},
               'trigger': {'channel': 'whatsapp', 'text': 'Hello There'}}
        self.assertTrue(check({'all': [{'field': 'contact.stage', 'op': 'eq', 'value': 'Customer'},
                                       {'any': [{'field': 'trigger.channel', 'op': 'eq', 'value': 'sms'}, {'field': 'contact.tags', 'op': 'contains', 'value': 'vip'}]}]}, ctx))
        self.assertFalse(check({'field': 'trigger.text', 'op': 'starts_with', 'value': 'hello', 'case_sensitive': True}, ctx))
        self.assertTrue(check({'field': 'contact.score', 'op': 'between', 'value': [5, 9]}, ctx))
        self.assertTrue(check({'field': 'contact.email', 'op': 'is_null'}, ctx))
        self.assertFalse(check({'field': 'contact.missing', 'op': 'exists'}, ctx))
        self.assertTrue(check({'field': 'contact.opted', 'op': 'is_true'}, ctx))
        with self.assertRaises(Permanent):          # no truthy coercion of a string to a number
            check({'field': 'contact.stage', 'op': 'gt', 'value': 3}, ctx)
        with self.assertRaises(Permanent):          # no private or prototype-like paths
            check({'field': 'contact.__class__', 'op': 'exists'}, ctx)
        with self.assertRaises(ValueError):
            graph_runtime.validate_condition({'all': [{'field': 'os.environ', 'op': 'eq', 'value': 1}]})
        self.assertEqual(graph_runtime.render('Hi {{contact.first_name}}', {'contact': {'first_name': 'Sara'}}), 'Hi Sara')
        with self.assertRaises(Permanent):
            graph_runtime.render('{{contact.secret}}', {'contact': {}})

    def test_publish_validation_blocks_bad_graphs(self):
        self.login()
        trig = node('t', 'manual_trigger')
        bad = {
            'graph_requires_one_trigger': graph([node('a', 'human_handoff'), node('b', 'human_handoff')], [('a', 'out', 'b')]),
            'graph_edge_dangling': graph([trig, node('a', 'human_handoff')], [('t', 'out', 'a'), ('a', 'out', 'zz')]),
            'graph_cycle_not_allowed': graph([trig, node('a', 'add_tag', tag='x'), node('b', 'add_tag', tag='y')], [('t', 'out', 'a'), ('a', 'out', 'b'), ('b', 'out', 'a')]),
            'graph_unreachable_nodes': graph([trig, node('a', 'human_handoff'), node('b', 'human_handoff')], [('t', 'out', 'a')]),
            'graph_port_unknown': graph([trig, node('a', 'human_handoff')], [('t', 'nope', 'a')]),
            'graph_node_type_unsupported': graph([trig, node('a', 'eval_code')], [('t', 'out', 'a')]),
            'wait_seconds_invalid': graph([trig, node('a', 'delay', seconds=0)], [('t', 'out', 'a')]),
        }
        for reason, g in bad.items():
            flow = self.client.post('/api/v2/workflows/graph', json={'name': reason, 'graph': g})
            self.assertEqual(flow.status_code, 201, flow.text)          # drafts save with warnings
            self.assertTrue(flow.json()['warnings'][0].startswith(reason), (reason, flow.json()))
            r = self.client.post('/api/v2/workflows/%s/graph/publish' % flow.json()['id'], json={'revision': 1})
            self.assertEqual(r.status_code, 422, reason)
            self.assertTrue(r.json()['detail'].startswith(reason), (reason, r.text))
        # Legacy publish refuses graph drafts so a graph cannot be published without a version.
        r = self.client.post('/api/v2/workflows/%s/publish' % flow.json()['id'], json={'revision': 1})
        self.assertEqual(r.status_code, 409)

    def test_wait_for_reply_resumes_once_and_times_out(self):
        """T09 and T12."""
        self.login()
        flow = self.publish(graph([
            node('t', 'new_conversation'), node('ask', 'send_message', text='Hi {{contact.first_name}}, which branch?'),
            node('wait', 'wait_for_reply', timeout_seconds=3600),
            node('route', 'if_else', condition={'field': 'nodes.wait.output.text', 'op': 'contains', 'value': 'riyadh'}),
            node('yes', 'add_tag', tag='Riyadh'), node('late', 'human_handoff')],
            [('t', 'out', 'ask'), ('ask', 'out', 'wait'), ('wait', 'reply', 'route'), ('route', 'true', 'yes'), ('wait', 'timeout', 'late')]))
        ticket, contact = self.conversation()
        with transaction() as db:
            first = flow_runtime.trigger(db, 'a', ticket, 'opened', 'msg-1')
            self.assertEqual(flow_runtime.trigger(db, 'a', ticket, 'opened', 'msg-1'), first)   # duplicate delivery, one run
        self.drain()
        self.assertEqual(self.outbound(ticket), ['Hi Sara, which branch?'])
        self.assertEqual(self.run_of(flow)['state'], 'waiting')
        with transaction() as db:
            self.assertTrue(flow_runtime.on_inbound(db, 'a', ticket, 'msg-2', 'Riyadh please', False))
            self.assertFalse(graph_runtime.on_reply(db, 'a', ticket, 'msg-3', 'again'))        # resumes once
        self.drain()
        self.assertEqual(self.run_of(flow)['state'], 'succeeded')
        with transaction() as db:
            self.assertIn('Riyadh', one(db, 'SELECT tags FROM contacts WHERE id=?', (contact,))['tags'])
            self.assertEqual(db.execute('SELECT count(*) FROM workflow_runs WHERE flow_id=?', (flow,)).fetchone()[0], 1)
        # Timeout branch.
        ticket2, _ = self.conversation()
        with transaction() as db:
            flow_runtime.trigger(db, 'a', ticket2, 'opened', 'msg-9')
        self.drain()
        with transaction() as db:
            db.execute("UPDATE workflow_steps SET due_at=1 WHERE state='waiting' AND wait_key=?", (ticket2,))
        self.drain()
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT automation_paused FROM service_tickets WHERE id=?', (ticket2,))['automation_paused'], 1)
            self.assertEqual(one(db, "SELECT port FROM workflow_steps WHERE node_id='late' AND run_id=(SELECT id FROM workflow_runs WHERE ticket_id=?)", (ticket2,))['port'], 'out')
            self.assertEqual(one(db, "SELECT port FROM workflow_steps WHERE node_id='wait' AND run_id=(SELECT id FROM workflow_runs WHERE ticket_id=?)", (ticket2,))['port'], 'timeout')

    def test_transient_retry_keeps_intent_and_dead_letter_replays(self):
        """T10: bounded retries with backoff; the effect's intent id is stable across attempts."""
        self.login()
        flow = self.publish(graph([node('t', 'manual_trigger'), node('send', 'send_message', text='Order update')], [('t', 'out', 'send')]))
        ticket, _ = self.conversation()
        run = self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (flow, ticket), json={}, headers={'Idempotency-Key': 'manual-run-000000001'}).json()['id']
        calls = []
        real = graph_runtime._send

        def flaky(db, run_row, step, cfg, ctx):
            calls.append(step['attempt'])
            if len(calls) < 3:
                raise Transient('provider_timeout')
            return real(db, run_row, step, cfg, ctx)
        with patch.object(graph_runtime, '_send', side_effect=flaky):
            for _ in range(6):
                self.drain()
                with transaction() as db:
                    db.execute("UPDATE workflow_steps SET due_at=0 WHERE state='retrying'")
        self.assertEqual(calls, [1, 2, 3])
        self.assertEqual(self.outbound(ticket), ['Order update'])
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT request_key FROM service_outbox WHERE tenant_id=? ORDER BY created_at DESC LIMIT 1', ('a',))['request_key'], run + ':send:0')
        # A permanent failure without an error port dead-letters, and an admin can replay it.
        ticket2, _ = self.conversation()
        with transaction() as db:
            db.execute("UPDATE service_tickets SET status='closed' WHERE id=?", (ticket2,))
        run2 = self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (flow, ticket2), json={}, headers={'Idempotency-Key': 'manual-run-000000002'}).json()['id']
        self.drain()
        detail = self.client.get('/api/v2/workflow-runs/' + run2).json()
        self.assertEqual((detail['state'], detail['error']), ('failed', 'ticket_closed'))
        dead = [s for s in detail['steps'] if s['state'] == 'dead'][0]
        with transaction() as db:
            db.execute("UPDATE service_tickets SET status='open' WHERE id=?", (ticket2,))
        self.assertEqual(self.client.post('/api/v2/workflow-steps/%s/replay' % dead['id'], json={}).status_code, 200)
        self.drain()
        self.assertEqual(self.client.get('/api/v2/workflow-runs/' + run2).json()['state'], 'succeeded')
        self.assertEqual(self.outbound(ticket2), ['Order update'])
        # Other tenants cannot see or replay the run.
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/workflow-runs/' + run2).status_code, 404)
        self.assertEqual(self.client.post('/api/v2/workflow-steps/%s/replay' % dead['id'], json={}).status_code, 404)

    def test_worker_loss_recovers_without_duplicate_effect(self):
        """T11: a lost lease is taken over with a new fence; the old worker's result is discarded."""
        self.login()
        flow = self.publish(graph([node('t', 'manual_trigger'), node('send', 'send_message', text='Once only')], [('t', 'out', 'send')]))
        ticket, _ = self.conversation()
        self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (flow, ticket), json={}, headers={'Idempotency-Key': 'manual-run-000000003'})
        graph_runtime.run_step(graph_runtime.claim())          # trigger node
        stale = graph_runtime.claim()                           # worker A claims the send step, then stalls
        later = int(time.time()) + graph_runtime.LEASE_SECONDS + 1
        fresh = graph_runtime.claim(later)                      # lease expired: worker B takes over
        self.assertEqual(fresh['id'], stale['id'])
        self.assertGreater(fresh['fence'], stale['fence'])
        self.assertEqual(graph_runtime.run_step(fresh), 'succeeded')
        self.assertEqual(graph_runtime.run_step(stale), 'fenced')
        # Even a replay of the same logical step returns the stored receipt instead of sending again.
        with transaction() as db:
            run = one(db, 'SELECT * FROM workflow_runs WHERE flow_id=?', (flow,))
            step = one(db, "SELECT * FROM workflow_steps WHERE run_id=? AND node_id='send'", (run['id'],))
            graph_runtime._effect(db, run, step, lambda intent: self.fail('effect repeated'))
        self.assertEqual(self.outbound(ticket), ['Once only'])

    def test_recursion_is_refused_statically_and_bounded_at_runtime(self):
        """T13."""
        self.login()
        child = self.publish(graph([node('s', 'sub_workflow_trigger'), node('r', 'return_result', fields={'greeting': 'Hello {{contact.first_name}}'})], [('s', 'out', 'r')]), 'Child')
        parent = self.publish(graph([node('t', 'manual_trigger'), node('call', 'execute_sub_workflow', workflow_id=child),
                                     node('note', 'create_note', text='Child said: {{nodes.call.output.greeting}}')],
                                    [('t', 'out', 'call'), ('call', 'out', 'note')]), 'Parent')
        ticket, _ = self.conversation()
        run = self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (parent, ticket), json={}, headers={'Idempotency-Key': 'manual-run-000000004'}).json()['id']
        self.drain()
        detail = self.client.get('/api/v2/workflow-runs/' + run).json()
        self.assertEqual(detail['state'], 'succeeded', detail)
        self.assertEqual([c['state'] for c in detail['children']], ['succeeded'])
        with transaction() as db:
            self.assertEqual(one(db, "SELECT body FROM service_messages WHERE ticket_id=? AND direction='note'", (ticket,))['body'], 'Child said: Hello Sara')
        # The child may not call the parent back: refused at publish.
        loop = graph([node('s', 'sub_workflow_trigger'), node('back', 'execute_sub_workflow', workflow_id=parent)], [('s', 'out', 'back')])
        revision = self.client.get('/api/v2/workflows/%s/graph' % child).json()['revision']
        self.client.put('/api/v2/workflows/%s/graph' % child, json={'name': 'Child', 'graph': loop, 'revision': revision}).raise_for_status()
        r = self.client.post('/api/v2/workflows/%s/graph/publish' % child, json={'revision': revision + 1})
        self.assertEqual((r.status_code, r.json()['detail']), (422, 'graph_recursive_sub_workflow'))
        # Runtime guard: depth beyond the limit fails instead of recursing.
        with transaction() as db:
            flow = one(db, 'SELECT * FROM workspace_flows WHERE id=?', (child,))
            with self.assertRaises(Permanent):
                graph_runtime.start(db, 'a', flow, 'subflow', uid(), parent={'id': run, 'depth': graph_runtime.MAX_DEPTH, 'step_id': uid()})

    def test_one_reply_owner_and_human_takeover(self):
        """T16: two workflows race for one conversation; only one may send, and a human stops both."""
        self.login()
        g = lambda text: graph([node('t', 'manual_trigger'), node('send', 'send_message', text=text), node('wait', 'wait_for_reply', timeout_seconds=600)],
                               [('t', 'out', 'send'), ('send', 'out', 'wait')])
        first, second = self.publish(g('First'), 'A'), self.publish(g('Second'), 'B')
        ticket, _ = self.conversation()
        for flow, key in ((first, 'manual-run-000000005'), (second, 'manual-run-000000006')):
            self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (flow, ticket), json={}, headers={'Idempotency-Key': key}).raise_for_status()
        self.drain()
        self.assertEqual(len(self.outbound(ticket)), 1)
        states = {self.run_of(first)['state'], self.run_of(second)['state']}
        self.assertEqual(states, {'waiting', 'failed'})
        loser = self.run_of(first) if self.run_of(first)['state'] == 'failed' else self.run_of(second)
        self.assertEqual(loser['error'], 'another_workflow_controls_conversation')
        # A person takes the conversation: the waiting run is cancelled and frees the slot.
        with transaction() as db:
            version = one(db, 'SELECT version FROM service_tickets WHERE id=?', (ticket,))['version']
        r = self.client.post('/api/v2/inbox-actions', json={'action': 'take', 'tickets': [{'id': ticket, 'version': version}]})
        self.assertEqual(r.status_code, 200, r.text)
        with transaction() as db:
            self.assertIsNone(one(db, "SELECT id FROM workflow_runs WHERE ticket_id=? AND state IN ('queued','running','waiting')", (ticket,)))
            self.assertIsNone(one(db, 'SELECT id FROM workflow_runs WHERE ticket_id=? AND reply_owner=1', (ticket,)))


    def test_parallel_join_releases_once_and_error_policy(self):
        """T03: two branches, the join releases exactly once; a branch that cannot arrive closes the join."""
        self.login()
        flow = self.publish(graph([
            node('t', 'manual_trigger'), node('split', 'parallel_branch'),
            node('a', 'add_tag', tag='Branch A'), node('b', 'add_tag', tag='Branch B'),
            node('j', 'join', mode='all', timeout_seconds=600), node('done', 'create_note', text='Joined {{nodes.j.output.arrivals}}'),
            node('late', 'add_tag', tag='Join closed')],
            [('t', 'out', 'split'), ('split', 'out', 'a'), ('split', 'out', 'b'), ('a', 'out', 'j'), ('b', 'out', 'j'), ('j', 'out', 'done'), ('j', 'timeout', 'late')]))
        ticket, contact = self.conversation()
        run = self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (flow, ticket), json={}, headers={'Idempotency-Key': 'manual-run-000000010'}).json()['id']
        self.drain()
        detail = self.client.get('/api/v2/workflow-runs/' + run).json()
        self.assertEqual(detail['state'], 'succeeded', detail)
        self.assertEqual([s['node_id'] for s in detail['steps']].count('j'), 1)
        self.assertNotIn('late', [s['node_id'] for s in detail['steps']])
        with transaction() as db:
            tags = one(db, 'SELECT tags FROM contacts WHERE id=?', (contact,))['tags']
        self.assertIn('Branch A', tags); self.assertIn('Branch B', tags)
        # One branch filtered out: the join cannot complete and closes through its timeout port.
        flow2 = self.publish(graph([
            node('t', 'manual_trigger'), node('split', 'parallel_branch'), node('a', 'add_tag', tag='Only A'),
            node('f', 'filter', condition={'field': 'contact.stage', 'op': 'eq', 'value': 'never'}), node('b', 'add_tag', tag='Never'),
            node('j', 'join', mode='all', timeout_seconds=600), node('late', 'remove_tag', tag='Only A', error_policy='continue')],
            [('t', 'out', 'split'), ('split', 'out', 'a'), ('split', 'out', 'f'), ('f', 'out', 'b'), ('a', 'out', 'j'), ('b', 'out', 'j'), ('j', 'timeout', 'late')]), 'Partial')
        run2 = self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (flow2, ticket), json={}, headers={'Idempotency-Key': 'manual-run-000000011'}).json()['id']
        self.drain()
        steps = {s['node_id']: s for s in self.client.get('/api/v2/workflow-runs/' + run2).json()['steps']}
        self.assertEqual((steps['j']['port'], steps['late']['state']), ('timeout', 'succeeded'))
        with transaction() as db:
            self.assertNotIn('Only A', one(db, 'SELECT tags FROM contacts WHERE id=?', (contact,))['tags'])

    def test_whatsapp_template_node_reaches_a_closed_window_with_named_values(self):
        """P10.8: the automation sends an approved template by name, filling its values from the contact."""
        self.login()
        ticket, _ = self.conversation(last=int(time.time()) - 3 * 86400)      # the 24-hour window closed days ago
        with transaction() as db:
            db.execute("INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at) VALUES(?,'a','wa1','visit_reminder','en','APPROVED',?,?)",
                       (uid(), json.dumps([{'type': 'BODY', 'text': 'Hi {{first_name}}, see you on {{day}}.'}]), int(time.time())))
        bad = self.client.post('/api/v2/workflows/graph', json={'name': 'Bad', 'graph': graph([node('t', 'manual_trigger'), node('s', 'send_whatsapp_template', template='missing|en')], [('t', 'out', 's')])})
        published = self.client.post('/api/v2/workflows/%s/graph/publish' % bad.json()['id'], json={'revision': 1})
        self.assertEqual(published.status_code, 422)
        self.assertIn('template_not_approved', published.text)
        flow = self.publish(graph([node('t', 'manual_trigger'), node('s', 'send_whatsapp_template', template='visit_reminder|en',
                                                                        values={'first_name': '{{contact.first_name}}', 'day': 'Sunday'})], [('t', 'out', 's')]))
        run = lambda key: self.client.post('/api/v2/workflows/%s/graph/run?ticket_id=%s' % (flow, ticket), json={}, headers={'Idempotency-Key': key})
        run('manual-run-000000009')
        self.drain()
        self.assertEqual((self.run_of(flow)['state'], self.run_of(flow)['error']), ('failed', 'template_consent_required'))   # same policy as people
        with transaction() as db:
            identity = one(db, 'SELECT identity_id FROM service_tickets WHERE id=?', (ticket,))['identity_id']
            db.execute("INSERT INTO service_consents(id,tenant_id,identity_id,purpose,source,captured_at) VALUES(?,'a',?,'template_messages','test',?)", (uid(), identity, int(time.time())))
        run('manual-run-000000010')
        self.drain()
        with transaction() as db:   # both runs can start in the same second, so compare the set rather than "the latest"
            outcomes = sorted((r['state'], r['error'] or '') for r in rows(db, 'SELECT state,error FROM workflow_runs WHERE flow_id=?', (flow,)))
        self.assertEqual(outcomes, [('failed', 'template_consent_required'), ('succeeded', '')])
        with transaction() as db:
            sent = one(db, "SELECT m.kind,m.body,o.payload FROM service_messages m JOIN service_outbox o ON o.message_id=m.id WHERE m.ticket_id=?", (ticket,))
        self.assertEqual((sent['kind'], sent['body']), ('template', 'Hi Sara, see you on Sunday.'))
        self.assertEqual(json.loads(sent['payload'])['parameters'], {'first_name': 'Sara', 'day': 'Sunday'})

    def test_builder_registry_templates_versions_export_and_dry_run(self):
        """T01/T02/T17 (no AI client), AU-07 rollback, AU-08 import/export, AU-09 dry run."""
        self.login()
        registry = self.client.get('/api/v2/workflow-nodes').json()
        kinds = {n['type']: n for n in registry['nodes']}
        self.assertEqual(kinds['if_else']['ports'], ['true', 'false'])
        self.assertTrue(kinds['switch']['dynamic_ports'])
        for template in registry['templates']:
            created = self.client.post('/api/v2/workflow-imports', json={'name': template, 'template': template})
            self.assertEqual((created.status_code, created.json()['warnings']), (201, []), (template, created.text))
        flow = self.publish(graph([
            node('t', 'new_conversation'),
            node('route', 'if_else', condition={'field': 'contact.tags', 'op': 'contains', 'value': 'vip'}),
            node('vip', 'send_message', text='Welcome back {{contact.first_name}}'), node('std', 'send_message', text='Hello')],
            [('t', 'out', 'route'), ('route', 'true', 'vip'), ('route', 'false', 'std')]), 'Branching')
        with patch('labbily.agent_engine.handle_inbound') as ai, patch('httpx.post') as client:
            ticket, _ = self.conversation()
            with transaction() as db:
                flow_runtime.trigger(db, 'a', ticket, 'opened', 'msg-branch')
            self.drain()
            # Drain the whole worker tick too: no agent job and no HTTP call to a model provider.
            from labbily.jobs import tick
            tick(max_jobs=20, max_seconds=5)
            self.assertEqual((ai.call_count, client.call_count), (0, 0))
            with transaction() as db:
                self.assertIsNone(one(db, 'SELECT id FROM agent_runs WHERE ticket_id=?', (ticket,)))
        self.assertEqual(self.outbound(ticket), ['Welcome back Sara'])          # only the eligible branch ran
        dry = self.client.post('/api/v2/workflows/%s/graph/test' % flow, json={'fixture': {'contact': {'first_name': 'Omar', 'tags': []}}}).json()
        self.assertEqual([(p['node'], p['port']) for p in dry['path']], [('t', 'out'), ('route', 'false'), ('std', 'out')])
        self.assertFalse(dry['path'][-1]['output']['performed'])
        self.assertEqual(len(self.outbound(ticket)), 1)                         # dry run sent nothing
        # Version 2, then roll back to version 1 as version 3.
        g = self.client.get('/api/v2/workflows/%s/graph' % flow).json()
        g['graph']['nodes'][2]['config']['text'] = 'Changed'
        self.client.put('/api/v2/workflows/%s/graph' % flow, json={'name': 'Branching', 'graph': g['graph'], 'revision': g['revision']}).raise_for_status()
        self.client.post('/api/v2/workflows/%s/graph/publish' % flow, json={'revision': g['revision'] + 1}).raise_for_status()
        back = self.client.post('/api/v2/workflows/%s/graph/rollback' % flow, json={'version': 1, 'revision': g['revision'] + 1})
        self.assertEqual(back.json()['version'], 3, back.text)
        versions = self.client.get('/api/v2/workflows/%s/graph/versions' % flow).json()
        self.assertEqual([(v['version'], v['current']) for v in versions], [(3, True), (2, False), (1, False)])
        self.assertIn('Welcome back', self.client.get('/api/v2/workflows/%s/graph' % flow).json()['graph']['nodes'][2]['config']['text'])
        # Export strips workspace references; import creates a new draft that asks for them again.
        sub = graph([node('t', 'manual_trigger'), node('a', 'assign_conversation', assignee='user:admin-a'), node('c', 'execute_sub_workflow', workflow_id=flow)],
                    [('t', 'out', 'a'), ('a', 'out', 'c')])
        src = self.client.post('/api/v2/workflows/graph', json={'name': 'Refs', 'graph': sub}).json()['id']
        doc = self.client.get('/api/v2/workflows/%s/graph/export' % src).json()
        self.assertNotIn('admin-a', json.dumps(doc)); self.assertNotIn(flow, json.dumps(doc))
        imported = self.client.post('/api/v2/workflow-imports', json={'name': 'Imported', 'document': doc}).json()
        self.assertTrue(imported['warnings'][0].startswith('assignee_required'))
        self.assertEqual(self.client.post('/api/v2/workflow-imports', json={'name': 'Bad', 'document': {'format': 'other'}}).status_code, 422)
        # References to another workspace are refused at publish.
        self.login('admin-b')
        foreign = self.client.post('/api/v2/workflows/graph', json={'name': 'Foreign', 'graph': sub}).json()
        self.assertTrue(foreign['warnings'][0].startswith('assignee_not_in_workspace'))
        self.assertEqual(self.client.get('/api/v2/workflows/%s/graph/export' % src).status_code, 404)


if __name__ == '__main__':
    unittest.main()
