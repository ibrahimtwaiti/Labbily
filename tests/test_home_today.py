import time
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock
import test_acceptance as base
from labbily import home_today
from labbily.db import transaction, now

URL = '/api/v2/home/today'


def stamp(delta):
    return (datetime.now(timezone.utc) + delta).strftime('%Y-%m-%dT%H:%M:%SZ')


class HomeToday(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def uid(self, email):
        with transaction() as db:
            return db.execute('SELECT id FROM users WHERE email=?', (email,)).fetchone()[0]

    def ticket(self, db, ident, tenant, account, assignee, directions, archived=None):
        clock = int(time.time())
        if not db.execute('SELECT 1 FROM service_accounts WHERE id=?', (account,)).fetchone():
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)",
                       (account, tenant, 'whatsapp', 'p-' + account, 'A', 'v1', 'verified', now()))
        db.execute("INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)",
                   ('i-' + ident, tenant, account, 'u-' + ident, 'Customer', now()))
        db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,assignee_id,archived_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
                   (ident, tenant, 'i-' + ident, assignee, archived, clock, clock))
        for i, direction in enumerate(directions):
            at = clock - (len(directions) - i) * 600
            db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
                       (f'{ident}-{i}', tenant, ident, account, direction, 'secret-body-text', 'received', at, at))

    def task(self, db, ident, owner, due, status='open', tenant='a'):
        db.execute('INSERT INTO tasks(id,tenant_id,owner_id,title,due_at,status,created_at) VALUES(?,?,?,?,?,?,?)',
                   (ident, tenant, owner, 'secret-task-title', due, status, now()))

    def seed(self):
        me, other = self.uid('admin-a@example.test'), self.uid('sales-a@example.test')
        with transaction() as db:
            db.execute("UPDATE tenants SET timezone='UTC' WHERE id='a'")
            self.ticket(db, 'w1', 'a', 'acc-a', me, ['in', 'out', 'in'])
            self.ticket(db, 'w2', 'a', 'acc-a', me, ['in'])
            self.ticket(db, 'replied', 'a', 'acc-a', me, ['in', 'out'])
            self.ticket(db, 'noted', 'a', 'acc-a', me, ['in', 'note'])
            self.ticket(db, 'archived', 'a', 'acc-a', me, ['in'], archived=int(time.time()))
            self.ticket(db, 'theirs', 'a', 'acc-a', other, ['in'])
            self.ticket(db, 'other-tenant', 'b', 'acc-b', me, ['in'])
            self.task(db, 'late', me, stamp(timedelta(days=-2)))
            self.task(db, 'soon', me, stamp(timedelta(minutes=1)))
            self.task(db, 'done', me, stamp(timedelta(minutes=2)), status='done')
            self.task(db, 'next-week', me, stamp(timedelta(days=7)))
            self.task(db, 'not-mine', other, stamp(timedelta(minutes=3)))
            db.execute("INSERT INTO notifications(id,user_id,title,entity_id,read,created_at,kind) VALUES('n1',?,'t','e',0,?,'task')", (me, now()))
            db.execute("INSERT INTO notifications(id,user_id,title,entity_id,read,created_at,kind) VALUES('n2',?,'t','e',1,?,'task')", (me, now()))
            db.execute("INSERT INTO notifications(id,user_id,title,entity_id,read,created_at,kind) VALUES('n3',?,'t','e',0,?,'task')", (other, now()))
            db.execute("UPDATE users SET accepting=0 WHERE id=?", (other,))

    def get(self, role='admin-a'):
        self.login(role)
        r = self.client.get(URL)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_reader_has_no_home(self):
        self.login('reader-a')
        self.assertEqual(self.client.get(URL).status_code, 403)

    def test_empty_shape(self):
        data = self.get()
        self.assertEqual(data['conversations'], {'waiting': 0, 'oldest_at': None})
        self.assertEqual(data['tasks'], {'today': 0, 'overdue': 0, 'next_at': None})
        self.assertEqual(data['notifications'], {'unread': 0})
        self.assertIn('zone', data)
        self.assertRegex(data['date'], r'^\d{4}-\d{2}-\d{2}$')
        self.assertGreaterEqual(data['team']['total'], data['team']['available'])

    def test_my_counts_only(self):
        self.seed()
        data = self.get()
        self.assertEqual(data['conversations']['waiting'], 3)   # w1, w2 and 'noted': an internal note is not a reply
        self.assertIsNotNone(data['conversations']['oldest_at'])
        self.assertEqual(data['tasks']['overdue'], 1)
        self.assertLessEqual(data['tasks']['today'], 1)   # 'soon' (due in a minute) is today unless the UTC day rolls over; exact rules below
        self.assertEqual(data['notifications'], {'unread': 1})
        self.assertNotIn('secret', str(data))
        with transaction() as db:
            total = db.execute("SELECT count(*) FROM users WHERE tenant_id='a' AND active=1 AND role IN ('admin','supervisor','sales')").fetchone()[0]
        self.assertEqual(data['team'], {'available': total - 1, 'total': total})

    def test_task_counts_are_disjoint_and_next_is_ahead(self):
        # P15 final review: a task due earlier today was counted as today and overdue, and next_at could be in the past.
        noon = datetime.now(timezone.utc).replace(hour=10, minute=0, second=0, microsecond=0)
        at = lambda hour: noon.replace(hour=hour).strftime('%Y-%m-%dT%H:%M:%SZ')
        me = self.uid('admin-a@example.test')
        with transaction() as db:
            db.execute("UPDATE tenants SET timezone='UTC' WHERE id='a'")
            self.task(db, 'yesterday', me, (noon - timedelta(days=1)).strftime('%Y-%m-%dT%H:%M:%SZ'))
            self.task(db, 'this-morning', me, at(8))
            self.task(db, 'afternoon', me, at(15))
            self.task(db, 'tomorrow', me, (noon + timedelta(days=1)).strftime('%Y-%m-%dT%H:%M:%SZ'))

        class Frozen(datetime):
            @classmethod
            def now(cls, tz=None):
                return noon.astimezone(tz)
        with mock.patch.object(home_today, 'datetime', Frozen):
            data = self.get()
        self.assertEqual(data['tasks'], {'today': 1, 'overdue': 2, 'next_at': at(15)})

    def test_other_user_and_tenant(self):
        self.seed()
        sales = self.get('sales-a')
        self.assertEqual(sales['conversations']['waiting'], 1)
        self.assertEqual(sales['notifications'], {'unread': 1})
        self.assertEqual(self.get('admin-b')['conversations']['waiting'], 0)


if __name__ == '__main__':
    unittest.main()
