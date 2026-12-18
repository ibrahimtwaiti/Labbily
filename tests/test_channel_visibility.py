import os
import unittest
from cryptography.fernet import Fernet
import test_acceptance as base
from labbily.db import transaction, now, one

URL = '/api/admin/channel-visibility'


class Base(unittest.TestCase):
    login = base.Acceptance.login
    tearDown = base.Acceptance.tearDown

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ.update(LABBILY_TOKEN_ENCRYPTION_KEY=Fernet.generate_key().decode(), META_SIGNUP_MODE='test', META_TEST_TENANTS='a,b')

    def put(self, data):
        self.login('provider')
        return self.client.put(URL, json=data)

    def simulation(self, ident):
        self.login(ident)
        return 'simulation' in self.client.get('/api/v2/accounts').json()


class Visibility(Base):
    def meta_calls(self):
        return {path: self.client.post(path, json={}) for path in
                ('/api/v2/meta/whatsapp/start', '/api/v2/meta/pages/start', '/api/v2/meta/instagram/start')}

    def test_meta_is_visible_by_default(self):
        self.login('provider')
        self.assertEqual(self.client.get(URL).json()['meta'], {'mode': 'all', 'tenants': []})
        self.login()
        for path, response in self.meta_calls().items():
            self.assertNotEqual(response.json().get('detail'), 'meta_hidden', path)
        self.assertTrue(self.client.get('/api/v2/accounts').json()['meta']['visible'])

    def test_selected_hides_new_meta_connections_but_keeps_existing_accounts(self):
        with transaction() as db:
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) "
                       "VALUES('wa-a','a','whatsapp','111','Existing WhatsApp','v26.0','verified',?)", (now(),))
        self.assertEqual(self.put({'meta': {'mode': 'selected', 'tenants': ['b']}}).status_code, 200)
        self.assertEqual(self.client.get(URL).json()['meta'], {'mode': 'selected', 'tenants': ['b']})
        self.login()
        for path, response in self.meta_calls().items():
            self.assertEqual((response.status_code, response.json()['detail']), (403, 'meta_hidden'), path)
        listing = self.client.get('/api/v2/accounts').json()
        self.assertFalse(listing['meta']['visible'])
        self.assertEqual([a['id'] for a in listing['accounts']], ['wa-a'])
        self.assertFalse(self.client.get('/api/v2/meta/readiness').json()['signup_available'])
        self.assertFalse(self.client.get('/api/v2/meta/pages').json()['signup_available'])
        self.login('admin-b')
        for path, response in self.meta_calls().items():
            self.assertNotEqual(response.json().get('detail'), 'meta_hidden', path)

    def test_none_and_empty_selection_hide_everyone(self):
        for data in ({'mode': 'none'}, {'mode': 'selected', 'tenants': []}):
            self.assertEqual(self.put({'meta': data}).status_code, 200)
            for ident in ('admin-a', 'admin-b'):
                self.login(ident)
                self.assertEqual(self.client.post('/api/v2/meta/whatsapp/start', json={}).json()['detail'], 'meta_hidden')

    def test_validation_and_roles(self):
        for data in ({}, {'meta': {'mode': 'some'}}, {'meta': {'mode': 'selected', 'tenants': ['missing']}},
                     {'meta': {'mode': 'all', 'extra': 1}}, {'ads': {'mode': 'all'}}, {'meta': {'mode': 'selected', 'tenants': 'a'}}):
            self.assertEqual(self.put(data).status_code, 422, data)
        self.login()
        self.assertEqual(self.client.get(URL).status_code, 403)
        self.assertEqual(self.client.put(URL, json={'meta': {'mode': 'none'}}).status_code, 403)

    def test_change_is_audited(self):
        self.put({'meta': {'mode': 'none'}})
        with transaction() as db:
            self.assertTrue(one(db, "SELECT 1 FROM audit WHERE action='provider.channel_visibility'"))



class ZernioVisibility(Base):
    def setUp(self):
        super().setUp()
        os.environ['LABBILY_LOCAL_ONLY'] = '1'

    def test_all_reaches_every_company_including_new_ones(self):
        self.assertEqual(self.put({'zernio': {'mode': 'all'}}).status_code, 200)
        self.assertEqual(self.client.get(URL).json()['zernio'], {'mode': 'all', 'tenants': ['a', 'b'], 'available': True})
        with transaction() as db:
            db.execute("INSERT INTO tenants(id,name,created_at) VALUES('c','Company c',?)", (now(),))
            db.execute("UPDATE users SET tenant_id='c' WHERE id='admin-b'")
        self.assertTrue(self.simulation('admin-a'))
        self.assertTrue(self.simulation('admin-b'))

    def test_selected_limits_and_pauses_the_others(self):
        self.put({'zernio': {'mode': 'all'}})
        self.assertEqual(self.put({'zernio': {'mode': 'selected', 'tenants': ['a']}}).status_code, 200)
        self.assertEqual(self.client.get(URL).json()['zernio']['tenants'], ['a'])
        self.assertTrue(self.simulation('admin-a'))
        self.assertFalse(self.simulation('admin-b'))
        with transaction() as db:
            self.assertTrue(one(db, "SELECT 1 FROM audit WHERE action='zernio.pause' AND tenant_id='b'"))
            self.assertFalse(one(db, "SELECT 1 FROM audit WHERE action='zernio.pause' AND tenant_id='a'"))

    def test_legacy_toggle_while_all_switches_to_selected(self):
        self.put({'zernio': {'mode': 'all'}})
        self.assertEqual(self.client.put('/api/admin/workspaces/b/zernio', json={'enabled': False}).status_code, 200)
        self.assertEqual(self.client.get(URL).json()['zernio']['mode'], 'selected')
        self.assertEqual(self.client.get(URL).json()['zernio']['tenants'], ['a'])
        self.assertFalse(self.simulation('admin-b'))

    def test_zernio_needs_the_simulation(self):
        del os.environ['LABBILY_LOCAL_ONLY']
        self.assertEqual(self.put({'zernio': {'mode': 'all'}}).status_code, 403)
        self.assertFalse(self.client.get(URL).json()['zernio']['available'])


if __name__ == '__main__':
    unittest.main()
