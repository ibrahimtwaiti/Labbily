"""T24 campaigns: audience snapshot, eligibility recheck at send, schedule, dedup, sequence stop-on-reply,
cancel/retry and reporting derived from durable rows."""
import json
import os
import time
import unittest

import test_acceptance as base
from labbily import campaign_delivery as cd
from labbily import service
from labbily.db import now, one, rows, transaction, uid

BODY = [{'type': 'BODY', 'text': 'Hello {{1}}, our offer is ready.'}]


class CampaignDelivery(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def contact(self, name, consent=1, blocked=0, identity=True, template_consent=True, tenant='a', account='wa1'):
        cid = uid()
        with transaction() as db:
            db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,marketing_consent,consent_source,created_at) VALUES(?,?,?,?,?,?,?,?)',
                       (cid, tenant, name, '+9665' + str(time.time_ns())[-8:], '', consent, 'test', now()))
            db.execute("INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,'new','',1,?)", (cid, blocked))
            if identity:
                iid = uid()
                db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)',
                           (iid, tenant, account, uid(), name, cid, now()))
                if template_consent:
                    db.execute("INSERT INTO service_consents(id,tenant_id,identity_id,purpose,source,captured_at) VALUES(?,?,?,'template_messages','test',?)",
                               (uid(), tenant, iid, int(time.time())))
        return cid

    def prepare(self):
        os.environ['LABBILY_CHANNEL_WA1_TOKEN'] = 'synthetic-test-token'
        with transaction() as db:
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('wa1','a','whatsapp','555','WA','v26.0','verified',?)", (now(),))
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('wb1','b','whatsapp','556','WB','v26.0','verified',?)", (now(),))
            for name in ('offer', 'reminder'):
                db.execute("INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at) VALUES(?,'a','wa1',?,'en','APPROVED',?,?)",
                           (uid(), name, json.dumps(BODY), int(time.time())))
        self.ok = [self.contact('Amal'), self.contact('Badr')]
        self.contact('NoConsent', consent=0)
        self.contact('Blocked', blocked=1)
        self.contact('NoChannel', identity=False)
        self.contact('NoTemplateConsent', template_consent=False)
        self.contact('OtherTenant', tenant='b', account='wb1')
        self.login()
        seg = self.client.post('/api/v2/crm/segments', json={'name': 'All', 'filters': {}})
        self.assertEqual(seg.status_code, 201, seg.text)
        r = self.client.post('/api/v2/campaigns', json={'name': 'Spring', 'channel': 'whatsapp', 'segment_id': seg.json()['id'], 'body': 'Spring offer'})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()['id']

    def launch(self, ident, **extra):
        revision = one_campaign(ident)['revision']
        data = {'revision': revision, 'account_id': 'wa1', 'steps': [{'template': 'offer', 'language': 'en', 'parameters': ['{{contact.name}}']}], **extra}
        return self.client.post('/api/v2/campaigns/%s/launch' % ident, json=data)

    def report(self, ident):
        return self.client.get('/api/v2/campaigns/%s/report' % ident).json()

    def test_snapshot_recheck_dedup_and_report(self):
        ident = self.prepare()
        r = self.launch(ident)
        self.assertEqual(r.json(), {'eligible': 2, 'run_state': 'processing'})
        rep = self.report(ident)
        self.assertEqual(rep['total'], 6)                       # the other workspace's contact is never part of it
        self.assertEqual(rep['states'], {'pending': 2, 'skipped': 4})
        self.assertEqual(set(rep['reasons']), {'no_marketing_consent', 'contact_blocked', 'no_channel_identity', 'template_consent_required'})
        self.assertEqual(self.launch(ident).json()['detail'], 'campaign_already_launched')
        self.assertEqual(self.client.put('/api/v2/campaigns/' + ident, json={'name': 'Spring', 'channel': 'whatsapp', 'body': 'x', 'revision': one_campaign(ident)['revision']}).json()['detail'], 'campaign_already_launched')
        # Badr opts out after the snapshot: the send-time recheck skips him.
        with transaction() as db:
            db.execute('UPDATE contacts SET marketing_consent=0 WHERE id=?', (self.ok[1],))
        self.assertTrue(cd.process_campaigns())
        self.assertFalse(cd.process_campaigns())                # nothing is due twice
        with transaction() as db:
            out = rows(db, "SELECT m.body,o.request_key,o.payload FROM service_messages m JOIN service_outbox o ON o.message_id=m.id WHERE m.direction='out'")
        self.assertEqual([m['body'] for m in out], ['Hello Amal, our offer is ready.'])
        self.assertEqual(json.loads(out[0]['payload'])['parameters'], ['Amal'])
        rep = self.report(ident)
        self.assertEqual((rep['run_state'], rep['states'], rep['delivery']), ('completed', {'sent': 1, 'skipped': 5}, {'queued': 1}))
        # Another tenant cannot read or act on it.
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/campaigns/%s/report' % ident).status_code, 404)
        self.assertEqual(self.client.post('/api/v2/campaigns/%s/cancel' % ident, json={}).status_code, 404)

    def test_validation_schedule_and_empty_audience(self):
        ident = self.prepare()
        self.assertEqual(self.launch(ident, steps=[{'template': 'missing', 'language': 'en'}]).json()['detail'], 'approved_recent_template_required')
        self.assertEqual(self.launch(ident, steps=[{'template': 'offer', 'language': 'en'}, {'template': 'reminder', 'language': 'en', 'delay_seconds': 60}]).json()['detail'], 'sequence_gap_out_of_range')
        with transaction() as db:
            db.execute('UPDATE contacts SET marketing_consent=0')
        self.assertEqual(self.launch(ident).json()['detail'], 'empty_audience')
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM campaign_recipients').fetchone()[0], 0)   # the refused launch left nothing behind
            db.execute("UPDATE contacts SET marketing_consent=1 WHERE name IN ('Amal','Badr')")
        later = int(time.time()) + 7200
        self.assertEqual(self.launch(ident, launch_at=later).json()['run_state'], 'scheduled')
        self.assertFalse(cd.process_campaigns())
        self.assertTrue(cd.process_campaigns(later + 1))
        self.assertEqual(self.report(ident)['states'], {'sent': 2, 'skipped': 4})

    def test_sequence_stops_on_reply_cancel_and_retry(self):
        ident = self.prepare()
        steps = [{'template': 'offer', 'language': 'en', 'parameters': ['{{contact.name}}']},
                 {'template': 'reminder', 'language': 'en', 'parameters': ['again'], 'delay_seconds': 3600}]
        self.assertEqual(self.launch(ident, steps=steps).status_code, 200)
        self.assertTrue(cd.process_campaigns())
        rep = self.report(ident)
        self.assertEqual(rep['states'], {'pending': 2, 'skipped': 4})
        # Amal replies: her remaining step is cancelled in the same transaction as the inbound message.
        with transaction() as db:
            identity = one(db, 'SELECT provider_user_id FROM service_identities WHERE customer_id=?', (self.ok[0],))['provider_user_id']
        event = {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': {'metadata': {'phone_number_id': '555'},
                 'messages': [{'id': uid(), 'from': identity, 'timestamp': str(int(time.time())), 'type': 'text', 'text': {'body': 'Interested'}}]}}]}]}
        service.persist_events('whatsapp', event)
        self.assertTrue(service.process_event())
        self.assertEqual(self.report(ident)['states'], {'pending': 1, 'replied': 1, 'skipped': 4})
        # The workspace pauses sending; Badr's second step fails with a retryable reason.
        with transaction() as db:
            db.execute("INSERT INTO service_settings(tenant_id,settings,updated_at) VALUES('a','{\"sending_paused\": true}',1) ON CONFLICT(tenant_id) DO UPDATE SET settings=excluded.settings")
        self.assertTrue(cd.process_campaigns(int(time.time()) + 3601))
        rep = self.report(ident)
        self.assertEqual((rep['run_state'], rep['reasons'].get('sending_paused')), ('partial', 1))
        failed = next(r for r in rep['recipients'] if r['state'] == 'failed')
        skipped = next(r for r in rep['recipients'] if r['state'] == 'skipped')
        self.assertEqual(self.client.post('/api/v2/campaign-recipients/%s/retry' % skipped['id'], json={}).json()['detail'], 'recipient_not_retryable')
        with transaction() as db:
            db.execute("UPDATE service_settings SET settings='{}' WHERE tenant_id='a'")
        self.assertEqual(self.client.post('/api/v2/campaign-recipients/%s/retry' % failed['id'], json={}).status_code, 200)
        self.assertTrue(cd.process_campaigns())
        rep = self.report(ident)
        self.assertEqual((rep['run_state'], rep['states']), ('completed', {'replied': 1, 'sent': 1, 'skipped': 4}))
        with transaction() as db:
            keys = sorted(r['request_key'].split(':', 2)[2] for r in rows(db, "SELECT request_key FROM service_outbox WHERE request_key LIKE 'campaign:%'"))
        self.assertEqual(keys, ['0:0', '0:0', '1:1'])           # step:attempt; the retry used a new attempt key
        self.assertEqual(self.client.post('/api/v2/campaigns/%s/cancel' % ident, json={}).json()['detail'], 'campaign_not_running')

    def test_reports_count_cohort_volume_missed_and_admin_only_operations(self):
        """RP-01/RP-04: volumes come from stored messages; workspace-wide automation figures are for admins only."""
        ident = self.prepare()
        self.launch(ident)
        cd.process_campaigns()
        report = self.client.get('/api/v2/reports').json()
        self.assertEqual(report['messages']['outbound'], 2)
        self.assertEqual(report['campaign_recipients'], {'sent': 2, 'skipped': 4})
        self.assertEqual(report['automation_runs'], {})
        late = self.client.get('/api/v2/reports?end=%d' % (int(time.time()) + 30 * 86400)).json()
        self.assertEqual((late['missed'], late['sla_eligible']), (0, 0))   # campaign conversations have no customer message to answer yet
        self.assertIn('missed', report['definitions'])
        self.login('reader-a')
        reader = self.client.get('/api/v2/reports').json()
        self.assertIsNone(reader['automation_runs'])
        self.assertIsNone(reader['campaign_recipients'])
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/reports').json()['messages'], {'inbound': 0, 'outbound': 0, 'notes': 0})

    def test_cancel_stops_unsent_only(self):
        ident = self.prepare()
        self.assertEqual(self.launch(ident, launch_at=int(time.time()) + 3600).status_code, 200)
        self.assertEqual(self.client.post('/api/v2/campaigns/%s/cancel' % ident, json={}).json(), {'cancelled': 2})
        self.assertFalse(cd.process_campaigns(int(time.time()) + 7200))
        rep = self.report(ident)
        self.assertEqual((rep['run_state'], rep['states'], rep['delivery']), ('cancelled', {'cancelled': 2, 'skipped': 4}, {}))


    def test_launch_refuses_values_the_template_would_refuse_and_sends_named_values(self):
        # P10.8: every recipient's send would fail, so the launch fails instead (nothing is snapshotted).
        ident = self.prepare()
        self.assertEqual(self.launch(ident, steps=[{'template': 'offer', 'language': 'en', 'parameters': []}]).json()['detail'], 'template_parameters_mismatch')
        self.assertEqual(self.launch(ident, steps=[{'template': 'offer', 'language': 'en', 'parameters': {'name': '{{contact.name}}'}}]).json()['detail'], 'invalid_template_parameters')
        self.assertEqual(one_campaign(ident)['run_state'], 'draft')
        with transaction() as db:
            db.execute("UPDATE service_templates SET components=? WHERE name='offer'",
                       (json.dumps([{'type': 'BODY', 'text': 'Hello {{first_name}}, code {{code}}.'}]),))
        self.assertEqual(self.launch(ident, steps=[{'template': 'offer', 'language': 'en', 'parameters': {'code': 'SPRING', 'first_name': '{{contact.name}}'}}]).status_code, 200)
        self.assertTrue(cd.process_campaigns())
        with transaction() as db:
            out = rows(db, "SELECT m.body,o.payload FROM service_messages m JOIN service_outbox o ON o.message_id=m.id WHERE m.direction='out'")
        sent = {m['body']: json.loads(m['payload'])['parameters'] for m in out}   # one send per recipient, in no particular order
        self.assertEqual(sent['Hello Amal, code SPRING.'], {'code': 'SPRING', 'first_name': 'Amal'})
        self.assertTrue(all(p['code'] == 'SPRING' and b == 'Hello %s, code SPRING.' % p['first_name'] for b, p in sent.items()))

def one_campaign(ident):
    with transaction() as db:
        return one(db, 'SELECT * FROM workspace_campaigns WHERE id=?', (ident,))


if __name__ == '__main__':
    unittest.main()
