"""T22 channel policy: the server refuses sends outside the reply window, unapproved templates,
blocked contacts, disconnected accounts and message types the channel cannot carry."""
import json
import os
import time
import types
import unittest
from unittest import mock

from fastapi import HTTPException

import test_acceptance as base
from labbily import service
from labbily.db import now, one, transaction, uid


class ChannelPolicy(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown

    def prepare(self, last_customer_at, state='verified', blocked=0):
        os.environ['LABBILY_CHANNEL_WA1_TOKEN'] = 'synthetic-test-token'
        identity, ticket, contact = uid(), uid(), uid()
        with transaction() as db:
            if not one(db, "SELECT id FROM service_accounts WHERE id='wa1'"):
                db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('wa1','a','whatsapp','555','WA','v26.0','verified',?)", (now(),))
            db.execute('UPDATE service_accounts SET state=? WHERE id=?', (state, 'wa1'))
            db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,?,?)', (contact, 'a', 'Policy', '+9665' + str(time.time_ns())[-8:], '', now()))
            db.execute("INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,'new','',1,?)", (contact, blocked))
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)', (identity, 'a', 'wa1', uid(), 'Policy', contact, now()))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,category,team,source,last_customer_at,created_at,updated_at) VALUES(?,?,?,'general','support','whatsapp',?,?,?)",
                       (ticket, 'a', identity, last_customer_at, int(time.time()), int(time.time())))
        return ticket

    def check(self, ticket, payload):
        with transaction() as db:
            account = one(db, "SELECT * FROM service_accounts WHERE id='wa1'")
            row = one(db, 'SELECT * FROM service_tickets WHERE id=?', (ticket,))
            try:
                service.policy(db, account, row, payload)
            except HTTPException as error:
                return error.detail
        return 'allowed'

    def test_window_boundary_and_templates(self):
        clock = int(time.time())
        # The policy reads the clock later than this test. Pin it, or a second boundary between the two reads turns
        # 86399 seconds into 86400 and the window check correctly reports expiry.
        frozen = mock.patch.object(service, 'time', types.SimpleNamespace(time=lambda: clock))
        frozen.start()
        self.addCleanup(frozen.stop)
        self.assertEqual(self.check(self.prepare(clock - 86399), {'kind': 'text', 'body': 'hi'}), 'allowed')
        late = self.prepare(clock - 86400)
        self.assertEqual(self.check(late, {'kind': 'text', 'body': 'hi'}), 'reply_window_expired_template_required')
        self.assertEqual(self.check(late, {'kind': 'image', 'attachment_id': 'x'}), 'reply_window_expired_template_required')
        self.assertEqual(self.check(late, {'kind': 'template', 'template': 'welcome', 'language': 'ar'}), 'approved_recent_template_required')
        with transaction() as db:
            db.execute("INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at) VALUES(?,'a','wa1','welcome','ar','PENDING',?,?)",
                       (uid(), json.dumps([]), clock))
        self.assertEqual(self.check(late, {'kind': 'template', 'template': 'welcome', 'language': 'ar'}), 'approved_recent_template_required')
        with transaction() as db:
            db.execute("UPDATE service_templates SET status='APPROVED' WHERE name='welcome'")
        # An approved template still needs the customer's template consent.
        self.assertEqual(self.check(late, {'kind': 'template', 'template': 'welcome', 'language': 'ar'}), 'template_consent_required')

    def test_blocked_disconnected_and_capability_mismatch(self):
        clock = int(time.time())
        self.assertEqual(self.check(self.prepare(clock, blocked=1), {'kind': 'text', 'body': 'hi'}), 'contact_messages_blocked')
        # R12.2: WhatsApp sends video (H.264/AAC MP4 or 3GPP); a kind outside its capabilities is still refused.
        self.assertEqual(self.check(self.prepare(clock), {'kind': 'sticker', 'attachment_id': 'x'}), 'unsupported_message_type')
        self.assertEqual(self.check(self.prepare(clock), {'kind': 'video', 'attachment_id': 'missing'}), 'clean_attachment_required')
        # WhatsApp voice notes are supported since P8e-R, but only from a scanned attachment.
        self.assertEqual(self.check(self.prepare(clock), {'kind': 'audio'}), 'clean_attachment_required')
        self.assertEqual(self.check(self.prepare(clock), {'kind': 'image', 'attachment_id': 'missing'}), 'clean_attachment_required')
        self.assertEqual(self.check(self.prepare(clock, state='disconnected'), {'kind': 'text', 'body': 'hi'}), 'channel_requires_connection_check')
        with transaction() as db:
            db.execute("UPDATE service_accounts SET channel='snapchat',state='verified' WHERE id='wa1'")
        ticket = self.prepare(clock)
        with transaction() as db:
            db.execute("UPDATE service_accounts SET channel='snapchat' WHERE id='wa1'")
        self.assertEqual(self.check(ticket, {'kind': 'text', 'body': 'hi'}), 'channel_not_supported_for_customer_messaging')


if __name__ == '__main__':
    unittest.main()
