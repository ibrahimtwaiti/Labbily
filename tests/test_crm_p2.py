"""P2 CRM: stage pipeline (CRM-03), board move (CRM-01), notes (CRM-07), tasks (CRM-08),
filtered export with injection guard (CRM-06), all tenant-scoped."""
import csv
import io
import json
import unittest

import test_acceptance as base
from labbily.db import now, one, rows, transaction


class CrmP2(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    post = base.Acceptance.post
    create_contact = base.Acceptance.create_contact

    def delete(self, url, params=None):
        return self.client.request('DELETE', url, params=params, json={})

    def profile(self, cid):
        return next(c for c in self.client.get('/api/v2/crm/contacts').json()['items'] if c['id'] == cid)

    def test_stage_pipeline_rename_order_and_delete_with_reassignment(self):
        self.login()
        ids = [self.client.post('/api/v2/crm/stages', json={'name': n}).json()['id'] for n in ('Qualified', 'Proposal')]
        self.assertEqual(self.client.post('/api/v2/crm/stages', json={'name': 'qualified'}).status_code, 409)
        self.assertEqual([s['name'] for s in self.client.get('/api/v2/crm/settings').json()['stages']], ['Qualified', 'Proposal'])
        self.client.put('/api/v2/crm/stages-order', json={'ids': ids[::-1]}).raise_for_status()
        self.assertEqual([s['id'] for s in self.client.get('/api/v2/crm/settings').json()['stages']], ids[::-1])
        self.assertEqual(self.client.put('/api/v2/crm/stages-order', json={'ids': ids[:1]}).status_code, 409)
        self.client.put('/api/v2/crm/stages/' + ids[0], json={'name': 'Hot lead'}).raise_for_status()
        cid = self.create_contact()
        r = self.client.put(f'/api/v2/crm/contacts/{cid}/stage', json={'stage': ids[0], 'revision': 0})
        self.assertEqual(r.json(), {'revision': 1})
        # A stale board drop is refused and changes nothing.
        self.assertEqual(self.client.put(f'/api/v2/crm/contacts/{cid}/stage', json={'stage': 'customer', 'revision': 0}).status_code, 409)
        self.assertEqual(self.profile(cid)['stage'], ids[0])
        # A workflow that sets the stage blocks deletion.
        with transaction() as db:
            db.execute("INSERT INTO workspace_flows(id,tenant_id,name,trigger_type,draft) VALUES('f1','a','Flow','manual',?)", (json.dumps([{'action': 'stage', 'value': ids[0]}]),))
        self.assertEqual(self.delete(f'/api/v2/crm/stages/{ids[0]}', params={'reassign_to': 'customer'}).status_code, 409)
        with transaction() as db:
            db.execute("DELETE FROM workspace_flows WHERE id='f1'")
        self.assertEqual(self.delete(f'/api/v2/crm/stages/{ids[0]}', params={'reassign_to': ids[0]}).status_code, 422)
        self.assertEqual(self.delete(f'/api/v2/crm/stages/{ids[0]}', params={'reassign_to': 'missing'}).status_code, 422)
        r = self.delete(f'/api/v2/crm/stages/{ids[0]}', params={'reassign_to': ids[1]})
        self.assertEqual(r.json(), {'moved': 1})
        self.assertEqual(self.profile(cid)['stage'], ids[1])
        self.assertEqual(self.client.get(f'/api/v2/crm/contacts/{cid}/history').json()[0]['stage'], ids[1])
        # Another organization cannot touch these stages.
        self.login('admin-b')
        self.assertEqual(self.client.put('/api/v2/crm/stages/' + ids[1], json={'name': 'X'}).status_code, 404)
        self.assertEqual(self.delete(f'/api/v2/crm/stages/{ids[1]}', params={'reassign_to': 'new'}).status_code, 404)
        self.assertEqual(self.client.put(f'/api/v2/crm/contacts/{cid}/stage', json={'stage': 'new', 'revision': 2}).status_code, 404)

    def test_notes_are_internal_one_level_and_scoped(self):
        self.login()
        cid = self.create_contact()
        path = f'/api/v2/crm/contacts/{cid}/notes'
        top = self.client.post(path, json={'body': 'Prefers mornings'}).json()['id']
        reply = self.client.post(path, json={'body': 'Confirmed', 'parent_id': top})
        self.assertEqual(reply.status_code, 201)
        self.assertEqual(self.client.post(path, json={'body': 'Too deep', 'parent_id': reply.json()['id']}).status_code, 422)
        self.assertEqual([n['body'] for n in self.client.get(path).json()], ['Prefers mornings', 'Confirmed'])
        self.login('sales-a')
        self.assertEqual(self.delete(f'{path}/{top}').status_code, 403)
        self.login('admin-b')
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.post(path, json={'body': 'x'}).status_code, 404)
        self.login()
        self.delete(f'{path}/{top}').raise_for_status()
        self.assertEqual(self.client.get(path).json(), [])
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM service_messages').fetchone()[0], 0)

    def test_tasks_link_to_contacts_and_distinguish_cancel_from_delete(self):
        self.login()
        cid = self.create_contact()
        task = self.post('/tasks', {'title': 'Call back', 'due_at': '2026-12-10T09:00:00+03:00', 'contact_id': cid}).json()['id']
        self.post('/tasks', {'title': 'Unrelated', 'due_at': '2026-12-11T09:00:00+03:00'})
        self.assertEqual([t['id'] for t in self.client.get('/api/tasks', params={'contact_id': cid}).json()], [task])
        self.client.patch('/api/tasks/' + task, json={'status': 'cancelled'}).raise_for_status()
        with transaction() as db:
            row = one(db, 'SELECT status,closed_at FROM tasks WHERE id=?', (task,))
        self.assertEqual(row['status'], 'cancelled'); self.assertTrue(row['closed_at'])
        self.assertTrue(rows_with(self, 'task.updated', task))
        self.delete('/api/tasks/' + task).raise_for_status()
        self.assertEqual(self.client.get('/api/tasks', params={'contact_id': cid}).json(), [])
        self.assertTrue(rows_with(self, 'task.deleted', task))
        self.login('admin-b')
        self.assertEqual(self.post('/tasks', {'title': 'X', 'due_at': '2026-12-10T09:00:00+03:00', 'contact_id': cid}).status_code, 404)

    def test_filtered_export_chooses_columns_and_escapes_formulas(self):
        self.login()
        self.create_contact('=HYPERLINK("http://example.invalid")', '+966500000010')
        self.create_contact('Plain', '+966500000011')
        r = self.client.get('/api/v2/crm/contacts/export', params={'q': 'hyperlink', 'fields': 'name,phone,stage'})
        self.assertEqual(r.status_code, 200)
        self.assertIn('no-store', r.headers['cache-control'])
        data = list(csv.reader(io.StringIO(r.text.lstrip('﻿'))))
        self.assertEqual(data[0], ['name', 'phone', 'stage'])
        self.assertEqual(len(data), 2)
        self.assertTrue(data[1][0].startswith("'="))
        self.assertEqual(self.client.get('/api/v2/crm/contacts/export', params={'fields': 'password_hash'}).status_code, 422)
        self.assertTrue(rows_with(self, 'contacts.export.filtered', 'a'))
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/crm/contacts/export').status_code, 403)
        self.login('admin-b')
        self.assertEqual(len(list(csv.reader(io.StringIO(self.client.get('/api/v2/crm/contacts/export').text.lstrip('﻿'))))), 1)


def rows_with(test, action, entity):
    with transaction() as db:
        return rows(db, 'SELECT id FROM audit WHERE action=? AND entity_id=?', (action, entity))


if __name__ == '__main__':
    unittest.main()
