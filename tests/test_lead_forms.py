"""P10-R R4 Lead Forms: wizard persistence, sample capture, activation, hardened public ingestion, CRM and workflow."""
import hashlib
import hmac
import json
import os
import time
import unittest

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

import test_acceptance as base
from labbily.db import one, rows, transaction
from labbily.main import app

SITE = 'https://shop.example.test'
BASE = '/api/v2/lead-forms'


class LeadForms(unittest.TestCase):
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_TOKEN_ENCRYPTION_KEY'] = Fernet.generate_key().decode()
        self.visitor = TestClient(app)

    def make(self, name='Website enquiry'):
        r = self.client.post(BASE, json={'name': name})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()['id']

    def detail(self, ident):
        r = self.client.get(f'{BASE}/{ident}')
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def save(self, ident, config, step=3, name='Website enquiry'):
        r = self.client.put(f'{BASE}/{ident}', json={'name': name, 'step': step, 'config': config, 'revision': self.detail(ident)['revision']})
        self.assertEqual(r.status_code, 200, r.text)

    def key(self, ident):
        return self.detail(ident)['url'].rsplit('/', 1)[1]

    def send(self, key, data, origin=SITE, form=False, headers=None, raw=None):
        h = {'Origin': origin} if origin else {}
        h.update(headers or {})
        url = '/api/public/lead-forms/' + key
        if raw is not None:
            return self.visitor.post(url, content=raw, headers=h | {'Content-Type': 'application/json'})
        if form:
            return self.visitor.post(url, data=data, headers=h | {'Accept': 'text/html'})
        return self.visitor.post(url, json=data, headers=h)

    def config(self, **settings):
        return {'settings': {'origins': [SITE], 'tags': 'website', 'source': 'Landing page'} | settings,
                'fields': [{'key': 'full_name', 'target': 'name'}, {'key': 'mobile', 'target': 'phone', 'required': True},
                           {'key': 'mail', 'target': 'email'}, {'key': 'interest', 'target': 'stage'},
                           {'key': 'budget', 'target': 'field:' + self.budget}],
                'answers': [{'key': 'interest', 'values': {'Ready to buy': 'customer', 'Just looking': 'interested'}, 'unknown': 'default', 'default': 'new'}]}

    def active(self, **settings):
        self.login()
        self.budget = self.client.post('/api/v2/workspace/fields', json={'name': 'Budget', 'kind': 'number'}).json()['id']
        ident = self.make()
        self.save(ident, self.config(**settings))
        key = self.key(ident)
        sample = {'full_name': 'Sample', 'mobile': '+966500000900', 'mail': 's@example.test', 'interest': 'Just looking', 'budget': '10'}
        if settings.get('signed_only'):
            secret = self.client.post(f'{BASE}/{ident}/secret', json={}).json()['secret']
            self.assertEqual(self.send(key, sample, origin='', headers={'Authorization': 'Bearer ' + secret}).status_code, 202)
        else:
            self.assertEqual(self.send(key, sample).status_code, 202)
        r = self.client.post(f'{BASE}/{ident}/activate', json={'revision': self.detail(ident)['revision']})
        self.assertEqual(r.status_code, 200, r.text)
        return ident, key

    def events(self):
        with transaction() as db:
            return rows(db, "SELECT tenant_id,resource_id,payload FROM outbox_events WHERE event_type='contact.created'")

    def test_wizard_saves_each_step_and_resumes_and_roles_and_tenants_are_enforced(self):
        self.login('sales-a')
        self.assertEqual(self.client.post(BASE, json={'name': 'X'}).status_code, 403)
        self.login('reader-a')
        self.assertEqual(self.client.get(BASE).status_code, 403)
        self.login()
        ident = self.make()
        self.assertEqual(self.client.post(BASE, json={'name': 'Website enquiry'}).status_code, 409)
        self.save(ident, {'settings': {'origins': [SITE + '/']}}, step=2)
        got = self.detail(ident)
        self.assertEqual((got['step'], got['status'], got['config']['settings']['origins']), (2, 'draft', [SITE]))
        self.assertTrue(got['url'].startswith('http') and '/api/public/lead-forms/lbf_' in got['url'])
        stale = self.client.put(f'{BASE}/{ident}', json={'name': 'n', 'step': 3, 'config': {}, 'revision': 1})
        self.assertEqual(stale.status_code, 409)
        bad = self.client.put(f'{BASE}/{ident}', json={'name': 'n', 'step': 3, 'config': {'settings': {'origins': ['http://insecure.test']}}, 'revision': got['revision']})
        self.assertEqual(bad.status_code, 422)
        self.assertEqual(self.client.put(f'{BASE}/{ident}', json={'name': 'n', 'step': 9, 'config': {}, 'revision': got['revision']}).status_code, 422)
        self.login('admin-b')
        self.assertEqual(self.client.get(BASE).json()['forms'], [])
        for call in (self.client.get(f'{BASE}/{ident}'), self.client.post(f'{BASE}/{ident}/rotate', json={}), self.client.post(f'{BASE}/{ident}/secret', json={}),
                     self.client.post(f'{BASE}/{ident}/activate', json={'revision': 1}), self.client.request('DELETE', f'{BASE}/{ident}', json={})):
            self.assertEqual(call.status_code, 404)
        self.login('sales-a')
        self.assertEqual(self.client.get(f'{BASE}/{ident}').status_code, 403)

    def test_sample_capture_creates_no_contact_and_activation_rejects_malformed_mappings(self):
        self.login()
        ident = self.make()
        self.save(ident, {'settings': {'origins': [SITE]}}, step=2)
        key = self.key(ident)
        self.assertEqual(self.send(key, {'mobile': '+966500000901'}, origin='https://evil.example.test').status_code, 403)
        self.assertEqual(self.send(key, {'mobile': '+966500000901'}, origin='').status_code, 401)
        r = self.send(key, {'full_name': 'Sara', 'mobile': '+966500000901', 'choice': ['a', 'b']})
        self.assertEqual((r.status_code, r.json()), (202, {'status': 'sample_received'}))
        self.assertEqual(r.headers['access-control-allow-origin'], SITE)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT COUNT(*) n FROM contacts')['n'], 0)
            self.assertEqual(one(db, 'SELECT COUNT(*) n FROM lead_form_submissions')['n'], 0)
        self.assertEqual(self.events(), [])
        got = self.detail(ident)
        self.assertEqual(got['sample'], {'full_name': 'Sara', 'mobile': '+966500000901', 'choice': ['a', 'b']})
        codes = lambda: {p['code'] for p in self.detail(ident)['problems']}
        self.assertIn('phone_mapping_required', codes())
        activate = lambda: self.client.post(f'{BASE}/{ident}/activate', json={'revision': self.detail(ident)['revision']})
        self.assertEqual(activate().status_code, 422)
        self.save(ident, {'settings': {'origins': [SITE]}, 'fields': [{'key': 'mobile', 'target': 'phone'}, {'key': 'full_name', 'target': 'phone'},
                                                                      {'key': 'choice', 'target': 'field:missing'}]})
        self.assertTrue({'phone_must_be_required', 'target_mapped_twice', 'unknown_target'} <= codes())
        self.save(ident, {'settings': {'origins': [SITE]}, 'fields': [{'key': 'mobile', 'target': 'phone', 'required': True}, {'key': 'choice', 'target': 'stage'}],
                          'answers': [{'key': 'choice', 'values': {'a': 'not-a-stage'}, 'unknown': 'default'}], 'unmapped': 'reject'})
        self.assertTrue({'unknown_stage', 'default_required', 'sample_has_unmapped'} <= codes())
        self.assertEqual(activate().status_code, 422)
        self.assertEqual(self.detail(ident)['status'], 'draft')
        self.assertEqual(self.client.request('DELETE', f'{BASE}/{ident}/sample', json={}).status_code, 200)
        self.assertEqual(self.detail(ident)['sample'], {})

    def test_html_and_json_deliveries_create_one_contact_with_mapped_values_and_one_workflow_start(self):
        ident, key = self.active()
        page = self.send(key, {'full_name': 'Huda', 'mobile': '0096650 000 0902', 'mail': 'H@Example.test', 'interest': 'Ready to buy', 'budget': '2500', '_gotcha': ''}, form=True)
        self.assertEqual(page.status_code, 201, page.text)
        self.assertIn('text/html', page.headers['content-type'])
        self.assertNotIn('unsafe-inline', page.headers['content-security-policy'])
        with transaction() as db:
            contact = one(db, "SELECT c.id,c.tenant_id,c.name,c.tags,c.marketing_consent,p.stage,p.email FROM contacts c JOIN contact_profiles p ON p.contact_id=c.id WHERE c.phone='+966500000902'")
            self.assertEqual(one(db, 'SELECT value FROM contact_field_values WHERE contact_id=?', (contact['id'],))['value'], '2500')
        self.assertEqual((contact['tenant_id'], contact['name'], contact['stage'], contact['email'], contact['marketing_consent']), ('a', 'Huda', 'customer', 'h@example.test', 0))
        self.assertEqual(contact['tags'], 'website')
        events = self.events()
        self.assertEqual([(e['tenant_id'], e['resource_id'], json.loads(e['payload'])['source']) for e in events], [('a', contact['id'], 'lead_form')])
        # The same delivery again (retry or double submit) is one submission; a new answer for the same phone updates, never duplicates.
        again = self.send(key, {'full_name': 'Huda', 'mobile': '0096650 000 0902', 'mail': 'H@Example.test', 'interest': 'Ready to buy', 'budget': '2500', '_gotcha': ''}, form=True)
        self.assertEqual(again.status_code, 200)
        json_post = self.send(key, {'full_name': 'Someone else', 'mobile': '+966500000902', 'interest': 'Unheard of'})
        self.assertEqual((json_post.status_code, json_post.json()), (201, {'status': 'accepted'}))
        with transaction() as db:
            self.assertEqual(one(db, "SELECT COUNT(*) n FROM contacts WHERE phone='+966500000902'")['n'], 1)
            self.assertEqual(one(db, "SELECT name FROM contacts WHERE phone='+966500000902'")['name'], 'Huda')   # fill_empty keeps the name
            outcomes = [r['outcome'] for r in rows(db, 'SELECT outcome FROM lead_form_submissions ORDER BY created_at,outcome')]
        self.assertEqual(sorted(outcomes), ['created', 'unchanged'])
        self.assertEqual(len(self.events()), 1)
        listed = self.client.get(BASE).json()['forms'][0]
        self.assertEqual((listed['status'], listed['submissions'], listed['version']), ('active', 2, 1))
        self.assertTrue(listed['last_received_at'])
        # The honeypot is accepted silently and stores nothing.
        self.assertEqual(self.send(key, {'mobile': '+966500000903', '_gotcha': 'spam'}).status_code, 202)
        with transaction() as db:
            self.assertIsNone(one(db, "SELECT id FROM contacts WHERE phone='+966500000903'"))

    def test_explicit_idempotency_key_wins_over_a_changed_payload(self):
        ident, key = self.active()
        first = self.send(key, {'mobile': '+966500000904'}, headers={'Idempotency-Key': 'zap-delivery-0001'})
        second = self.send(key, {'mobile': '+966500000905'}, headers={'Idempotency-Key': 'zap-delivery-0001'})
        self.assertEqual((first.status_code, second.status_code), (201, 200))
        with transaction() as db:
            self.assertIsNone(one(db, "SELECT id FROM contacts WHERE phone='+966500000905'"))
        self.assertEqual(self.send(key, {'mobile': '+966500000906'}, headers={'Idempotency-Key': 'bad key!'}).status_code, 422)

    def test_rejections_are_safe_recorded_and_bounded(self):
        ident, key = self.active()
        unknown = self.config()
        unknown['answers'][0]['unknown'] = 'reject'
        self.save(ident, unknown, step=4)
        self.assertEqual(self.client.post(f'{BASE}/{ident}/activate', json={'revision': self.detail(ident)['revision']}).status_code, 200)
        r = self.send(key, {'mobile': '+966500000907', 'interest': 'Maybe'})
        self.assertEqual((r.status_code, r.json()), (422, {'error': 'unknown_answer'}))
        self.assertEqual(self.send(key, {'mobile': 'not a phone'}).json(), {'error': 'invalid_phone'})
        self.assertEqual(self.send(key, {'full_name': 'No phone'}).json(), {'error': 'missing_phone'})
        self.assertEqual(self.send(key, {'mobile': '+966500000908', 'budget': 'lots'}).json(), {'error': 'invalid_number'})
        self.assertEqual(self.detail(ident)['last_error'], 'invalid_number')
        self.assertEqual(self.send(key, None, raw=b'{"mobile": ').status_code, 400)
        self.assertEqual(self.send(key, None, raw=b'["list"]').status_code, 400)
        self.assertEqual(self.send(key, {'mobile': {'nested': 1}}).status_code, 422)
        self.assertEqual(self.send(key, {'bad<key>': '1'}).status_code, 422)
        self.assertEqual(self.send(key, {'mobile': 'x' * 20000}).status_code, 413)
        self.assertEqual(self.send(key, {f'k{i}': '1' for i in range(60)}).status_code, 422)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT COUNT(*) n FROM contacts')['n'], 0)
            self.assertEqual({r['outcome'] for r in rows(db, 'SELECT outcome FROM lead_form_submissions')}, {'rejected'})
        statuses = [self.send(key, {'mobile': '+9665000010%02d' % i}).status_code for i in range(40)]
        self.assertIn(429, statuses)

    def test_rotation_pause_and_server_credentials(self):
        ident, key = self.active(signed_only=True)
        self.assertEqual(self.send(key, {'mobile': '+966500000910'}).status_code, 401)        # an allowed origin is not a credential
        self.assertEqual(self.send(key, {'mobile': '+966500000910'}, origin='', headers={'Authorization': 'Bearer lfsec_guess'}).status_code, 401)
        secret = self.client.post(f'{BASE}/{ident}/secret', json={}).json()['secret']
        self.assertNotIn(secret, self.client.get(f'{BASE}/{ident}').text)
        with transaction() as db:
            self.assertNotIn(secret, one(db, 'SELECT secret_ciphertext FROM lead_forms')['secret_ciphertext'])
        bearer = self.send(key, {'mobile': '+966500000910'}, origin='', headers={'Authorization': 'Bearer ' + secret})
        self.assertEqual(bearer.status_code, 201, bearer.text)
        body = json.dumps({'mobile': '+966500000911'}).encode()
        stamp = str(int(time.time()))
        sign = lambda s, t, b: 'v1=' + hmac.new(s.encode(), t.encode() + b'.' + b, hashlib.sha256).hexdigest()
        signed = self.send(key, None, origin='', raw=body, headers={'X-Labbily-Timestamp': stamp, 'X-Labbily-Signature': sign(secret, stamp, body)})
        self.assertEqual(signed.status_code, 201, signed.text)
        old = str(int(time.time()) - 900)
        self.assertEqual(self.send(key, None, origin='', raw=body, headers={'X-Labbily-Timestamp': old, 'X-Labbily-Signature': sign(secret, old, body)}).status_code, 401)
        self.assertEqual(self.send(key, None, origin='', raw=body + b' ', headers={'X-Labbily-Timestamp': stamp, 'X-Labbily-Signature': sign(secret, stamp, body)}).status_code, 401)
        with transaction() as db:
            self.assertEqual({r['via'] for r in rows(db, "SELECT via FROM lead_form_submissions WHERE outcome='created'")}, {'server'})
        self.client.post(f'{BASE}/{ident}/secret', json={}).raise_for_status()
        self.assertEqual(self.send(key, {'mobile': '+966500000912'}, origin='', headers={'Authorization': 'Bearer ' + secret}).status_code, 401)
        self.client.post(f'{BASE}/{ident}/rotate', json={}).raise_for_status()
        self.assertEqual(self.send(key, {'mobile': '+966500000912'}, origin='').status_code, 404)
        new_key = self.key(ident)
        self.assertNotEqual(new_key, key)
        self.assertEqual(self.client.post(f'{BASE}/{ident}/pause', json={'revision': self.detail(ident)['revision']}).status_code, 200)
        self.assertEqual(self.send(new_key, {'mobile': '+966500000912'}).status_code, 404)
        self.assertEqual(self.visitor.options('/api/public/lead-forms/' + new_key, headers={'Origin': SITE}).status_code, 404)
        with transaction() as db:
            actions = {r['action'] for r in rows(db, "SELECT action FROM audit WHERE action LIKE 'lead_form.%'")}
        self.assertTrue({'lead_form.created', 'lead_form.activated', 'lead_form.secret_issued', 'lead_form.url_rotated', 'lead_form.paused'} <= actions)

    def test_preflight_and_suspended_tenants(self):
        ident, key = self.active()
        ok = self.visitor.options('/api/public/lead-forms/' + key, headers={'Origin': SITE})
        self.assertEqual((ok.status_code, ok.headers['access-control-allow-origin']), (204, SITE))
        self.assertEqual(self.visitor.options('/api/public/lead-forms/' + key, headers={'Origin': 'https://other.test'}).status_code, 404)
        with transaction() as db:
            db.execute("UPDATE tenants SET status='suspended' WHERE id='a'")
        self.assertEqual(self.send(key, {'mobile': '+966500000913'}).status_code, 404)

    def test_contact_created_workflow_runs_once_for_a_lead(self):
        ident, key = self.active()
        path = '/api/v2/workflows'
        flow = self.client.post(path, json={'name': 'Leads', 'trigger': 'contact_created', 'steps': [
            {'action': 'condition', 'field': 'source', 'value': 'lead_form', 'otherwise': 3}, {'action': 'tag', 'value': 'from-form'}]})
        flow.raise_for_status()
        base_path = path + '/' + flow.json()['id']
        self.client.post(base_path + '/simulate', json={'revision': 1}).raise_for_status()
        self.client.post(base_path + '/publish', json={'revision': 1}).raise_for_status()
        for _ in range(2):
            self.send(key, {'mobile': '+966500000914', 'full_name': 'Lina'})
        self.send(key, {'mobile': '+966500000914', 'full_name': 'Lina', 'mail': 'l@example.test'})
        with transaction() as db:
            self.assertIn('from-form', one(db, "SELECT tags FROM contacts WHERE phone='+966500000914'")['tags'])
        runs = self.client.get(base_path).json()['runs']
        self.assertEqual(len(runs), 1)


if __name__ == '__main__':
    unittest.main()
