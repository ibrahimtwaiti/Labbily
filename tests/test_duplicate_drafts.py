"""P10.9 AU-01 / AI-01: a workflow or an agent can be copied into a new draft of the same organization.

The copy is never live: no active trigger, no published version, no channel deployment. Another organization,
or a member without manager rights, cannot copy or even detect the original."""
import unittest

import test_acceptance as baseline
from labbily.db import one, rows, transaction
from test_graph_runtime import graph, node


class DuplicateDrafts(unittest.TestCase):
    setUp = baseline.Acceptance.setUp
    tearDown = baseline.Acceptance.tearDown
    login = baseline.Acceptance.login

    def published_graph(self):
        g = graph([node('t', 'manual_trigger'), node('c', 'close_conversation')], [('t', 'out', 'c')])
        created = self.client.post('/api/v2/workflows/graph', json={'name': 'Welcome', 'graph': g})
        self.assertEqual(created.status_code, 201, created.text)
        ident = created.json()['id']
        published = self.client.post('/api/v2/workflows/%s/graph/publish' % ident, json={'revision': 1})
        self.assertEqual(published.status_code, 200, published.text)
        return ident, g

    def test_workflow_copy_is_an_inactive_draft_with_the_same_graph(self):
        self.login()
        ident, g = self.published_graph()
        copy = self.client.post('/api/v2/workflows/%s/duplicate' % ident, json={'name': 'Welcome (copy)'})
        self.assertEqual(copy.status_code, 201, copy.text)
        self.assertEqual(copy.json()['format'], 'graph')
        new = copy.json()['id']
        self.assertNotEqual(new, ident)
        read = self.client.get('/api/v2/workflows/%s/graph' % new).json()
        self.assertEqual((read['name'], read['revision'], read['active'], read['published_version']), ('Welcome (copy)', 1, False, None))
        self.assertEqual(read['graph'], g)
        listed = {f['id']: f for f in self.client.get('/api/v2/workflows').json()}
        self.assertIsNone(listed[new]['active_trigger'])
        self.assertIsNone(listed[new]['published_revision'])
        self.assertTrue(listed[ident]['active_trigger'])
        with transaction() as db:
            self.assertEqual(rows(db, 'SELECT id FROM workflow_versions WHERE flow_id=?', (new,)), [])
            entry = one(db, "SELECT entity_id,detail FROM audit WHERE action='workflow.duplicated'")
        self.assertEqual((entry['entity_id'], entry['detail']), (new, ident))

    def test_linear_workflow_copy_keeps_steps_and_gate(self):
        self.login()
        body = {'name': 'Route', 'trigger': 'opened', 'gate': {'match': 'all', 'conditions': [{'field': 'priority', 'value': 'urgent'}]},
                'steps': [{'action': 'assign', 'value': 'support'}]}
        created = self.client.post('/api/v2/workflows', json=body)
        self.assertEqual(created.status_code, 201, created.text)
        copy = self.client.post('/api/v2/workflows/%s/duplicate' % created.json()['id'], json={'name': 'Route 2'})
        self.assertEqual(copy.status_code, 201, copy.text)
        self.assertEqual(copy.json()['format'], 'steps')
        detail = self.client.get('/api/v2/workflows/' + copy.json()['id']).json()
        self.assertEqual((detail['name'], detail['trigger_type'], detail['active_trigger']), ('Route 2', 'opened', None))
        self.assertEqual(detail['draft'][0]['value'], 'support')
        self.assertEqual(detail['gate']['conditions'], body['gate']['conditions'])

    def test_workflow_copy_is_scoped_to_the_organization_and_managers(self):
        self.login()
        ident, _ = self.published_graph()
        path = '/api/v2/workflows/%s/duplicate' % ident
        self.assertEqual(self.client.post(path, json={'name': ''}).status_code, 422)
        self.assertEqual(self.client.post(path, json={'name': 'x', 'graph': {}}).status_code, 422)
        self.login('sales-a')
        self.assertEqual(self.client.post(path, json={'name': 'Copy'}).status_code, 403)
        self.login('admin-b')
        self.assertEqual(self.client.post(path, json={'name': 'Copy'}).status_code, 404)
        with transaction() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM workspace_flows').fetchone()[0], 1)

    def agent(self):
        config = {'name': 'Reception', 'sources': [{'title': 'ساعات العمل', 'answer': 'من التاسعة إلى الخامسة'}], 'tools': ['followup']}
        created = self.client.post('/api/v2/agents', json=config)
        self.assertEqual(created.status_code, 201, created.text)
        base = '/api/v2/agents/' + created.json()['id']
        tested = self.client.post(base + '/playground', json={'question': 'ساعات العمل', 'expected': 'answer', 'save': True})
        self.assertEqual(tested.status_code, 200, tested.text)
        self.assertEqual(self.client.post(base + '/publish', json={'revision': 1}).status_code, 200)
        return created.json()['id']

    def test_agent_copy_is_an_untested_draft_with_scenarios(self):
        self.login()
        ident = self.agent()
        copy = self.client.post('/api/v2/agents/%s/duplicate' % ident, json={'name': 'Reception (copy)'})
        self.assertEqual(copy.status_code, 201, copy.text)
        new = copy.json()['id']
        detail = self.client.get('/api/v2/agents/' + new).json()
        self.assertEqual((detail['name'], detail['state'], detail['published'], detail['revision']), ('Reception (copy)', 'draft', 0, 1))
        self.assertEqual((detail['versions'], detail['deployments'], detail['activity']), ([], [], []))
        self.assertEqual(detail['publish_status'], 'test_current_draft_first')
        self.assertEqual(detail['draft']['name'], 'Reception (copy)')
        self.assertEqual(detail['draft']['sources'][0]['answer'], 'من التاسعة إلى الخامسة')
        self.assertEqual([s['expected'] for s in detail['scenarios']], ['answer'])
        original = self.client.get('/api/v2/agents/' + ident).json()
        self.assertNotEqual({s['id'] for s in detail['scenarios']}, {s['id'] for s in original['scenarios']})
        self.assertEqual(self.client.post('/api/v2/agents/%s/publish' % new, json={'revision': 1}).status_code, 409)
        with transaction() as db:
            entry = one(db, "SELECT entity_id,detail FROM audit WHERE action='agent.duplicated'")
        self.assertEqual((entry['entity_id'], entry['detail']), (new, ident))

    def test_agent_copy_respects_capacity_tenant_and_role(self):
        self.login()
        ident = self.agent()
        path = '/api/v2/agents/%s/duplicate' % ident
        self.login('sales-a')
        self.assertEqual(self.client.post(path, json={'name': 'Copy'}).status_code, 403)
        self.login('admin-b')
        self.assertEqual(self.client.post(path, json={'name': 'Copy'}).status_code, 404)
        self.login('provider')
        self.client.put('/api/admin/workspaces/a/agent-policy', json={'max_agents': 1, 'monthly_runs': 10, 'live_enabled': False, 'external_enabled': False}).raise_for_status()
        self.login()
        self.assertEqual(self.client.post(path, json={'name': 'Copy'}).status_code, 409)
        with transaction() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM ai_agents').fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM agent_scenarios').fetchone()[0], 1)


if __name__ == '__main__':
    unittest.main()
