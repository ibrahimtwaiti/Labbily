import os
from concurrent.futures import ThreadPoolExecutor
from unittest import TestCase, skipUnless
from unittest.mock import patch

from fastapi import HTTPException
import test_zernio_connect as connections
import test_zernio_social as social
from labbily import service, zernio, zernio_connect, zernio_transfer as transfer
from labbily.db import local_pg_url, now, one, release_connection, transaction, uid
from labbily.identity import create_account


def command(info,action):
    return dict(action=action,version=info['version'],revision=info['revision'],confirm='mock_only')


class Rehearsal(TestCase):
    setUp=connections.Connect.setUp
    tearDown=connections.Connect.tearDown
    start=connections.Connect.start
    finish=connections.Connect.finish
    login=connections.Connect.login
    root=connections.Connect.root
    reply=social.Social.reply

    def account(self,channel='messenger'):
        self.aid=self.finish(self.start(channel=channel)).json()['account']
        self.url=self.root+'transfer/'+self.aid
        self.export=self.root+'portable/'+self.aid
        path=self.root+'social/'+self.aid+'/'
        self.assertTrue(self.client.post(path+'sample',json={}).is_success)
        self.assertTrue(service.process_event())
        self.path='/api/v2/tickets/'+self.client.get(path+'dm').json()['items'][0]['ticket_id']

    def step(self,action,expected=200):
        info=self.client.get(self.url).json()
        result=self.client.post(self.url,json=command(info,action))
        self.assertEqual(result.status_code,expected,result.text)
        return result.json()

    def test_cancel_switch_and_restore_with_old_callback_and_queued_reply(self):
        self.account()
        callback=self.start(channel='messenger',account=self.aid)
        self.assertEqual(self.reply().status_code,201)
        old=self.client.get(self.url).json()
        self.assertEqual(self.step('pause')['queued'],1)
        self.assertEqual(self.finish(callback).status_code,409)
        self.assertEqual(self.client.post(self.url,json=command(old,'pause')).status_code,409)
        self.assertEqual(self.step('cancel')['stage'],'source')
        self.step('pause')
        with patch.object(transfer,'mock_destination',return_value={}):
            self.step('switch',409)
        self.assertEqual(self.step('switch')['stage'],'mock_meta')
        self.assertEqual(self.client.post(self.root+'accounts/'+self.aid+'/disconnect',json={}).status_code,409)
        self.assertEqual(self.client.post(self.root+'start',json=dict(channel='messenger',account=self.aid)).status_code,409)
        self.assertEqual(self.reply().status_code,403)
        self.step('resume',409)
        self.step('rollback')
        with patch.object(transfer,'preflight',return_value=False):
            self.step('resume',409)
        self.step('resume')
        with patch('labbily.zernio_social.mock_api') as adapter:
            self.assertTrue(service.send_outbox())
            adapter.assert_not_called()
        with transaction() as db:
            self.assertEqual(one(db,'SELECT state FROM service_outbox')['state'],'blocked')
        self.assertEqual(self.reply().status_code,201)
        self.assertTrue(service.send_outbox())

    def test_unresolved_fences_transfer_and_exports_are_structural(self):
        self.account()
        self.assertEqual(self.reply(body='password=private').status_code,201)
        with transaction() as db:
            db.execute("UPDATE service_outbox SET state='unknown'")
        self.assertEqual(self.step('pause')['unresolved'],1)
        self.step('switch',409)
        self.step('cancel',409)
        for dataset in ['messages','items','contacts']:
            result=self.client.get(self.export+'?dataset='+dataset)
            self.assertEqual(result.status_code,200,result.text)
            self.assertIn('no-store',result.headers['cache-control'])
            self.assertTrue(result.json()['records'])
            self.assertTrue(result.json()['provider_account'])
            for field in ['password','private','token','payload','body','preview_text','secret']:
                self.assertNotIn(field,result.text)
        self.login('admin-b')
        for path in (self.export,self.url):
            self.assertEqual(self.client.get(path).status_code,404)

    def test_x_stop_kill_switch_and_offboard_preserve_claim(self):
        self.account('x')
        info=self.step('pause')
        self.step('switch',409)
        self.login('provider')
        for enabled in (False,True):
            self.assertTrue(self.client.put('/api/admin/workspaces/a/zernio',json=dict(enabled=enabled)).is_success)
            self.login()
            if not enabled:
                self.assertEqual(self.client.get(self.url).status_code,409)
                self.login('provider')
        self.assertEqual(self.client.post(self.url,json=command(info,'cancel')).status_code,409)
        self.step('cancel')
        self.client.post(self.root+'accounts/'+self.aid+'/disconnect',json={}).raise_for_status()
        self.client.post(self.root+'offboard',json=dict(confirm='retain_history',number_owner='customer')).raise_for_status()
        self.assertTrue(self.client.get(self.export).json()['records'])


@skipUnless(os.getenv('LABBILY_TEST_DATABASE_URL'),'Disposable PostgreSQL only')
class Race(TestCase):
    def test_concurrent_switch_cancel_one_winner(self):
        url=local_pg_url(os.environ['LABBILY_TEST_DATABASE_URL'])
        actor=dict(id=uid(),role='admin',tenant_id=uid())
        with patch.dict(os.environ,DATABASE_URL=url,LABBILY_LOCAL_ONLY='1'):
            with transaction() as db:
                tid=actor['tenant_id']
                db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tid,'fixture',now()))
                create_account(db,actor['id'],tid,tid+'@example.test','fixture','disabled','admin',now())
                zernio.configure(db,dict(actor,provider_delegated=True),True)
                aid=zernio.bind(db,actor,zernio_connect.observe(zernio_connect.profile(db,actor),'whatsapp'))
            current=transfer.inspect(aid,actor)
            paused=transfer.transition(aid,command(current,'pause'),actor)

            def apply(action):
                try:
                    return transfer.transition(aid,command(paused,action),actor)['stage']
                except HTTPException as exc:
                    self.assertEqual(exc.detail,'stale_transfer')
                finally:
                    release_connection()

            with ThreadPoolExecutor(2) as pool:
                results=list(filter(None,pool.map(apply,['switch','cancel'])))
            self.assertEqual(results,[transfer.inspect(aid,actor)['stage']])
