"""P9-R5 advanced tasks: details, sanitized rich text, recurrence edit scopes, reminders, notifications, tenancy."""
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from labbily.main import app
from labbily.db import initialize, transaction, now, rows, one
from labbily.security import hash_password
from labbily.identity import create_account
from labbily import task_engine

PASSWORD = 'test-only-long-password'
HASH = hash_password(PASSWORD)


def at(days=0, hours=0):
    return (datetime.now(timezone.utc) + timedelta(days=days, hours=hours)).strftime('%Y-%m-%dT%H:%M:%SZ')


class AdvancedTasks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.environment = dict(os.environ)
        os.environ.update(LABBILY_DB=self.temp.name + '/test.sqlite3', LABBILY_ENV='development', LABBILY_ORIGIN='http://localhost:8000')
        initialize()
        with transaction() as db:
            for tid in ['a', 'b']:
                db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)', (tid, 'Company ' + tid, now()))
            for ident, tid, role in [('admin-a', 'a', 'admin'), ('sales-a', 'a', 'sales'), ('sales-a2', 'a', 'sales'), ('admin-b', 'b', 'admin')]:
                create_account(db, *(ident, tid, ident + '@example.test', ident, HASH, role, now()))
        self.client = TestClient(app)
        self.client.__enter__()
        self.client.headers.update({'Origin': 'http://localhost:8000'})

    def tearDown(self):
        self.client.__exit__(None, None, None)
        os.environ.clear()
        os.environ.update(self.environment)
        self.temp.cleanup()

    def login(self, ident='admin-a'):
        r = self.client.post('/api/auth/login', json={'email': ident + '@example.test', 'password': PASSWORD})
        self.assertEqual(r.status_code, 200, r.text)
        self.client.headers['X-CSRF-Token'] = self.client.get('/api/me').json()['csrf']

    def create(self, **data):
        r = self.client.post('/api/tasks', json={'title': 'Call', 'due_at': at(2), **data})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def notices(self, user):
        with transaction() as db:
            return rows(db, 'SELECT title,kind,silent FROM notifications WHERE user_id=? ORDER BY created_at', (user,))

    def test_details_rich_text_is_sanitized_and_mentions_notify_once(self):
        self.login()
        body = ('<p onclick="x()">Hi <b>team</b> <script>alert(1)</script><a href="javascript:alert(1)">bad</a>'
                '<a href="https://example.test/a">ok</a> <span data-mention="sales-a">@sales-a</span>'
                '<span data-mention="admin-b">@b</span><img src=x onerror=alert(1)><u>u</u><ul><li>one</li></ul>')
        ident = self.create(kind='meeting', duration_minutes=45, body=body)['id']
        task = self.client.get('/api/tasks/' + ident).json()
        clean = task['body']
        self.assertNotIn('script', clean)
        self.assertNotIn('onclick', clean)
        self.assertNotIn('javascript', clean)
        self.assertNotIn('<img', clean)
        self.assertNotIn('admin-b', clean)          # another organization's member cannot be mentioned
        self.assertIn('rel="noopener noreferrer nofollow"', clean)
        self.assertIn('<span data-mention="sales-a" class="mention">', clean)
        self.assertEqual((task['kind'], task['duration_minutes']), ('meeting', 45))
        self.assertEqual([n['kind'] for n in self.notices('sales-a')], ['mention'])
        self.assertEqual(self.notices('admin-b'), [])
        # Saving again does not repeat the mention.
        self.client.patch('/api/tasks/' + ident, json={'body': clean}).raise_for_status()
        self.assertEqual(len(self.notices('sales-a')), 1)

    def test_assignment_notifies_the_new_owner(self):
        self.login()
        ident = self.create(owner_id='sales-a')['id']
        self.assertEqual([n['kind'] for n in self.notices('sales-a')], ['task'])
        self.client.patch('/api/tasks/' + ident, json={'owner_id': 'sales-a2'}).raise_for_status()
        self.assertEqual(len(self.notices('sales-a2')), 1)
        self.client.patch('/api/tasks/' + ident, json={'title': 'Renamed'}).raise_for_status()
        self.assertEqual(len(self.notices('sales-a2')), 1)
        self.assertEqual(self.notices('admin-a'), [])   # assigning to yourself is not a notification

    def test_reminders_and_overdue_are_sent_once_by_the_tick(self):
        self.login()
        soon = self.create(due_at=at(hours=3), reminders=[30, 120], owner_id='sales-a')['id']
        late = self.create(due_at=at(days=-1), owner_id='sales-a')['id']
        task = self.client.get('/api/tasks/' + soon).json()
        self.assertEqual(task['reminders'], [30, 120])
        # Time passes: the 120-minute reminder becomes due.
        with transaction() as db:
            db.execute("UPDATE task_reminders SET remind_at='2000-01-01T00:00:00Z' WHERE task_id=? AND minutes_before=120", (soon,))
        before = len(self.notices('sales-a'))
        self.assertGreater(task_engine.process_tasks(), 0)
        titles = [n['title'] for n in self.notices('sales-a')][before:]
        self.assertTrue(any('Task reminder' in t for t in titles))
        self.assertTrue(any('Task overdue' in t for t in titles))
        self.assertEqual(sum('Task reminder' in t for t in titles), 1)
        # Running again (a restart, an overlapping tick) sends nothing new.
        count = len(self.notices('sales-a'))
        task_engine.process_tasks()
        self.assertEqual(len(self.notices('sales-a')), count)
        # Completing the task before the remaining reminder means it is not sent.
        self.client.patch('/api/tasks/' + soon, json={'status': 'done'}).raise_for_status()
        with transaction() as db:
            db.execute("UPDATE task_reminders SET remind_at='2000-01-01T00:00:00Z' WHERE task_id=?", (soon,))
        task_engine.process_tasks()
        self.assertEqual(len(self.notices('sales-a')), count)
        self.assertTrue(late)

    def test_quiet_hours_store_reminders_silently(self):
        self.login()
        with transaction() as db:
            db.execute('INSERT INTO inbox_preferences(user_id,mentions,quiet_start,quiet_end) VALUES(?,?,?,?)', ('sales-a', 1, 0, 23))
            db.execute('UPDATE inbox_preferences SET quiet_end=0 WHERE user_id=?', ('sales-a',))
        self.create(due_at=at(days=-1), owner_id='sales-a')
        task_engine.process_tasks()
        self.assertTrue(all(n['silent'] for n in self.notices('sales-a') if 'overdue' in n['title']))

    def test_weekly_recurrence_is_idempotent_and_ends_by_count(self):
        self.login()
        first = self.create(due_at=at(1), recurrence={'freq': 'weekly', 'interval': 1, 'weekdays': [0, 3], 'end': {'type': 'count', 'count': 6}})
        with transaction() as db:
            series = one(db, 'SELECT * FROM task_series')
            self.assertEqual(series['ended'], 1)
            self.assertEqual(db.execute('SELECT count(*) FROM task_details WHERE series_id=?', (series['id'],)).fetchone()[0], 6)
            # A crash between generation steps, then a retry: no duplicates.
            db.execute("UPDATE task_series SET generated_until='0',ended=0")
        task_engine.process_tasks()
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM tasks').fetchone()[0], 6)
        self.assertTrue(first['series_id'])

    def test_daily_series_without_end_extends_its_window(self):
        self.login()
        self.create(due_at=at(1), recurrence={'freq': 'daily', 'interval': 2, 'end': {'type': 'never'}})
        with transaction() as db:
            count = db.execute('SELECT count(*) FROM tasks').fetchone()[0]
            self.assertTrue(40 <= count <= 46, count)
            db.execute("UPDATE task_series SET generated_until=?", (at(10),))
        task_engine.process_tasks()
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM tasks').fetchone()[0], count)

    def test_monthly_end_by_date_and_wall_clock_in_org_timezone(self):
        with transaction() as db:
            db.execute("UPDATE tenants SET timezone='Asia/Riyadh' WHERE id='a'")
        self.login()
        self.create(due_at='2030-01-31T06:00:00Z', recurrence={'freq': 'monthly', 'interval': 1, 'end': {'type': 'date', 'date': '2030-04-30'}})
        with transaction() as db:
            dues = [r['due_at'] for r in rows(db, 'SELECT due_at FROM tasks ORDER BY due_at')]
            ended = one(db, 'SELECT ended FROM task_series')['ended']
        # February has no 31st and April ends the rule; 09:00 Riyadh stays 06:00 UTC.
        self.assertEqual(dues, ['2030-01-31T06:00:00Z', '2030-03-31T06:00:00Z'])
        self.assertEqual(ended, 1)

    def test_edit_this_following_and_series(self):
        self.login()
        self.create(due_at=at(1), recurrence={'freq': 'daily', 'interval': 1, 'end': {'type': 'count', 'count': 5}})
        def series_tasks():
            with transaction() as db:
                return rows(db, 'SELECT t.id,t.title,t.due_at,t.status,d.series_id FROM tasks t JOIN task_details d ON d.task_id=t.id ORDER BY t.due_at')
        tasks = series_tasks()
        # This occurrence only.
        self.client.patch('/api/tasks/' + tasks[1]['id'], json={'title': 'Only this', 'scope': 'this'}).raise_for_status()
        self.assertEqual([t['title'] for t in series_tasks()], ['Call', 'Only this', 'Call', 'Call', 'Call'])
        # Complete the first one, then change this and following from the third.
        self.client.patch('/api/tasks/' + tasks[0]['id'], json={'status': 'done'}).raise_for_status()
        self.client.patch('/api/tasks/' + tasks[2]['id'], json={'title': 'Later', 'scope': 'following',
                                                              'recurrence': {'freq': 'daily', 'interval': 1, 'end': {'type': 'count', 'count': 3}}}).raise_for_status()
        after = series_tasks()
        self.assertEqual([t['title'] for t in after], ['Call', 'Only this', 'Later', 'Later', 'Later'])
        self.assertEqual(len({t['series_id'] for t in after}), 2)
        self.assertEqual(after[0]['status'], 'done')
        # Whole series: completed occurrences stay as history.
        self.client.patch('/api/tasks/' + after[1]['id'], json={'title': 'Renamed', 'scope': 'series',
                                                              'recurrence': {'freq': 'daily', 'interval': 1, 'end': {'type': 'count', 'count': 2}}}).raise_for_status()
        titles = [t['title'] for t in series_tasks()]
        self.assertEqual(titles.count('Call'), 1)       # the done one
        self.assertIn('Renamed', titles)
        # Delete following.
        later = [t for t in series_tasks() if t['title'] == 'Later']
        r = self.client.request('DELETE', '/api/tasks/' + later[1]['id'] + '?scope=following', json={})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual([t['title'] for t in series_tasks()].count('Later'), 1)

    def test_tenant_isolation_and_roles(self):
        self.login()
        ident = self.create(owner_id='sales-a', recurrence={'freq': 'daily', 'interval': 1, 'end': {'type': 'count', 'count': 2}})['id']
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/tasks/' + ident).status_code, 404)
        self.assertEqual(self.client.patch('/api/tasks/' + ident, json={'title': 'x', 'scope': 'series'}).status_code, 404)
        self.assertEqual(self.client.request('DELETE', '/api/tasks/' + ident + '?scope=series', json={}).status_code, 404)
        self.login('sales-a2')
        self.assertEqual(self.client.get('/api/tasks/' + ident).status_code, 403)
        self.assertEqual(self.client.patch('/api/tasks/' + ident, json={'title': 'x'}).status_code, 403)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/tasks/' + ident).status_code, 200)

    def test_task_detail_names_its_contact_within_the_organization(self):
        """R10.3: the task drawer links one contact; the detail names it, another organization's contact is refused."""
        with transaction() as db:
            for ident, tid, name in [('contact-a', 'a', 'Mona'), ('contact-b', 'b', 'Other org')]:
                db.execute('INSERT INTO contacts(id,tenant_id,name,phone,created_at) VALUES(?,?,?,?,?)', (ident, tid, name, '+966500000' + tid, now()))
        self.login()
        ident = self.create(contact_id='contact-a')['id']
        task = self.client.get('/api/tasks/' + ident).json()
        self.assertEqual((task['contact_id'], task['contact_name'], task['contact_phone']), ('contact-a', 'Mona', '+966500000a'))
        self.assertEqual(self.client.post('/api/tasks', json={'title': 'X', 'due_at': at(1), 'contact_id': 'contact-b'}).status_code, 404)
        self.assertEqual(self.client.patch('/api/tasks/' + ident, json={'contact_id': 'contact-b'}).status_code, 404)
        self.client.patch('/api/tasks/' + ident, json={'contact_id': ''}).raise_for_status()
        task = self.client.get('/api/tasks/' + ident).json()
        self.assertEqual((task['contact_id'], task['contact_name']), (None, ''))

    def test_invalid_payloads_are_refused(self):
        self.login()
        for bad in [{'kind': 'party'}, {'duration_minutes': -5}, {'reminders': [30] * 6}, {'reminders': ['x']},
                    {'recurrence': {'freq': 'hourly'}}, {'recurrence': {'freq': 'daily', 'interval': 0}},
                    {'recurrence': {'freq': 'daily', 'end': {'type': 'count', 'count': 5000}}}, {'body': 'x' * 50000}]:
            self.assertEqual(self.client.post('/api/tasks', json={'title': 'Bad', 'due_at': at(1), **bad}).status_code, 422, bad)
        self.assertEqual(self.client.patch('/api/tasks/nope', json={'title': 'x', 'scope': 'galaxy'}).status_code, 422)


if __name__ == '__main__':
    unittest.main()
