import os
import unittest
from unittest.mock import patch

import httpx
from fastapi import HTTPException
import test_service_v2 as baseline
from labbily import service
from labbily.db import one, transaction


class ProviderFailures(unittest.TestCase):
    setUp = baseline.ServiceV2.setUp
    tearDown = baseline.ServiceV2.tearDown
    login = baseline.ServiceV2.login
    account = baseline.ServiceV2.account
    incoming = baseline.ServiceV2.incoming
    enqueue = baseline.ServiceV2.enqueue

    def test_temporary_account_check_does_not_revoke_credentials(self):
        aid = self.account()
        for status in [429, 502, 503]:
            with patch.object(service, 'provider_request', return_value=httpx.Response(status, json={'error':'private'})):
                r = self.client.post('/api/v2/accounts/' + aid + '/check', json={})
            self.assertEqual(r.status_code, 502)
            self.assertNotIn('private', r.text)
            with transaction() as db:
                self.assertEqual(one(db, 'SELECT state FROM service_accounts')['state'], 'verified')

    def test_partial_acceptance_never_automatically_replayed(self):
        _, ticket, *_ = self.incoming()
        self.enqueue(ticket).raise_for_status()
        with patch.object(service, 'provider_request', return_value=httpx.Response(200, json={'messages':[None]})) as call:
            self.assertTrue(service.send_outbox())
            self.assertFalse(service.send_outbox())
            call.assert_called_once()
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT state FROM service_outbox')['state'], 'unknown')

    def test_local_only_rejects_provider_before_transport_and_quota(self):
        aid = self.account()
        with transaction() as db:
            account = one(db, 'SELECT * FROM service_accounts WHERE id=?', (aid,))
        with patch.dict(os.environ, LABBILY_LOCAL_ONLY='1'), patch('httpx.request') as call, \
                patch('labbily.entitlements.consume_api') as quota, self.assertRaises(HTTPException):
            service.provider_request(account, 'POST', '/messages', {})
        call.assert_not_called()
        quota.assert_not_called()

    def test_open_circuit_defers_without_dispatch_or_attempt_charge(self):
        from labbily.provider_resilience import ProviderCircuit
        aid, ticket, *_ = self.incoming()
        self.enqueue(ticket).raise_for_status()
        circuit = ProviderCircuit(clock=lambda: 10)
        with transaction() as db:
            account = one(db, 'SELECT * FROM service_accounts WHERE id=?', (aid,))
        for _ in range(3):
            circuit.call(account, lambda: httpx.Response(503))
        with patch.object(service, 'send_circuit', circuit), patch.object(service, 'provider_request') as request:
            self.assertTrue(service.send_outbox())
            request.assert_not_called()
        with transaction() as db:
            row = one(db, 'SELECT * FROM service_outbox')
            self.assertEqual((row['state'], row['attempts']), ('retry', 0))
            self.assertGreaterEqual(row['next_attempt'] - row['claimed_at'], 30)

    def test_outcomes_are_sanitized_and_ambiguous_results_stay_unknown(self):
        _, ticket, *_ = self.incoming()
        for outcome, expected in [
            (httpx.Response(500, text='private'), 'unknown'),
            (httpx.Response(400, json={'error': {'message':'private'}}), 'failed'),
            (HTTPException(429, 'plan_limit_api_requests'), 'blocked'),
            (httpx.ConnectError('private'), 'retry'),
            (httpx.ReadTimeout('private'), 'unknown'),
        ]:
            with transaction() as db:
                ticket = one(db, 'SELECT * FROM service_tickets')
            mid = self.enqueue(ticket).json()['id']
            with patch.object(service, 'provider_request', side_effect=[outcome]) as request:
                service.send_outbox()
                self.assertFalse(service.send_outbox())
                request.assert_called_once()
            with transaction() as db:
                row = one(db, 'SELECT state,error FROM service_outbox WHERE message_id=?', (mid,))
                self.assertEqual(row['state'], expected)
                self.assertNotIn('private', row['error'])


class CircuitTests(unittest.TestCase):
    def test_one_probe_and_recovery_per_tenant_account_and_channel(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Event
        from labbily.provider_resilience import Deferred, ProviderCircuit
        now = 0
        circuit = ProviderCircuit(clock=lambda: now)
        account = dict(id='1', tenant_id='a', channel='whatsapp')
        ok = lambda: httpx.Response(200)
        for _ in range(3):
            circuit.call(account, lambda: httpx.Response(429, headers={'Retry-After':'90'}))
        for other in [dict(id='2'), dict(tenant_id='b'), dict(channel='messenger')]:
            self.assertEqual(circuit.call({**account, **other}, ok).status_code, 200)
        now = 89
        with self.assertRaises(Deferred):
            circuit.call(account, ok)
        now = 90
        started, finish = Event(), Event()
        def probe():
            started.set()
            self.assertTrue(finish.wait(5))
            return ok()
        with ThreadPoolExecutor(1) as pool:
            future = pool.submit(circuit.call, account, probe)
            try:
                self.assertTrue(started.wait(5))
                with self.assertRaises(Deferred):
                    circuit.call(account, ok)
            finally:
                finish.set()
            future.result()
        self.assertEqual(circuit.call(account, ok).status_code, 200)

    def test_failed_probe_reopens_and_permanent_rejection_does_not_trip(self):
        from labbily.provider_resilience import Deferred, ProviderCircuit
        now = 0
        circuit = ProviderCircuit(clock=lambda: now)
        account = dict(id='1', tenant_id='a', channel='whatsapp')
        for _ in range(4):
            circuit.call(account, lambda: httpx.Response(400))
        def timeout():
            raise httpx.ReadTimeout('timeout')
        for tick in (0, 1, 2, 32):
            now = tick
            with self.assertRaises(httpx.ReadTimeout):
                circuit.call(account, timeout)
        with self.assertRaises(Deferred):
            circuit.call(account, timeout)

    def test_retry_after_date_and_bounds(self):
        from labbily.provider_resilience import retry_after
        with patch('labbily.provider_resilience.time.time', return_value=0):
            self.assertEqual(retry_after('Thu, 01 Jan 1970 00:02:00 GMT'), 120)
        for value, expected in [('0',1), ('500000',86400), ('invalid',60), (None,60)]:
            self.assertEqual(retry_after(value), expected)
