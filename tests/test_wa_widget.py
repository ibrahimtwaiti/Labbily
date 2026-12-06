"""P9-R7 WhatsApp website widget: config validation, allowed domains, the public payload hides numbers, mandatory
phone with consent, CRM dedupe, safe {{page_link}}, daily counters, rate limits, tenant and role isolation."""
import unittest
from urllib.parse import unquote

import test_acceptance as base
from labbily import wa_widget
from labbily.db import one, rows, transaction

SITE = 'https://shop.example.com'


def config(**extra):
    return {'buttons': [
        {'id': 'sales', 'label': {'ar': 'المبيعات', 'en': 'Sales'}, 'number': '+966 50 000 0001', 'icon': 'sales',
         'message': {'ar': 'مرحبًا، أسأل عن {{page_link}}', 'en': 'Hi, about {{page_link}}'}},
        {'id': 'support', 'label': {'ar': 'الدعم', 'en': 'Support'}, 'number': '00966500000002', 'message': {'en': 'Help please'}}],
        'texts': {'ar': {'title': 'تواصل معنا'}, 'en': {'title': 'Talk to us'}}, **extra}


class WhatsAppWidget(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def widget(self, **extra):
        self.login()
        r = self.client.post('/api/v2/wa-widgets', json={'label': 'Shop', 'origins': [SITE], 'config': config(), **extra})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def public(self, method, key, path, origin=SITE, json=None):
        return self.client.request(method, '/api/public/wa-widget/%s/%s' % (key, path), headers={'Origin': origin, 'Content-Type': 'application/json'},
                                   json=json if json is not None else ({} if method == 'POST' else None))

    def test_public_flow_dedupes_contacts_and_counts(self):
        key = self.widget()['public_key']
        listed = self.client.get('/api/v2/wa-widgets').json()['widgets'][0]
        self.assertEqual(listed['config']['buttons'][0]['number'], '+966500000001')    # normalized E.164
        cfg = self.public('GET', key, 'config')
        self.assertEqual((cfg.status_code, cfg.headers['access-control-allow-origin']), (200, SITE))
        self.assertNotIn('9665', cfg.text)                                              # numbers stay on the server
        self.assertEqual([b['id'] for b in cfg.json()['buttons']], ['sales', 'support'])
        self.assertEqual(self.public('OPTIONS', key, 'leads').status_code, 204)
        self.assertEqual(self.public('GET', key, 'config', origin='https://evil.example').status_code, 404)
        self.assertEqual(self.public('POST', key, 'events', json={'event': 'impression'}).status_code, 202)
        self.assertEqual(self.public('POST', key, 'events', json={'event': 'contact'}).status_code, 422)   # only browser events
        lead = {'button': 'sales', 'phone': '+966 55 123 4567', 'consent': True, 'language': 'ar',
                'page': SITE + '/p/shoes?color=red&session_id=abc&token=x&ref=a@b.c#reviews'}
        self.assertEqual(self.public('POST', key, 'leads', json=lead | {'consent': False}).status_code, 422)
        self.assertEqual(self.public('POST', key, 'leads', json=lead | {'phone': '0551234567'}).status_code, 422)
        first = self.public('POST', key, 'leads', json=lead)
        self.assertEqual(first.status_code, 201, first.text)
        url = first.json()['url']
        self.assertTrue(url.startswith('https://wa.me/966500000001?text='))
        self.assertEqual(unquote(url.split('text=')[1]), 'مرحبًا، أسأل عن ' + SITE + '/p/shoes?color=red')
        self.assertEqual(self.public('POST', key, 'leads', json=lead | {'phone': '00966551234567', 'button': 'support', 'language': 'en'}).status_code, 201)
        with transaction() as db:
            contacts = rows(db, "SELECT * FROM contacts WHERE tenant_id='a' AND phone='+966551234567'")
            self.assertEqual((len(contacts), contacts[0]['marketing_consent'], contacts[0]['tags']), (1, 0, 'whatsapp-widget'))
            leads = rows(db, 'SELECT * FROM wa_widget_leads ORDER BY created_at,created_contact DESC')
            self.assertEqual(sorted(l['created_contact'] for l in leads), [0, 1])
            self.assertEqual({l['page_path'] for l in leads}, {'/p/shoes'})
        stats = self.client.get('/api/v2/wa-widgets/%s/stats' % listed['id']).json()
        self.assertEqual(stats['totals'], {'impression': 1, 'phone': 2, 'redirect': 2, 'contact': 1})
        self.assertEqual(self.public('POST', key, 'leads', json=lead | {'button': 'nope'}).status_code, 404)
        long_page = self.public('POST', key, 'leads', json=lead | {'page': SITE + '/p?x=' + 'a' * 5000})
        self.assertEqual(long_page.status_code, 201, long_page.text)        # a long URL is cut, never refused

    def test_page_link_is_same_site_and_stripped(self):
        self.assertEqual(wa_widget.safe_page('https://other.example/x?a=1', SITE), '')
        self.assertEqual(wa_widget.safe_page('javascript:alert(1)', SITE), '')
        self.assertEqual(wa_widget.safe_page(SITE + '/a?utm_source=x&auth=y&Email=z&q=ok#f', SITE), SITE + '/a?utm_source=x&q=ok')
        self.assertEqual((wa_widget._path(SITE + '/u/a@b.c'), wa_widget._path(SITE + '/r/' + 'a1' * 20), wa_widget._path(SITE + '/products/blue-running-shoes-for-women-size-40')), ('', '/r/…', '/products/blue-running-shoes-for-women-size-40'))
        self.assertEqual(wa_widget.safe_page('https://shop.example.com:abc/x', SITE), '')
        self.assertEqual(wa_widget.wa_link('+966500000001', 'Hi & bye {{page_link}}', SITE + '/'), 'https://wa.me/966500000001?text=Hi%20%26%20bye%20https%3A%2F%2Fshop.example.com%2F')

    def test_validation_limits_isolation_and_roles(self):
        self.login()
        bad = lambda **c: self.client.post('/api/v2/wa-widgets', json={'label': 'X', 'origins': [SITE], 'config': config(**c)}).status_code
        self.assertEqual(bad(buttons=[]), 422)
        self.assertEqual(bad(buttons=[{'id': 'a', 'number': '12'}]), 422)
        self.assertEqual(bad(buttons=[{'id': 'a', 'number': '+966500000001'}, {'id': 'a', 'number': '+966500000002'}]), 422)
        self.assertEqual(bad(buttons=[{'id': 'a', 'number': '+966500000001', 'account_id': 'other-tenant-account'}]), 422)
        self.assertEqual(bad(appearance={'color': 'red'}), 422)
        self.assertEqual(bad(extra_field=1), 422)
        self.assertEqual(self.client.post('/api/v2/wa-widgets', json={'label': 'X', 'origins': ['http://shop.example.com'], 'config': config()}).status_code, 422)
        w = self.widget()
        key = w['public_key']
        for _ in range(6):
            self.public('POST', key, 'leads', json={'button': 'sales', 'phone': '+966551234567', 'consent': True})
        self.assertEqual(self.public('POST', key, 'leads', json={'button': 'sales', 'phone': '+966551234567', 'consent': True}).status_code, 429)
        stale = self.client.put('/api/v2/wa-widgets/' + w['id'], json={'label': 'Shop', 'origins': [SITE], 'config': config(), 'revision': 0})
        self.assertEqual(stale.status_code, 409)
        paused = self.client.put('/api/v2/wa-widgets/' + w['id'], json={'label': 'Shop', 'origins': [SITE], 'config': config(), 'revision': 1, 'active': False})
        self.assertEqual(paused.json()['revision'], 2)
        self.assertEqual(self.public('GET', key, 'config').status_code, 404)              # paused widget is gone publicly
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/wa-widgets').json()['widgets'], [])
        self.assertEqual(self.client.get('/api/v2/wa-widgets/%s/stats' % w['id']).status_code, 404)
        self.assertEqual(self.client.request('DELETE', '/api/v2/wa-widgets/' + w['id'], json={}).status_code, 404)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/wa-widgets').status_code, 403)
        self.login()
        self.assertEqual(self.client.request('DELETE', '/api/v2/wa-widgets/' + w['id'], json={}).status_code, 200)
        with transaction() as db:
            self.assertIsNone(one(db, 'SELECT id FROM wa_widgets WHERE id=?', (w['id'],)))


if __name__ == '__main__':
    unittest.main()
