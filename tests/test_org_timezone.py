"""P10.7: the organization's timezone is the one source for wall-clock time (pickers, business hours, reports,
quiet hours), settable only by that organization's settings members, and stored instants never change with it."""
import unittest
from datetime import datetime
from unittest.mock import patch
from zoneinfo import ZoneInfo
import test_acceptance as baseline
from labbily.db import transaction, one, tenant_zone
from labbily import service as s
from labbily.access_policy import notify


class OrganizationTimezone(unittest.TestCase):
    setUp = baseline.Acceptance.setUp
    tearDown = baseline.Acceptance.tearDown
    login = baseline.Acceptance.login

    def set_zone(self, zone, name='Company a'):
        return self.client.put('/api/v2/workspace/organization', json={'name': name, 'timezone': zone})

    def test_an_admin_sets_the_zone_and_every_reader_follows_it(self):
        self.login()
        self.assertEqual(self.client.get('/api/me').json()['timezone'], 'Asia/Riyadh')  # default
        r = self.set_zone('America/New_York')
        self.assertEqual((r.status_code, r.json()['timezone']), (200, 'America/New_York'))
        self.assertEqual(self.client.get('/api/me').json()['timezone'], 'America/New_York')
        self.assertEqual(self.client.get('/api/v2/settings').json()['timezone'], 'America/New_York')
        self.assertEqual(self.client.get('/api/v2/reports').json()['timezone'], 'America/New_York')
        # Renaming without a zone keeps the zone.
        self.assertEqual(self.client.put('/api/v2/workspace/organization', json={'name': 'Renamed'}).json()['timezone'], 'America/New_York')
        # Saving service settings never replaces the organization's zone.
        cfg = self.client.get('/api/v2/settings').json()
        self.assertEqual(self.client.put('/api/v2/settings', json={**cfg, 'timezone': 'Asia/Tokyo'}).json()['timezone'], 'America/New_York')
        with transaction() as db:
            self.assertTrue(one(db, "SELECT id FROM audit WHERE action='workspace.organization.updated' AND tenant_id='a'"))

    def test_only_real_zones_are_accepted(self):
        self.login()
        for zone in ['Mars/Phobos', '', 'UTC; DROP TABLE tenants', '../../etc/localtime', 'x' * 65]:
            with self.subTest(zone=zone):
                self.assertEqual(self.set_zone(zone).status_code, 422)
        with transaction() as db: self.assertEqual(tenant_zone(db, 'a'), 'Asia/Riyadh')

    def test_zone_belongs_to_one_organization_and_needs_settings_permission(self):
        self.login('admin-b')
        self.assertEqual(self.set_zone('Europe/London', 'Company b').status_code, 200)
        self.login('sales-a')
        self.assertEqual(self.set_zone('Asia/Tokyo').status_code, 403)
        self.login('reader-a')
        self.assertEqual(self.set_zone('Asia/Tokyo').status_code, 403)
        with transaction() as db:
            self.assertEqual((tenant_zone(db, 'a'), tenant_zone(db, 'b')), ('Asia/Riyadh', 'Europe/London'))
        self.login()
        self.assertEqual(self.client.get('/api/me').json()['timezone'], 'Asia/Riyadh')

    def test_business_hours_follow_the_organization(self):
        with transaction() as db:
            db.execute("UPDATE tenants SET timezone='America/New_York' WHERE id='a'")
            cfg = s.settings(db, 'a')
        self.assertEqual(cfg['timezone'], 'America/New_York')
        # Monday 2026-12-07, 09:00-10:00 in New York is 17:00-18:00 in Riyadh (after a Riyadh 9-17 day).
        start = int(datetime(2026, 12, 7, 9, tzinfo=ZoneInfo('America/New_York')).timestamp())
        config = {**cfg, 'workdays': [0, 1, 2, 3, 4], 'holidays': [], 'start_hour': 9, 'end_hour': 17}
        self.assertEqual(s.business_seconds(start, start + 3600, config), 3600)
        self.assertEqual(s.business_seconds(start, start + 3600, {**config, 'timezone': 'Asia/Riyadh'}), 0)

    def test_quiet_hours_use_the_members_organization_clock(self):
        with transaction() as db:
            db.execute("UPDATE tenants SET timezone='America/New_York' WHERE id='a'")
            db.execute("INSERT INTO inbox_preferences(user_id,mentions,quiet_start,quiet_end) VALUES('admin-a',1,22,6) ON CONFLICT(user_id) DO UPDATE SET quiet_start=22,quiet_end=6")
        # 03:00 in New York (quiet), 11:00 in Riyadh (not quiet).
        night = datetime(2026, 12, 7, 3, tzinfo=ZoneInfo('America/New_York')).timestamp()
        with patch('labbily.access_policy.time.time', return_value=night), transaction() as db:
            notify(db, 'admin-a', 'Night note', 'e1', 'general', 'tz-quiet-1')
            self.assertEqual(one(db, "SELECT silent FROM notifications WHERE dedupe_key='tz-quiet-1'")['silent'], 1)

    def test_stored_instants_do_not_move_when_the_zone_changes(self):
        self.login()
        r = self.client.post('/api/tasks', json={'title': 'Call back', 'due_at': '2026-12-10T06:00:00.000Z'})
        self.assertIn(r.status_code, (200, 201), r.text)
        before = next(t for t in self.client.get('/api/tasks').json() if t['title'] == 'Call back')['due_at']
        self.set_zone('Pacific/Auckland')
        after = next(t for t in self.client.get('/api/tasks').json() if t['title'] == 'Call back')['due_at']
        self.assertEqual(before, after)


if __name__ == '__main__':
    unittest.main()
