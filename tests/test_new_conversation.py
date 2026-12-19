"""IN-12: starting a conversation reuses the open one, never duplicates identities, respects channel grants,
blocks and the reply window."""
import os
import unittest

import test_acceptance as base
from labbily.db import now, one, transaction, uid


class NewConversation(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def seed(self):
        os.environ['LABBILY_CHANNEL_WA1_TOKEN'] = 'synthetic-test-token'
        with transaction() as db:
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('wa1','a','whatsapp','555','WA','v26.0','verified',?)", (now(),))
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('fb1','a','messenger','556','FB','v26.0','verified',?)", (now(),))
            ids = []
            for name, phone in (('Amal', '+966 50 111 2222'), ('Badr', '+966501112223'), ('NoPhone', '')):
                cid = uid()
                db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,'',?)", (cid, 'a', name, phone, now()))
                ids.append(cid)
            other = uid()
            db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,'b','Other','+966509999999','',?)", (other, now()))
        return ids + [other]

    def start(self, contact, account='wa1'):
        return self.client.post('/api/v2/conversations', json={'contact_id': contact, 'account_id': account})

    def test_start_reuse_and_window(self):
        amal, badr, nophone, other = self.seed()
        self.login()
        first = self.start(amal)
        self.assertEqual(first.status_code, 201, first.text)
        self.assertEqual({k: first.json()[k] for k in ('existing', 'window_open', 'template_required')}, {'existing': False, 'window_open': False, 'template_required': True})
        again = self.start(amal).json()
        self.assertEqual((again['id'], again['existing']), (first.json()['id'], True))
        with transaction() as db:
            self.assertEqual(one(db, "SELECT provider_user_id FROM service_identities WHERE customer_id=?", (amal,))['provider_user_id'], '966501112222')
            self.assertEqual(db.execute('SELECT count(*) FROM service_tickets').fetchone()[0], 1)
        # The window is closed: free text is refused, so the first message must be an approved template.
        t = self.client.get('/api/v2/tickets/' + again['id']).json()
        sent = self.client.post('/api/v2/tickets/%s/messages' % again['id'], json={'direction': 'out', 'body': 'Hello', 'version': t['version']}, headers={'Idempotency-Key': 'in12-text-attempt-0001'})
        self.assertEqual(sent.json()['detail'], 'reply_window_expired_template_required')
        # Closed conversations are not reused.
        with transaction() as db:
            db.execute("UPDATE service_tickets SET status='closed'")
        self.assertFalse(self.start(amal).json()['existing'])
        self.assertEqual(self.start(nophone).json()['detail'], 'contact_phone_required')
        self.assertEqual(self.start(badr, 'fb1').json()['detail'], 'channel_cannot_start_conversations')
        self.assertEqual(self.start(other).status_code, 404)
        with transaction() as db:
            db.execute("INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,'new','',1,1)", (badr,))
        self.assertEqual(self.start(badr).json()['detail'], 'contact_messages_blocked')

    def test_number_owned_by_another_contact_and_channel_grants(self):
        amal, badr, _, _ = self.seed()
        with transaction() as db:
            db.execute("UPDATE contacts SET phone='+966501112222' WHERE id=?", (badr,))
        self.login()
        self.assertEqual(self.start(amal).status_code, 201)
        self.assertEqual(self.start(badr).json()['detail'], 'number_linked_to_another_contact')
        with transaction() as db:
            db.execute("UPDATE service_accounts SET grants_restricted=1 WHERE id='wa1'")
        self.login('sales-a')
        self.assertEqual(self.start(amal).status_code, 404)


if __name__ == '__main__':
    unittest.main()
