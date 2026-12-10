"""UX reset pilot: the organization profile is validated, persisted, tenant-scoped and limited to settings roles."""
import unittest

import test_acceptance as base


class OrganizationProfile(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def put(self, **changes):
        return self.client.put('/api/v2/workspace/organization', json={'name': 'Org A', **changes})

    def test_profile_fields_persist_and_are_validated(self):
        self.login()
        first = self.client.get('/api/v2/workspace/organization').json()
        self.assertEqual({k: first[k] for k in ('industry', 'team_size', 'country', 'phone', 'website')},
                         {'industry': '', 'team_size': '', 'country': '', 'phone': '', 'website': ''})
        self.assertIn(['SA', '966'], first['options']['countries'])
        saved = self.put(industry='retail', team_size='11-50', country='SA', phone='00966 50 123 4567',
                         website='shop.example.com', timezone='Asia/Riyadh')
        self.assertEqual(saved.status_code, 200, saved.text)
        again = self.client.get('/api/v2/workspace/organization').json()
        self.assertEqual({k: again[k] for k in ('name', 'industry', 'team_size', 'country', 'phone', 'website', 'timezone')},
                         {'name': 'Org A', 'industry': 'retail', 'team_size': '11-50', 'country': 'SA',
                          'phone': '+966501234567', 'website': 'https://shop.example.com', 'timezone': 'Asia/Riyadh'})
        # A save that leaves a field out keeps it; an empty value clears an optional field.
        self.assertEqual(self.put().json()['industry'], 'retail')
        self.assertEqual(self.put(website='').json()['website'], '')
        for field, value, code in (('industry', 'casino', 'invalid_industry'), ('team_size', '5000', 'invalid_team_size'),
                                   ('country', 'XX', 'invalid_country'), ('phone', '0501234567', 'invalid_phone'),
                                   ('website', 'javascript:alert(1)', 'invalid_website'),
                                   ('website', 'https://user:pw@example.com', 'invalid_website'),
                                   ('website', 'ftp://example.com', 'invalid_website')):
            response = self.put(**{field: value})
            self.assertEqual((response.status_code, response.json().get('detail')), (422, code), field)
        self.assertEqual(self.client.get('/api/v2/workspace/organization').json()['team_size'], '11-50')

    def test_other_roles_and_tenants_cannot_read_or_change_it(self):
        self.login()
        self.assertEqual(self.put(country='AE', industry='health').status_code, 200)
        for role in ('sales-a', 'reader-a'):
            self.login(role)
            self.assertEqual(self.client.get('/api/v2/workspace/organization').status_code, 403)
            self.assertEqual(self.put(country='EG').status_code, 403)
        self.login('admin-b')
        other = self.client.get('/api/v2/workspace/organization').json()
        self.assertEqual((other['country'], other['industry']), ('', ''))
        self.assertEqual(self.client.put('/api/v2/workspace/organization', json={'name': 'Org B', 'country': 'EG'}).status_code, 200)
        self.login()
        self.assertEqual(self.client.get('/api/v2/workspace/organization').json()['country'], 'AE')

    def test_onboarding_answers_are_offered_only_while_the_profile_is_empty(self):
        self.login()
        draft = {'revision': 0, 'step': 3, 'country': 'ae', 'activity': 'Shop', 'team_size': '2-10'}
        self.assertEqual(self.client.put('/api/v2/workspace-setup/draft', json=draft).status_code, 200)
        self.assertEqual(self.client.get('/api/v2/workspace/organization').json()['suggested'], {'country': 'AE', 'team_size': '2-10'})
        self.put(country='SA', team_size='1')
        self.assertEqual(self.client.get('/api/v2/workspace/organization').json()['suggested'], {})


if __name__ == '__main__':
    unittest.main()


class PhoneCountry(unittest.TestCase):
    """R03 (migration 037): the phone's country is stored apart from the organization's country."""
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    put = OrganizationProfile.put

    def test_shared_codes_keep_the_chosen_country_independent_of_the_organization_country(self):
        self.login()
        # An old record: a phone without a stored phone country.
        self.assertEqual(self.put(country='SA', phone='+15551234567').json()['phone_country'], '')
        saved = self.put(country='SA', phone='+1 555 123 4567', phone_country='ca')
        self.assertEqual(saved.status_code, 200, saved.text)
        again = self.client.get('/api/v2/workspace/organization').json()
        self.assertEqual((again['country'], again['phone'], again['phone_country']), ('SA', '+15551234567', 'CA'))
        # Saving other fields keeps it; GB and RU/KZ work the same way.
        self.assertEqual(self.put(industry='retail').json()['phone_country'], 'CA')
        self.assertEqual(self.put(phone='+7 701 123 4567', phone_country='KZ').json()['phone_country'], 'KZ')
        self.assertEqual(self.put(phone='+44 20 7946 0000', phone_country='GB').json()['phone_country'], 'GB')

    def test_invalid_or_mismatched_phone_country_is_refused_and_clearing_the_phone_clears_it(self):
        self.login()
        self.put(phone='+966501234567', phone_country='SA')
        for changes, code in (({'phone_country': 'XX'}, 'invalid_phone_country'),
                              ({'phone_country': 'US'}, 'phone_country_mismatch'),
                              ({'phone': '+15551234567'}, 'phone_country_mismatch'),
                              ({'phone_country': 'S1'}, 'invalid_phone_country')):
            response = self.put(**changes)
            self.assertEqual((response.status_code, response.json().get('detail')), (422, code), changes)
        self.assertEqual(self.client.get('/api/v2/workspace/organization').json()['phone_country'], 'SA')
        self.assertEqual(self.put(phone='').json()['phone_country'], '')

    def test_roles_and_tenants(self):
        self.login()
        self.put(phone='+15551234567', phone_country='US')
        self.login('sales-a')
        self.assertEqual(self.put(phone='+15551234567', phone_country='CA').status_code, 403)
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/workspace/organization').json()['phone_country'], '')
        self.login()
        self.assertEqual(self.client.get('/api/v2/workspace/organization').json()['phone_country'], 'US')
