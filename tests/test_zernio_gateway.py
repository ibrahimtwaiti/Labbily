"""Local-only provider boundary, grants and forward migration."""
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import Mock, patch

from fastapi import HTTPException
import test_acceptance as baseline
from labbily import db, service, zernio
from labbily.db import one, transaction


class Gateway(unittest.TestCase):
    login = baseline.Acceptance.login
    tearDown = baseline.Acceptance.tearDown
    actor = {'tenant_id':'a', 'id':'admin-a', 'role':'admin'}

    def setUp(self):
        baseline.Acceptance.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY'] = '1'
        self.login('provider')
        self.flag = '/api/admin/workspaces/a/zernio'
        for tid in ('a','b'):
            response = self.client.put(f'/api/admin/workspaces/{tid}/zernio', json={'enabled':True})
            self.assertEqual(response.status_code,200,response.text)
        with transaction() as conn:
            self.profiles = dict(conn.execute('SELECT tenant_id,profile_id FROM channel_profiles').fetchall())
            self.aid = zernio.bind(conn, self.actor, self.observation('a'))
        self.url = f'/api/v2/accounts/{self.aid}/capabilities?lang=en'

    def observation(self, tid):
        return zernio.Observation('simulation',self.profiles[tid],'fixture-x','x',frozenset({'dm.read'}))

    def test_claim_and_wrong_profile_rollback(self):
        actor = dict(self.actor,tenant_id='b',id='admin-b')
        for tid, reason in [('a','profile_mismatch'),('b','account_claimed')]:
            with self.assertRaises(HTTPException) as error, transaction() as conn:
                zernio.bind(conn,actor,self.observation(tid))
            self.assertEqual(error.exception.detail,reason)
        with transaction() as conn:
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM service_accounts').fetchone()[0],1)
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("INSERT INTO channel_threads VALUES('b',?,'dm','thread','test')",(self.aid,))

    def test_tenant_role_and_grant(self):
        self.login('admin-b')
        self.assertEqual(self.client.get(self.url).status_code,404)
        self.assertEqual(self.client.put(self.flag,json={'enabled':False}).status_code,403)
        self.login('reader-a')
        self.assertEqual(self.client.get(self.url).status_code,403)
        self.login('sales-a')
        self.assertEqual(self.client.get(self.url).status_code,200)
        with transaction() as conn:
            conn.execute('UPDATE service_accounts SET grants_restricted=1 WHERE id=?',(self.aid,))
        self.assertEqual(self.client.get(self.url).status_code,404)

    def test_scoped_view_and_pause(self):
        self.login()
        first = self.client.get(self.url).json()
        self.assertTrue(first['actions']['dm.read']['enabled'])
        self.assertFalse(first['actions']['dm.reply']['enabled'])
        self.assertNotIn('fixture-x',str(first))
        self.assertNotIn(self.profiles['a'],str(first))
        self.login('provider')
        self.assertEqual(self.client.put(self.flag,json={'enabled':True,'profile':'x'}).status_code,422)
        self.assertEqual(self.client.put(self.flag,json={'enabled':False}).status_code,200)
        self.login()
        paused = self.client.get(self.url).json()
        self.assertGreater(paused['revision'],first['revision'])
        self.assertFalse(any(a['enabled'] for a in paused['actions'].values()))
        self.assertIsNone(zernio.current_snapshot('a',self.aid,2,'b',2,first))
        self.assertIsNone(zernio.current_snapshot('a',self.aid,2,'a',1,first))
        self.assertIs(zernio.current_snapshot('a',self.aid,2,'a',2,paused),paused)

    def test_registry_and_transport(self):
        mock = Mock()
        with transaction() as conn:
            account = one(conn, 'SELECT * FROM service_accounts WHERE id=?',(self.aid,))
            zernio.simulate_read(conn,self.actor,self.aid,'dm.read',mock)
            for operation in ('public.read','dm.reply','unknown'):
                with self.assertRaises(HTTPException):
                    zernio.simulate_read(conn,self.actor,self.aid,operation,mock)
        mock.assert_called_once_with('GET','/v1/inbox/conversations',{'accountId':'fixture-x','platform':'twitter'})
        with patch.object(service,'token') as secret, patch.object(service.httpx,'request') as transport:
            for value in ['1','0']:
                with patch.dict(os.environ,LABBILY_LOCAL_ONLY=value), self.assertRaises(HTTPException):
                    service.provider_request(account,'POST','/messages',{})
            secret.assert_not_called()
            transport.assert_not_called()


class Upgrade(unittest.TestCase):
    def test_sqlite_legacy_restore(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {
                'LABBILY_DB':str(Path(folder)/'legacy.db'), 'LABBILY_ENV':'development'},clear=True):
            with patch.object(db,'LATER_MIGRATIONS',tuple(m for m in db.LATER_MIGRATIONS if m[0]<39)):
                db.initialize()
            with transaction() as conn:
                conn.execute("INSERT INTO tenants(id,name,created_at) VALUES('old','Old','2026')")
                conn.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,created_at)
                            VALUES('account','old','whatsapp','123','Legacy','v27.0','2026')""")
                conn.execute("CREATE INDEX legacy_label ON service_accounts(label)")
            with sqlite3.connect(db.path()) as source, sqlite3.connect(':memory:') as backup:
                source.backup(backup)
                db.initialize()
                db.initialize()
                self.assertIsNone(source.execute('PRAGMA foreign_key_check').fetchone())
                self.assertIsNotNone(source.execute("SELECT 1 FROM sqlite_master WHERE name='legacy_label'").fetchone())
                self.assertEqual(source.execute('SELECT * FROM service_accounts').fetchall(),
                                 backup.execute('SELECT * FROM service_accounts').fetchall())
                backup.backup(source)
                self.assertEqual(source.execute('SELECT max(version) FROM schema_migrations').fetchone()[0],38)
                self.assertEqual(source.execute('SELECT label FROM service_accounts').fetchone()[0],'Legacy')
