from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
import json
import os
import secrets
import unittest
from unittest.mock import patch

from fastapi import HTTPException
import test_acceptance as base
from labbily import service, zernio, zernio_events as events
from labbily.db import one, rows, transaction, uid, now, local_pg_url


def sample(mid, platform='twitter', external='external'):
    at='2026-01-01T00:00:00+00:00'
    return dict(id='event-'+mid,event='message.received',timestamp=at,
                account=dict(id=external,platform=platform),conversation=dict(id='thread'),
                message=dict(id='item-'+mid,platformMessageId=mid,text='Synthetic',conversationId='thread',
                             sentAt=at,sender=dict(id='peer'),platform=platform,direction='incoming'))


def sign(raw,secret):
    return hmac.new(secret.encode(),raw,hashlib.sha256).hexdigest()


def submit(data,secret):
    raw=json.dumps(data).encode()
    return events.accept(raw,sign(raw,secret),data['id'],secret)


def attach(db,actor,external,channel):
    profile=one(db,'SELECT profile_id FROM channel_profiles WHERE tenant_id=?',(actor['tenant_id'],))
    return zernio.bind(db,actor,zernio.Observation('simulation',profile['profile_id'],external,channel,zernio.REGISTRY[channel]))


class Ingress(unittest.TestCase):
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    actor = dict(id='admin-a',role='admin',tenant_id='a')

    def setUp(self):
        base.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.secret=secrets.token_hex()
        with transaction() as db:
            zernio.configure(db,dict(self.actor,provider_delegated=True),True)
            self.aid=attach(db,self.actor,'external','x')

    def test_health_is_redacted_scoped_and_recovers(self):
        path='/api/v2/zernio/health/'+self.aid
        self.login('admin-b')
        self.assertEqual(self.client.get(path).status_code,404)
        self.login()
        first=sample('private')
        submit(first,self.secret)
        submit(first,self.secret)
        with transaction() as db:
            db.execute("UPDATE service_events SET received_at=received_at-10 WHERE account_id=?",(self.aid,))
        data=self.client.get(path).json()
        self.assertTrue(data['active'] and data['delayed'])
        self.assertEqual(data['queue']['backlog'],1)
        self.assertEqual(data['process_ack']['samples'],1)
        self.assertIsNone(data['last_sync'])
        self.assertGreaterEqual(data['process_ack']['p95_ms'],0)
        self.assertTrue(service.process_event())
        with transaction() as db:
            events.sync_page(db,self.actor,self.aid,'dm',1,'','private',[])
            ticket=one(db,"SELECT id FROM service_tickets WHERE tenant_id='a'")['id']
        snapshot=self.client.get('/api/v2/tickets/'+ticket).json()
        data=self.client.get(path).json()
        self.assertEqual(data['queue']['backlog'],0)
        self.assertFalse(data['delayed'])
        self.assertGreater(data['last_sync'],0)
        self.assertEqual(snapshot['channel_sync'],dict(delayed=False,last_sync=data['last_sync']))
        for value in ('external','Synthetic','private','peer','thread',self.aid,self.secret):
            self.assertNotIn(value,json.dumps(data))

    def test_raw_signature_and_malformed(self):
        raw=json.dumps(sample('one')).encode()
        signature=sign(raw,self.secret)
        bad=b'{'
        for body,sig,header,key,status in [(raw,signature,'','',503),(raw+b' ',signature,'',self.secret,401),
                (raw,signature,'','other',401),(raw,bad.hex(),'',self.secret,401),
                (bad,sign(bad,self.secret),'',self.secret,400),(raw,signature,'different',self.secret,400)]:
            with self.assertRaises(HTTPException) as caught:
                events.accept(body,sig,header,key)
            self.assertEqual(caught.exception.status_code,status)
        with patch.object(events,'value',return_value=self.secret):
            url='/api/webhooks/zernio'
            self.assertEqual(self.client.post(url,content=b'x'*(events.MAX_BYTES+1)).status_code,413)
            self.assertEqual(self.client.post(url,content=raw).status_code,401)
            self.assertEqual(self.client.post(url,content=raw,headers={'X-Zernio-Signature':signature}).status_code,200)

    def test_atomic_before_ack_quarantine_and_replay(self):
        data=sample('one')
        with patch.object(events,'enqueue',side_effect=RuntimeError),self.assertRaises(RuntimeError):
            submit(data,self.secret)
        with transaction() as db:
            self.assertFalse(one(db,'SELECT 1 FROM channel_receipts'))
        submit(data,self.secret)
        submit(data,self.secret)
        with self.assertRaises(HTTPException):
            submit(dict(data,timestamp='2026-01-02T00:00:00Z'),self.secret)
        for bad in [sample('a',external='other'),sample('b',platform='unknown'),
                    dict(sample('c'),account=dict(id='external',profileId='wrong',platform='twitter'))]:
            submit(bad,self.secret)
        with transaction() as db:
            self.assertEqual(len(rows(db,"SELECT * FROM channel_receipts WHERE outcome='quarantine'")),3)
            self.assertEqual(len(rows(db,'SELECT * FROM service_events')),1)
        self.assertTrue(service.process_event())
        self.assertFalse(service.process_event())

    def test_timeline_above_bottom_unique_and_quiet_history(self):
        history=sample('old')
        with transaction() as db:
            result=events.sync_page(db,self.actor,self.aid,'dm',1,'','next',[history])
            self.assertTrue(result['partial'])
        with self.assertRaises(HTTPException),transaction() as db:
            events.sync_page(db,self.actor,self.aid,'dm',1,'','other',[])
        with self.assertRaises(HTTPException),transaction() as db:
            events.sync_page(db,self.actor,self.aid,'dm',1,'next','last',[sample('bad',external='other')])
        self.assertTrue(service.process_event())
        submit(history,self.secret)
        for mid in ('new1','new2','new3'):
            record=sample(mid)
            submit(record,self.secret)
            submit(dict(record,id='repeat-'+mid),self.secret)
        with patch.object(service,'wake') as wake,patch('labbily.flow_runtime.on_inbound') as automate:
            while service.process_event():
                pass
            self.assertEqual(wake.call_count,3)
            automate.assert_not_called()
        with transaction() as db:
            self.assertEqual(one(db,'SELECT cursor_value FROM channel_sync')['cursor_value'],'next')
            items=rows(db,'SELECT * FROM channel_items ORDER BY imported DESC,platform_id')
            self.assertEqual(len(items),4)
            self.assertEqual(len(rows(db,'SELECT id FROM service_messages')),3)
            self.assertFalse(one(db,"SELECT id FROM service_events WHERE state!='processed'"))
        reader=Reader('old')
        for item in items+list(reversed(items)):
            reader.receive(item)
        self.assertEqual((reader.anchor,reader.announcements,reader.jump),('old',3,True))
        reader.latest()
        self.assertEqual((reader.anchor,reader.jump),('new3',False))

    def test_public_private_separate_and_retry(self):
        data=sample('same')
        submit(data,self.secret)
        comment=dict(id='comment',event='comment.received',timestamp=data['timestamp'],account=data['account'],
                     post={'id':'thread'},comment=dict(id='same',postId='thread',platform='twitter',text='Public',
                     author={'id':'author'},createdAt=data['timestamp']))
        submit(comment,self.secret)
        with patch.object(events,'project',side_effect=RuntimeError):
            for _ in range(5):
                with transaction() as db:
                    db.execute("UPDATE service_events SET next_attempt=0 WHERE event_key='z:comment'")
                    db.execute("UPDATE service_events SET next_attempt=4102444800 WHERE event_key!='z:comment'")
                self.assertFalse(service.process_event())
        with transaction() as db:
            dead=one(db,"SELECT id FROM service_events WHERE state='dead'")
            db.execute('UPDATE service_events SET next_attempt=0')
        self.login('admin-b')
        path='/api/v2/events/'+dead['id']+'/retry'
        self.assertEqual(self.client.post(path,json={}).status_code,404)
        self.login()
        self.assertEqual(self.client.post(path,json={}).status_code,200)
        self.assertTrue(service.process_event())
        self.assertTrue(service.process_event())
        with transaction() as db:
            self.assertEqual(len(rows(db,'SELECT * FROM channel_items')),2)
            self.assertEqual(len(rows(db,'SELECT * FROM service_messages')),1)

    def test_noisy_tenant_yields_and_paused_profile_is_fenced(self):
        other=dict(self.actor,tenant_id='b',id='admin-b',provider_delegated=True)
        with transaction() as db:
            zernio.configure(db,other,True)
            attach(db,other,'second','x')
        for i in range(5):
            submit(sample('noisy'+str(i)),self.secret)
        self.assertTrue(service.process_event())
        submit(sample('quiet',external='second'),self.secret)
        self.assertTrue(service.process_event())
        with transaction() as db:
            self.assertTrue(one(db,"SELECT id FROM service_messages WHERE tenant_id='b' AND provider_id='quiet'"))
            zernio.configure(db,dict(self.actor,provider_delegated=True),False)
        self.assertFalse(service.process_event())
        with transaction() as db:
            self.assertEqual(len(rows(db,"SELECT id FROM service_messages WHERE tenant_id='a'")),1)

    def test_reordered_receipts_echo_disconnect_and_control(self):
        with transaction() as db:
            attach(db,self.actor,'wa','whatsapp')
        msg=sample('out','whatsapp','wa')
        msg['message']['direction']='outgoing'
        for kind in ('read','failed','delivered','sent'):
            submit(dict(msg,id=kind,event='message.'+kind,statusAt=msg['timestamp']),self.secret)
            self.assertTrue(service.process_event())
        submit(dict(msg,id='control',event='conversation.control_changed',control={'owner':'other'},
                    changedAt=msg['timestamp']),self.secret)
        self.assertTrue(service.process_event())
        submit(dict(msg,id='disconnect',event='account.disconnected',account=dict(accountId='wa',platform='whatsapp')),self.secret)
        self.assertTrue(service.process_event())
        with transaction() as db:
            self.assertEqual(one(db,'SELECT status FROM channel_items')['status'],'read')
            self.assertEqual(one(db,'SELECT owner FROM channel_control')['owner'],'other')
            self.assertEqual(one(db,"SELECT status FROM channel_bindings WHERE external_account='wa'")['status'],'revoked')


class Reader:
    """Synthetic consumer above the fold with one jump target."""
    def __init__(self,anchor):
        self.anchor=anchor
        self.seen={anchor}
        self.announcements=0
        self.jump=False

    def receive(self,item):
        key=item['platform_id']
        if key not in self.seen and not item['imported']:
            self.announcements+=1
            self.jump=True
            self.target=key
        self.seen.add(key)

    def latest(self):
        self.anchor=self.target
        self.jump=False


@unittest.skipUnless(os.getenv('LABBILY_TEST_DATABASE_URL'),'Disposable PostgreSQL only')
class Concurrent(unittest.TestCase):
    def test_one_claim_per_workspace_and_event(self):
        url=local_pg_url(os.environ['LABBILY_TEST_DATABASE_URL'])
        external=uid()
        actors=[dict(tenant_id=uid(),role='admin',id=uid(),provider_delegated=True) for _ in range(2)]
        with patch.dict(os.environ,DATABASE_URL=url,LABBILY_LOCAL_ONLY='1'):
            with transaction() as db:
                for actor in actors:
                    db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(actor['tenant_id'],'Fixture',now()))
                    from labbily.identity import create_account
                    create_account(db,actor['id'],actor['tenant_id'],actor['id']+'@example.test','Fixture',
                                   'disabled','admin',now())
                    zernio.configure(db,actor,True)
            def claim(actor):
                try:
                    with transaction() as db:
                        return attach(db,actor,external,'x')
                except HTTPException as err:
                    self.assertEqual(err.detail,'account_claimed')
            with ThreadPoolExecutor(4) as pool:
                winners=list(filter(None,pool.map(claim,actors)))
                self.assertEqual(len(winners),1)
                event=sample(uid(),external=external)
                secret=secrets.token_hex()
                list(pool.map(lambda _:submit(event,secret),range(10)))
            with transaction() as db:
                self.assertEqual(len(rows(db,'SELECT id FROM service_events WHERE account_id=?',(winners[0],))),1)
