"""Local channel evidence for reports. No live provider traffic."""
import hashlib
import hmac
import json
import os
import time
import unittest
from unittest.mock import patch

import httpx
from fastapi import HTTPException

import test_service_v2 as v2
import test_webchat as chat
import test_workspace_foundation as foundation
from labbily import service
from labbily.db import one, transaction, uid


class ReportAccess(unittest.TestCase):
    setUp = foundation.WorkspaceFoundation.setUp
    tearDown = foundation.WorkspaceFoundation.tearDown
    login = foundation.WorkspaceFoundation.login
    ticket = foundation.WorkspaceFoundation.ticket
    team = foundation.WorkspaceFoundation.team

    def outgoing(self, account, team, status):
        ticket = self.ticket(account, team=team)
        clock = int(time.time())
        with transaction() as db:
            db.execute("""INSERT INTO service_messages
                          (id,tenant_id,ticket_id,account_id,provider_id,direction,body,status,occurred_at,created_at)
                          VALUES(?,'a',?,?,?,'out','reply',?,?,?)""",
                       (uid(), ticket, account, uid(), status, clock, clock))

    def metrics(self):
        response = self.client.get('/api/v2/meta/messenger/metrics')
        response.raise_for_status()
        return {item['id']: item for item in response.json()['accounts']}

    def test_channel_revocation_also_hides_account_label_and_receipts(self):
        self.outgoing('acc-1', 'support', 'read')
        self.login()
        path = '/api/v2/workspace/channel-grants/acc-1'
        self.login('reader-a')
        self.assertEqual(self.metrics()['acc-1']['read'], 1)
        self.login()
        self.client.put(path, json={'users': ['sales-a']}).raise_for_status()
        self.assertEqual(self.metrics()['acc-1']['read'], 1)
        self.login('reader-a')
        visible = self.metrics()
        self.assertEqual(set(visible), {'acc-2'})
        self.assertEqual(visible['acc-2']['outbound'], 0)
        self.assertIsNone(visible['acc-2']['observed_read_rate'])
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/meta/messenger/metrics').status_code, 403)
        self.login('admin-b')
        self.assertEqual(set(self.metrics()), {'acc-b'})

    def test_manager_receipts_include_only_visible_conversations(self):
        self.login()
        self.team('North', ['sales-a', 'sup-a'], manager='sup-a')
        self.outgoing('acc-1', 'North', 'delivered')
        self.outgoing('acc-1', 'South', 'read')
        self.assertEqual(self.metrics()['acc-1']['observed_read_rate'], .5)
        self.login('sup-a')
        report = self.client.get('/api/v2/reports?channel=messenger').json()
        self.assertEqual(report['messages']['outbound'], 1)
        account = self.metrics()['acc-1']
        self.assertEqual([account[k] for k in ('outbound', 'accepted', 'delivered', 'read')], [1, 1, 1, 0])
        self.assertEqual(account['observed_read_rate'], 0)

    def test_definitions_identify_the_actual_clock_and_delivery_channel(self):
        self.login()
        self.client.put('/api/v2/workspace/organization',
                        json={'name': 'Company a', 'timezone': 'America/New_York'}).raise_for_status()
        report = self.client.get('/api/v2/reports').json()
        self.assertIn('America/New_York', report['definitions']['sla'])
        self.assertIn('WhatsApp', report['definitions']['delivery'])


class ReportEvents(unittest.TestCase):
    setUp = v2.ServiceV2.setUp
    tearDown = v2.ServiceV2.tearDown
    login = v2.ServiceV2.login
    account = v2.ServiceV2.account
    incoming = v2.ServiceV2.incoming
    enqueue = v2.ServiceV2.enqueue
    widget = chat.WebChat.widget
    public = chat.WebChat.public

    def report(self, **filters):
        response = self.client.get('/api/v2/reports', params=filters)
        response.raise_for_status()
        return response.json()

    def test_signed_events_retries_and_website_sessions_reconcile_by_channel(self):
        self.incoming()
        os.environ['INSTAGRAM_APP_SECRET'] = 'synthetic-instagram'
        for channel, asset, obj, secret in (
            ('instagram', '901', 'instagram', 'INSTAGRAM_APP_SECRET'),
            ('messenger', '902', 'page', 'META_APP_SECRET'),
        ):
            self.account(channel, asset)
            event = {'sender': {'id': '800'}, 'recipient': {'id': asset},
                     'timestamp': int(time.time() * 1000), 'message': {'mid': 'same-id', 'text': 'hello'}}
            raw = json.dumps({'object': obj, 'entry': [{'id': asset, 'messaging': [event]}]}).encode()
            signature = hmac.new(os.environ[secret].encode(), raw, hashlib.sha256).hexdigest()
            for _ in range(2):
                self.client.post('/api/webhooks/v2/' + channel, content=raw,
                                 headers={'X-Hub-Signature-256': 'sha256=' + signature}).raise_for_status()
            self.assertTrue(service.process_event())
            self.assertFalse(service.process_event())
        key = self.widget()['public_key']
        token = self.public('POST', key, 'sessions').json()['token']
        self.public('POST', key, 'messages', token=token, json={'text': 'hello'}).raise_for_status()
        self.assertTrue(service.process_event())
        report = self.report()
        self.assertEqual((report['tickets'], report['messages']['inbound']), (4, 4))
        for channel in ('whatsapp', 'instagram', 'messenger', 'webchat'):
            filtered = self.report(channel=channel)
            self.assertEqual(filtered['channels'], {channel: {'tickets': 1, 'backlog': 1}})
            self.assertEqual(filtered['messages']['inbound'], 1)
            analytics = self.client.post('/api/v2/analytics/messages/summary',json={'channel_type':channel})
            analytics.raise_for_status()
            self.assertEqual(analytics.json()['groups']['inbound'],{channel:1})
            self.assertEqual(analytics.json()['options']['types'][channel]['delivery_events'],
                             channel in ('whatsapp','messenger'))
        ticket = next(t for t in self.client.get('/api/v2/tickets').json() if t['channel'] == 'instagram')
        self.enqueue(ticket).raise_for_status()
        with patch.object(service, 'provider_request', return_value=httpx.Response(200, json={'message_id': 'sent'})) as send:
            self.assertTrue(service.send_outbox())
            send.assert_called_once()
            self.assertEqual(send.call_args.args[3]['recipient']['id'], '800')
        ig = self.report(channel='instagram')
        self.assertEqual(ig['messages']['outbound'], 1)
        self.assertIsNotNone(ig['first_human_median_seconds'])
        self.assertIsNone(ig['delivery_percent'])
        measured = self.client.post('/api/v2/analytics/messages/summary',json={'channel_type':'instagram'}).json()
        self.assertEqual(measured['metrics']['sent']['value'],1)
        self.assertIsNone(measured['metrics']['read_rate']['value'])
        self.assertIn('unsupported_receipts',measured['coverage']['reasons'])
        self.assertEqual(self.report(channel='whatsapp')['messages']['outbound'], 0)
        self.login('admin-b')
        self.assertEqual(self.report(tenant_id='a')['channels'], {})

    def test_delivery_and_ratings_follow_the_same_authorized_tickets(self):
        aid, ticket, *_ = self.incoming()
        rating = '/api/v2/tickets/' + ticket['id'] + '/rating'
        self.client.post(rating, json={'score': 4, 'source': 'test response'}).raise_for_status()
        self.enqueue(ticket).raise_for_status()
        self.assertEqual(self.report()['delivery_eligible'], 0)
        with patch.object(service, 'provider_request', return_value=httpx.Response(200, json={'messages': [{'id': 'm2'}]})):
            self.assertTrue(service.send_outbox())
        self.assertEqual(self.report()['pending_delivery'], 1)
        with transaction() as db:
            service.apply_status(db, aid, 'm2', 'read', int(time.time()))
        report = self.report(channel='whatsapp')
        self.assertEqual([report[k] for k in ('delivery_eligible', 'pending_delivery', 'delivery_percent')], [1, 0, 100])
        self.assertEqual([report[k] for k in ('csat_responses', 'csat_percent', 'csat_response_percent')], [1, 100, 100])
        self.client.put('/api/v2/workspace/channel-grants/' + aid, json={'users': ['sales-a']}).raise_for_status()
        self.login('reader-a')
        hidden = self.report(channel='whatsapp')
        self.assertEqual((hidden['tickets'], hidden['delivery_eligible'], hidden['csat_responses']), (0, 0, 0))
        for key in ('coverage_start', 'delivery_percent', 'csat_percent', 'csat_response_percent'):
            self.assertIsNone(hidden[key])

    def test_profile_and_pending_channels_cannot_feed_customer_messaging(self):
        self.login()
        for channel, state in (('snapchat', 'referral_only'), ('tiktok', 'awaiting_approval')):
            data = {'channel': channel, 'provider_id': '123', 'label': channel, 'api_version': 'v1.0'}
            account_id = self.client.post('/api/v2/accounts', json=data).json()['id']
            path = '/api/v2/accounts/' + account_id
            self.client.put(path + '/approval', json={'reference': 'synthetic reference'}).raise_for_status()
            with transaction() as db:
                account = one(db, 'SELECT * FROM service_accounts WHERE id=?', (account_id,))
                self.assertEqual(account['state'], state)
                with self.assertRaises(HTTPException) as error:
                    service.policy(db, account, {}, {'kind': 'text', 'body': 'hello'})
                self.assertEqual(error.exception.detail, 'channel_not_supported_for_customer_messaging')
            response = self.client.post('/api/webhooks/v2/' + channel, json={})
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.json()['detail'], 'unsupported_webhook')
            self.assertEqual(self.report(channel=channel)['tickets'], 0)
        self.assertFalse(service.process_event())
        self.assertFalse(service.send_outbox())
