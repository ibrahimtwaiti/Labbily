"""P10-R R5: the channel cards read eligibility from the server and stay behind the settings permission."""
import unittest

import test_acceptance as base


class ChannelCards(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def test_only_settings_roles_read_or_add_connections_and_eligibility_comes_from_the_server(self):
        for role in ('sales-a', 'reader-a'):
            self.login(role)
            self.assertEqual(self.client.get('/api/v2/accounts').status_code, 403)
            self.assertEqual(self.client.post('/api/v2/accounts', json={'channel': 'tiktok', 'provider_id': 'x1', 'label': 'X', 'api_version': 'v1.0'}).status_code, 403)
        self.login()
        data = self.client.get('/api/v2/accounts').json()
        messaging = {c['channel']: c['messaging'] for c in data['capabilities']}
        # The cards mark these unavailable and offer no connect action; the server refuses messaging for them as well.
        self.assertEqual({k: messaging[k] for k in ('whatsapp', 'instagram', 'messenger', 'tiktok', 'snapchat')},
                         {'whatsapp': True, 'instagram': True, 'messenger': True, 'tiktok': False, 'snapchat': False})
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/accounts').json()['accounts'], [])


if __name__ == '__main__':
    unittest.main()
