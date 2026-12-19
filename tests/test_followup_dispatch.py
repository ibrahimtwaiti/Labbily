import unittest
from unittest.mock import patch

import httpx

from test_followups import Fixture
from labbily import followup_dispatch as worker, service
from labbily.db import transaction,one


class Dispatch(Fixture,unittest.TestCase):
    def ready(self):
        self.ident=self.start()
        self.clock=self.run_info()['due_at']
        self.control=self.root+'/runs/'+self.ident+'/'
        self.assertFalse(worker.process_due(self.clock-1))
        self.assertTrue(worker.process_due(self.clock))
        self.assertFalse(worker.process_due(self.clock))
        self.assertEqual(self.occurrence()['state'],'queued')

    def occurrence(self):
        with transaction() as db:
            return one(db,'SELECT * FROM followup_occurrences WHERE run_id=?',(self.ident,))

    def action(self,name):
        return self.client.post(self.control+name,json=dict(revision=self.run_info()['fence']))

    def test_accept_receipt_order_no_feedback(self):
        self.ready()
        self.assertTrue(service.send_outbox(self.clock))
        self.assertFalse(service.send_outbox(self.clock))
        self.assertEqual(self.occurrence()['state'],'accepted')
        self.assertEqual(self.run_info()['state'],'completed')
        with transaction() as db:
            pid=one(db,"SELECT provider_id FROM service_messages WHERE direction='out'")['provider_id']
            for status in ('delivered','read','sent','failed','read'):
                service.apply_status(db,self.aid,pid,status,self.clock+1)
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM followup_runs')['n'],1)
            self.assertEqual(one(db,'SELECT origin FROM report_dispatch')['origin'],'followup')
        self.assertEqual(self.occurrence()['state'],'read')
        self.assertEqual(self.client.get(self.path).json()['followups'][0]['outcome'],'read')

    def test_reply_and_duplicate_claim_prevent_call(self):
        self.ready()
        self.receive()
        with patch('labbily.zernio_social.mock_api') as provider:
            service.send_outbox(self.clock)
            provider.assert_not_called()
        self.assertEqual(self.run_info()['reason'],'REPLIED')

    def test_inflight_stop_never_recalled(self):
        self.spec['steps'].append(dict(self.step,anchor='previous'))
        self.ready()
        def accepted(*args):
            self.assertEqual(self.occurrence()['state'],'dispatching')
            self.action('stop').raise_for_status()
            return httpx.Response(200,json=dict(success=True,data=dict(messageId='provider-id')))
        with patch('labbily.zernio_social.mock_api',side_effect=accepted):
            service.send_outbox(self.clock)
        self.assertEqual(self.run_info()['state'],'stopped')
        self.assertEqual(self.occurrence()['state'],'accepted')
        self.assertFalse(worker.process_due(self.clock+86400))

    def test_stop_while_queued(self):
        self.ready()
        self.action('stop').raise_for_status()
        self.assertEqual(self.action('resume').status_code,409)
        with patch('labbily.zernio_social.mock_api') as provider:
            service.send_outbox(self.clock)
            provider.assert_not_called()
        self.assertEqual(self.occurrence()['state'],'blocked')

    def test_pause_requires_fresh_policy(self):
        self.ident=self.start()
        self.control=self.root+'/runs/'+self.ident+'/'
        self.action('pause').raise_for_status()
        self.assertFalse(worker.process_due(self.run_info()['due_at']))
        self.enable(0)
        self.assertEqual(self.action('resume').status_code,409)
        self.enable()
        self.action('resume').raise_for_status()
        self.assertEqual(self.run_info()['fence'],3)
        self.assertTrue(worker.process_due(self.run_info()['expires_at']))
        self.assertEqual(self.run_info()['state'],'expired')

    def test_timeout_no_blind_retry(self):
        self.ready()
        with patch('labbily.zernio_social.mock_api',side_effect=httpx.ReadTimeout('lost response')) as provider:
            self.assertTrue(service.send_outbox(self.clock))
            self.assertFalse(service.send_outbox(self.clock+100))
            self.assertFalse(worker.process_due(self.clock+100))
            self.assertEqual(provider.call_count,1)
        self.assertEqual(self.occurrence()['state'],'unknown')
        self.assertEqual(self.action('resume').status_code,409)
        with transaction() as db:
            row=one(db,'SELECT id FROM service_outbox')
        self.client.post('/api/v2/outbox/'+row['id']+'/reconcile',json=dict(action='accepted',
            provider_id='confirmed',evidence='Fixture confirmation')).raise_for_status()
        self.assertEqual(self.occurrence()['state'],'accepted')
        self.assertEqual(self.run_info()['state'],'stopped')

    def test_wait_for_retry_after_then_recheck(self):
        self.ready()
        with patch('labbily.zernio_social.mock_api',return_value=httpx.Response(429,headers={'Retry-After':'80'})) as provider:
            self.assertTrue(service.send_outbox(self.clock))
            self.assertFalse(service.send_outbox(self.clock+79))
            self.grant(True)
            self.assertTrue(service.send_outbox(self.clock+88))
            self.assertEqual(provider.call_count,1)
        self.assertEqual(self.run_info()['reason'],'OPT_OUT')

    def test_restart_is_unknown_and_not_requeued(self):
        self.ready()
        with transaction() as db:
            db.execute("UPDATE service_outbox SET state='sending',claimed_at=?",(self.clock,))
            db.execute("UPDATE followup_occurrences SET state='dispatching'")
        self.assertFalse(service.send_outbox(self.clock+121))
        self.assertEqual(self.occurrence()['state'],'unknown')

    def test_direct_fixture_never_uses_provider(self):
        with transaction() as db:
            db.execute("UPDATE service_accounts SET provider_id='fixture',channel='whatsapp' WHERE id=?",(self.aid,))
            db.execute('DELETE FROM channel_bindings WHERE account_id=?',(self.aid,))
        with patch.object(service,'token',return_value='fixture'),patch.object(service,'provider_request') as external:
            self.ready()
            self.assertTrue(service.send_outbox(self.clock))
            external.assert_not_called()
        self.assertEqual(self.occurrence()['state'],'accepted')

    def test_kill_switch_and_revoked_feature(self):
        self.ready()
        self.client.put(self.root+'/settings',json=dict(enabled=False)).raise_for_status()
        with patch('labbily.zernio_social.mock_api') as provider:
            service.send_outbox(self.clock)
            provider.assert_not_called()
        self.assertEqual(self.run_info()['reason'],'DISABLED')

    def test_dead_letter_only_retries_a_known_safe_rejection_once(self):
        self.ready()
        with patch.object(service.send_circuit,'call',return_value=httpx.Response(429,headers={'Retry-After':'1'})):
            for i in range(5):
                self.assertTrue(service.send_outbox(self.clock+10*i))
        self.assertEqual(self.occurrence()['state'],'dead')
        with patch('labbily.followups.time') as local_clock:
            local_clock.time.return_value=self.clock+50
            self.action('recover').raise_for_status()
            self.assertEqual(self.action('recover').status_code,409)
        self.assertFalse(service.send_outbox(self.clock+51))
        self.assertTrue(service.send_outbox(self.run_info()['due_at']))
        self.assertEqual(self.occurrence()['state'],'accepted')
        with transaction() as db:
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM followup_occurrences')['n'],1)
            self.assertTrue(one(db,"SELECT 1 FROM audit WHERE detail='RECOVERY'"))

    def test_missing_id_and_stale_binding_never_fall_back(self):
        self.ready()
        with patch('labbily.zernio_social.mock_api',return_value=httpx.Response(200,json={'success':True})),patch.object(service,'provider_request') as other:
            self.assertTrue(service.send_outbox(self.clock))
            other.assert_not_called()
        self.assertEqual(self.occurrence()['state'],'unknown')
        self.assertEqual(self.action('recover').status_code,409)

    def test_stale_binding_fences_claim(self):
        self.ready()
        with transaction() as db:
            db.execute("UPDATE channel_bindings SET grant_version=grant_version+1")
        with patch('labbily.zernio_social.mock_api') as provider:
            service.send_outbox(self.clock)
            provider.assert_not_called()
        self.assertEqual(self.run_info()['reason'],'STALE_GRANT')
