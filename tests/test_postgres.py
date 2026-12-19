"""Integration checks against a disposable PostgreSQL CI instance only."""
import os
import json
import unittest
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from labbily.db import initialize, now, one, rows, uid, transaction, postgres
from labbily.main import app
from labbily.security import hash_password
from labbily.identity import create_account
from labbily.worker import process_one

TEST_URL=os.getenv('LABBILY_TEST_DATABASE_URL')

@unittest.skipUnless(TEST_URL,'Needs disposable PostgreSQL LABBILY_TEST_DATABASE_URL')
class PostgreSQLAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.old=dict(os.environ)
        os.environ.update(DATABASE_URL=TEST_URL,LABBILY_ENV='development',
                          LABBILY_ORIGIN='http://localhost:8000')
        initialize()
        cls.a=uid(); cls.b=uid()
        cls.email_a='a-'+uid()+'@example.test'
        cls.email_b='b-'+uid()+'@example.test'
        cls.password='test-postgresql-password-only'
        hashed=hash_password(cls.password)
        with transaction() as db:
            for ident in (cls.a,cls.b):
                db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',
                           (ident,'company-'+ident,now()))
            for ident,address in ((cls.a,cls.email_a),(cls.b,cls.email_b)):
                create_account(db, *(uid(),ident,address,'Admin',hashed,'admin',now()))
    @classmethod
    def tearDownClass(cls):
        os.environ.clear(); os.environ.update(cls.old)
    def test_onboarding_draft_is_scoped_and_rejects_concurrent_overwrite(self):
        path = '/api/v2/workspace-setup/draft'
        origin = 'http://localhost:8000'
        def login(client, email):
            client.headers['Origin'] = origin
            self.assertEqual(client.post('/api/auth/login', json={'email':email,'password':self.password}).status_code, 200)
            client.headers['X-CSRF-Token'] = client.get('/api/me').json()['csrf']

        with TestClient(app) as first, TestClient(app) as second, TestClient(app) as other:
            self.assertEqual(first.get(path).status_code, 401)
            login(first, self.email_a)
            login(second, self.email_a)
            login(other, self.email_b)
            original = first.get(path).json()['draft']
            self.assertEqual(original['revision'], 0)
            self.assertEqual(first.put(path, json={**original,'step':6}).status_code, 422)
            self.assertEqual(first.put(path, json={**original,'tenant_id':self.b}).status_code, 422)
            self.assertEqual(first.put(path, json=original, headers={'X-CSRF-Token':'invalid'}).status_code, 403)
            def write(item):
                client, country = item
                return client.put(path, json={**original,'country':country,'step':1})
            attempts = [(first,'Saudi Arabia'),(second,'Egypt')]
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(write, attempts))
            self.assertEqual(sorted(response.status_code for response in results), [200,409])
            winner = next(i for i,result in enumerate(results) if result.status_code == 200)
            saved = results[winner].json()
            self.assertEqual(write(attempts[winner]).json(), saved)
            self.assertEqual(second.get(path).json()['draft'], saved)
            self.assertEqual(other.get(path).json()['draft'], original)

    def test_agent_usage_cap_with_concurrent_workers(self):
        from labbily.agent_engine import month, reserve
        def attempt(_):
            with transaction() as db:
                return reserve(db,self.a,3)
        with ThreadPoolExecutor(max_workers=8) as workers:
            self.assertEqual(sum(workers.map(attempt,range(12))),3)
        with transaction() as db:
            self.assertTrue(reserve(db,self.b,1))
            self.assertFalse(reserve(db,self.b,1))
            usage=db.execute('SELECT runs FROM agent_usage WHERE tenant_id=? AND month=?',(self.a,month())).fetchone()
            self.assertEqual(usage[0],3)

    def test_connect_migration_and_legacy_index_access(self):
        self.assertTrue(postgres())
        with transaction() as db:
            self.assertEqual(db.execute('SELECT version FROM schema_migrations WHERE version=?',(1,)).fetchone()[0],1)
            self.assertIsNotNone(db.execute("SELECT 1 FROM information_schema.columns WHERE table_name='webhook_events' AND column_name='next_attempt_at'").fetchone())
    def test_tenant_cross_reads_writes_and_duplicate_phone(self):
        with TestClient(app) as a,TestClient(app) as b:
            for c in (a,b): c.headers.update({'Origin':'http://localhost:8000'})
            for client,address in ((a,self.email_a),(b,self.email_b)):
                response=client.post('/api/auth/login',json={'email':address,'password':self.password})
                self.assertEqual(response.status_code,200,response.text)
                client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            number='+966500012345'
            first=a.post('/api/contacts',json={'name':'Tenant A','phone':number,'tags':'pg'})
            self.assertEqual(first.status_code,201,first.text); contact=first.json()['id']
            self.assertEqual(b.get('/api/contacts').json(),[])
            self.assertEqual(b.patch('/api/contacts/'+contact+'/consent',json={'marketing_consent':False}).status_code,404)
            other=b.post('/api/contacts',json={'name':'Tenant B','phone':number,'tags':'pg'})
            self.assertEqual(other.status_code,201,other.text)
            self.assertNotEqual(contact,other.json()['id'])
            self.assertEqual(b.post('/api/opportunities',json={'title':'forbidden','contact_id':contact,'currency':'SAR'}).status_code,404)
    def test_worker_concurrency_idempotent(self):
        channel_id=uid(); phone_id=str(int(uuid4().hex[:10],16))
        event_ids=[]
        with transaction() as db:
            db.execute("INSERT INTO channels(id,tenant_id,phone_id,token_env,status) VALUES(?,?,?,?,'verified')",
                       (channel_id,self.a,phone_id,''))
            for i in range(2):
                payload={'entry':[{'changes':[{'value':{'metadata':{'phone_number_id':phone_id},
                         'contacts':[],'messages':[{'id':'wamid.pg.'+uid(),
                         'from':'966500022222','timestamp':'1700000000','type':'text',
                         'text':{'body':'hello '+str(i)}}]}}]}]}
                ident=uid(); event_ids.append(ident)
                db.execute('INSERT INTO webhook_events(id,payload,created_at) VALUES(?,?,?)',
                           (ident,json.dumps(payload),now()))
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda _: process_one(),range(2)))
        self.assertEqual(results,[True,True])
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM messages WHERE tenant_id=?',(self.a,)).fetchone()[0],2)
            self.assertEqual(db.execute('SELECT count(*) FROM messages WHERE tenant_id=?',(self.b,)).fetchone()[0],0)
            self.assertEqual(db.execute("SELECT count(*) FROM webhook_events WHERE status='processed'").fetchone()[0],2)
    def test_job_auth_without_secret(self):
        with TestClient(app) as c:
            self.assertEqual(c.post('/api/internal/drain-webhooks').status_code,401)
    def test_first_provider_concurrent_activation(self):
        from unittest.mock import patch
        from time import time
        with patch.dict(os.environ,{'LABBILY_SETUP_TOKEN':'p'*48,'LABBILY_SETUP_EXPIRES':str(int(time())+600)}):
            data={'token':'p'*48,'name':'PG Owner','email':'pg-owner@example.test','password':self.password,'legal_entity':'PG Test','contact_email':'public@example.test'}
            def activate(_):
                with TestClient(app) as client:
                    return client.post('/api/auth/setup',json=data,headers={'Origin':'http://localhost:8000'}).status_code
            with ThreadPoolExecutor(2) as pool: codes=list(pool.map(activate,range(2)))
            self.assertEqual(sorted(codes),[201,409])

    def test_v2_durable_inbound_and_outbox_concurrency(self):
        from labbily import service
        from labbily.db import one
        from unittest.mock import patch
        import httpx,time
        aid=uid();asset=uid()
        with transaction() as db:
            db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',(aid,self.a,'whatsapp',asset,'PG test','v27.0','verified',now()))
        payload={'object':'whatsapp_business_account','entry':[{'changes':[{'value':{'metadata':{'phone_number_id':asset},'messages':[{'id':'pg-v2-'+uid(),'from':'966500000001','timestamp':str(int(time.time())),'type':'text','text':{'body':'test'}}]}}]}]}
        service.persist_events('whatsapp',payload);service.persist_events('whatsapp',payload)
        with ThreadPoolExecutor(2) as pool:result=list(pool.map(lambda _:service.process_event(),range(2)))
        self.assertEqual(sorted(result),[False,True])
        with transaction() as db:
            ticket=one(db,'SELECT * FROM service_tickets WHERE tenant_id=?',(self.a,));self.assertIsNotNone(ticket)
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':self.email_a,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            with patch.dict(os.environ,{'LABBILY_CHANNEL_'+aid.upper()+'_TOKEN':'test-only'}):
                queued=client.post('/api/v2/tickets/'+ticket['id']+'/messages',json={'direction':'out','body':'test reply','version':ticket['version']},headers={'Idempotency-Key':uid()});self.assertEqual(queued.status_code,201,queued.text)
                with patch('labbily.service.provider_request',return_value=httpx.Response(200,json={'messages':[{'id':'pg-out-'+uid()}]})) as provider:
                    with ThreadPoolExecutor(2) as pool:list(pool.map(lambda _:service.send_outbox(),range(2)))
                    provider.assert_called_once()
        # Media claims use SKIP LOCKED and one clean object per message.
        from labbily.service_media import process_media
        from unittest.mock import MagicMock
        with transaction() as db:
            message=one(db,"SELECT id FROM service_messages WHERE ticket_id=? AND direction='in'",(ticket['id'],))
            db.execute('INSERT INTO service_media_jobs(id,tenant_id,message_id,account_id,descriptor) VALUES(?,?,?,?,?)',(uid(),self.a,message['id'],aid,'{"id":"777"}'))
        storage=MagicMock()
        # R12.2: the download is streamed into a spool, validated from there and uploaded from the same file.
        def fetched(account,descriptor,spool):
            spool.write(b'\x89PNG\r\n\x1a\nfixture');return 'image/png',15,'0'*64
        with patch.dict(os.environ,{'LABBILY_MEDIA_BUCKET':'test'}),patch('labbily.service_media.client',return_value=storage),patch('labbily.service_media.fetch_provider_media',side_effect=fetched):
            with ThreadPoolExecutor(2) as pool:results=list(pool.map(lambda _:process_media(),range(2)))
            self.assertEqual(sorted(results),[False,True]);storage.upload_fileobj.assert_called_once()
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM service_media WHERE ticket_id=?',(ticket['id'],)).fetchone()[0],1)
            db.execute('INSERT INTO service_retention_policy VALUES(?,?,0,?,?)',(self.a,180,'CI disabled policy',now()))
            db.execute('INSERT INTO service_channel_snapshots VALUES(?,?,?,?,?)',(aid,self.a,'{}','{}',now()))

    def test_p2_inbox_crm_queries_on_postgresql(self):
        """P2 filters, drafts, older pages, partial bulk and stage reassignment run on PostgreSQL."""
        import time
        aid,identity,ticket,contact,tenant=uid(),uid(),uid(),uid(),uid()
        address='p2-'+uid()+'@example.test'
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tenant,'p2-'+tenant,now()))
            create_account(db,uid(),tenant,address,'Admin',hash_password(self.password),'admin',now())
            db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',(aid,tenant,'messenger',uid(),'PG P2','v27.0','verified',now()))
            db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,?,?)",(contact,tenant,'P2','+9665'+str(int(time.time()))[-8:],'VIP, Lead',now()))
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)',(identity,tenant,aid,uid(),'P2',contact,now()))
            db.execute('INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at) VALUES(?,?,?,?,?)',(ticket,tenant,identity,int(time.time()),int(time.time())))
            for n in range(3):
                db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at) VALUES(?,?,?,?,'in','x','received',?,?)",(ticket+str(n),tenant,ticket,aid,100+n,100+n))
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':address,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            listed=client.get('/api/v2/tickets',params={'tag':'lead','scope':'not_replied'}).json()
            self.assertEqual([t['id'] for t in listed],[ticket])
            client.put(f'/api/v2/tickets/{ticket}/draft',json={'body':'pg draft'}).raise_for_status()
            self.assertTrue(client.get('/api/v2/tickets',params={'tag':'vip'}).json()[0]['has_draft'])
            page=client.get(f'/api/v2/tickets/{ticket}/messages',params={'before':'102|'+ticket+'2','limit':1}).json()
            self.assertEqual(([m['id'] for m in page['messages']],page['more']),([ticket+'1'],True))
            r=client.post('/api/v2/inbox-actions',json={'action':'archive','partial':True,'tickets':[{'id':ticket,'version':1},{'id':uid(),'version':1}]})
            self.assertEqual(r.json()['updated'],1,r.text)
            self.assertEqual([t['id'] for t in client.get('/api/v2/tickets',params={'scope':'archived'}).json()],[ticket])
            stage=client.post('/api/v2/crm/stages',json={'name':'PG stage '+uid()[:6]}).json()['id']
            client.put(f'/api/v2/crm/contacts/{contact}/stage',json={'stage':stage,'revision':0}).raise_for_status()
            self.assertEqual(client.request('DELETE',f'/api/v2/crm/stages/{stage}',params={'reassign_to':'customer'},json={}).json(),{'moved':1})

    def test_p15_company_endpoints_on_postgresql(self):
        """P15 final review: channel health (bucketed weekly series) and Your day run on PostgreSQL."""
        import time
        aid,identity,ticket,tenant=uid(),uid(),uid(),uid()
        address='p15-'+uid()+'@example.test'; clock=int(time.time())
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tenant,'p15-'+tenant,now()))
            create_account(db,uid(),tenant,address,'Admin',hash_password(self.password),'admin',now())
            db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',(aid,tenant,'messenger',uid(),'PG P15','v27.0','verified',now()))
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)',(identity,tenant,aid,uid(),'P15',now()))
            db.execute('INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at) VALUES(?,?,?,?,?)',(ticket,tenant,identity,clock,clock))
            for n in range(3):
                db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,occurred_at,created_at) VALUES(?,?,?,?,'in','x','received',?,?)",(ticket+str(n),tenant,ticket,aid,clock-n*86400-60,clock))
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':address,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            health=client.get('/api/v2/channel-health')
            self.assertEqual(health.status_code,200,health.text)
            account=health.json()['accounts'][0]
            self.assertEqual((account['id'],account['week_total'],account['tested']),(aid,3,True))
            today=client.get('/api/v2/home/today')
            self.assertEqual(today.status_code,200,today.text)
            self.assertEqual(today.json()['team']['total'],1)

    def test_p15_plan_catalogue_on_postgresql(self):
        """P15.3 B: catalogue fields, one featured plan, archive and moving subscribers run on PostgreSQL."""
        tenant=uid()
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tenant,'p15p-'+tenant,now()))
            # One provider per installation: reuse the owner test_first_provider_concurrent_activation set up (same password).
            owner=one(db,"SELECT email FROM users WHERE role='provider'")
            address=owner['email'] if owner else 'pg-owner@example.test'
            if not owner:create_account(db,uid(),None,address,'PG Owner',hash_password(self.password),'provider',now())
        base={'name':'PG plan','currency':'SAR','monthly_amount_minor':29900,'yearly_monthly_minor':23900,'message_limit':10,'features':['أتمتة','Campaigns'],'featured':True}
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':address,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            first=client.post('/api/admin/commerce/plans',json=base).json()['id']
            second=client.post('/api/admin/commerce/plans',json=base).json()['id']
            self.assertEqual(client.put('/api/admin/commerce/subscriptions/'+tenant,json={'plan_id':second,'status':'trial'}).status_code,200)
            plans={p['id']:p for p in client.get('/api/admin/commerce').json()['plans']}
            self.assertEqual((plans[first]['featured'],plans[second]['featured'],plans[second]['subscribers'],plans[second]['features']),(False,True,1,['أتمتة','Campaigns']))
            moved=client.patch('/api/admin/commerce/plans/'+second,json={**base,'message_limit':20,'migrate_subscribers':True})
            self.assertEqual((moved.status_code,moved.json()['moved']),(200,1),moved.text)
            self.assertEqual(client.post('/api/admin/commerce/plans/'+second+'/active',json={'active':False}).status_code,200)
            self.assertNotIn(second,[p['id'] for p in client.get('/api/public/plans').json()['plans']])

    def test_p15_subscriptions_table_on_postgresql(self):
        """P15.3 B step 2: the grouped usage queries, billing cycle upsert and older-version flag run on PostgreSQL."""
        tenant=uid()
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tenant,'p15s-'+tenant,now()))
            create_account(db,uid(),tenant,'p15s-'+tenant+'@example.test','Admin',hash_password(self.password),'admin',now())
            owner=one(db,"SELECT email FROM users WHERE role='provider'")
            address=owner['email'] if owner else 'pg-owner@example.test'
            if not owner:create_account(db,uid(),None,address,'PG Owner',hash_password(self.password),'provider',now())
        base={'name':'PG subs','currency':'SAR','monthly_amount_minor':29900,'yearly_monthly_minor':23900,'message_limit':10,'limits':{'seats':5,'channels':2}}
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':address,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            plan=client.post('/api/admin/commerce/plans',json=base).json()['id']
            for cycle in ('monthly','yearly'):
                self.assertEqual(client.put('/api/admin/commerce/subscriptions/'+tenant,json={'plan_id':plan,'status':'trial','billing_cycle':cycle}).status_code,200)
            client.patch('/api/admin/commerce/plans/'+plan,json={**base,'message_limit':20}).raise_for_status()
            book=client.get('/api/admin/commerce/subscriptions')
            self.assertEqual(book.status_code,200,book.text)
            row=next(c for c in book.json()['companies'] if c['id']==tenant)
            self.assertEqual((row['subscription']['billing_cycle'],row['subscription']['outdated'],row['usage']['seats'],row['usage']['messages']),('yearly',True,{'used':1,'limit':5},{'used':0,'limit':10}))

    def test_p3_api_keys_and_webhook_delivery_claims_on_postgresql(self):
        """API keys, the event outbox and SKIP LOCKED delivery claims run on PostgreSQL, scoped to the tenant."""
        from unittest.mock import patch
        from cryptography.fernet import Fernet
        from labbily import developer
        patch.dict(os.environ,{'LABBILY_TOKEN_ENCRYPTION_KEY':Fernet.generate_key().decode()}).start();self.addCleanup(patch.stopall)
        tenant,address=uid(),'p3-'+uid()+'@example.test'
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tenant,'p3-'+tenant,now()))
            create_account(db,uid(),tenant,address,'Admin',hash_password(self.password),'admin',now())
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':address,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            key=client.post('/api/v2/developer/api-keys',json={'name':'pg','scopes':['contacts:read','contacts:write']}).json()['key']
            with patch('socket.getaddrinfo',return_value=[(2,1,6,'',('93.184.216.34',443))]):
                client.post('/api/v2/developer/webhooks',json={'url':'https://hooks.example.test/pg','events':['contact.created']}).raise_for_status()
        with TestClient(app) as public:
            bearer={'Authorization':'Bearer '+key}
            created=public.post('/api/public/v1/contacts',json={'name':'PG API','phone':'+9665'+uid()[:8].translate(str.maketrans('abcdef','123456'))},headers=bearer)
            self.assertEqual(created.status_code,201,created.text)
            listed=public.get('/api/public/v1/contacts',headers=bearer).json()
            self.assertEqual([c['id'] for c in listed['data']],[created.json()['data']['id']])
        sent=[]
        with patch('labbily.egress.post_json',side_effect=lambda url,body,headers,timeout=5:sent.append(headers['X-Labbily-Event-Type']) or 200):
            while developer.deliver_webhooks():
                pass
        self.assertIn('contact.created',sent)
        with transaction() as db:
            states={r['state'] for r in rows(db,'SELECT state FROM webhook_deliveries WHERE tenant_id=?',(tenant,))}
        self.assertEqual(states,{'delivered'})

    def test_p6_campaign_workers_send_each_recipient_once_on_postgresql(self):
        """T24: concurrent campaign ticks lock recipients with SKIP LOCKED and the outbox key dedupes each step."""
        import time
        from labbily.campaign_delivery import process_campaigns
        tenant,aid,address=uid(),uid(),'p6-'+uid()+'@example.test'
        os.environ['LABBILY_CHANNEL_'+aid.upper()+'_TOKEN']='synthetic-test-token'
        self.addCleanup(os.environ.pop,'LABBILY_CHANNEL_'+aid.upper()+'_TOKEN',None)
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tenant,'p6-'+tenant,now()))
            create_account(db,uid(),tenant,address,'Admin',hash_password(self.password),'admin',now())
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,'whatsapp',?,'PG','v26.0','verified',?)",(aid,tenant,uid(),now()))
            db.execute("INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at) VALUES(?,?,?,'offer','en','APPROVED',?,?)",
                       (uid(),tenant,aid,json.dumps([{'type':'BODY','text':'Hello {{1}}'}]),int(time.time())))
            for n in range(30):
                contact,identity=uid(),uid()
                db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,marketing_consent,consent_source,created_at) VALUES(?,?,?,?,'',1,'test',?)",(contact,tenant,'C%d'%n,'+9665'+str(time.time_ns())[-8:],now()))
                db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)',(identity,tenant,aid,uid(),'C',contact,now()))
                db.execute("INSERT INTO service_consents(id,tenant_id,identity_id,purpose,source,captured_at) VALUES(?,?,?,'template_messages','test',?)",(uid(),tenant,identity,int(time.time())))
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':address,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            seg=client.post('/api/v2/crm/segments',json={'name':'All','filters':{}}).json()['id']
            camp=client.post('/api/v2/campaigns',json={'name':'PG','channel':'whatsapp','segment_id':seg,'body':'x'}).json()['id']
            r=client.post(f'/api/v2/campaigns/{camp}/launch',json={'revision':1,'account_id':aid,'steps':[{'template':'offer','language':'en','parameters':['{{contact.name}}']}]})
            self.assertEqual(r.json()['eligible'],30,r.text)
            with ThreadPoolExecutor(4) as pool:
                list(pool.map(lambda _:process_campaigns(),range(8)))
            report=client.get(f'/api/v2/campaigns/{camp}/report').json()
        self.assertEqual((report['run_state'],report['states']),('completed',{'sent':30}))
        with transaction() as db:
            self.assertEqual(rows(db,"SELECT count(*) AS n FROM service_outbox WHERE tenant_id=? AND request_key LIKE 'campaign:%'",(tenant,))[0]['n'],30)
            # Leave no queued sends behind for other tests sharing this database.
            db.execute("UPDATE service_outbox SET state='blocked',error='test_cleanup' WHERE tenant_id=?",(tenant,))

    def test_p4a_graph_runtime_claims_dedup_and_reply_owner_on_postgresql(self):
        """Graph runs dedupe per event, leases use SKIP LOCKED, and the reply-owner index holds on PostgreSQL."""
        import time
        from labbily import flow_runtime, graph_runtime
        tenant,aid,address=uid(),uid(),'p4-'+uid()+'@example.test'
        os.environ['LABBILY_CHANNEL_'+aid.upper()+'_TOKEN']='synthetic-test-token'
        self.addCleanup(os.environ.pop,'LABBILY_CHANNEL_'+aid.upper()+'_TOKEN',None)
        tickets=[]
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(tenant,'p4-'+tenant,now()))
            create_account(db,uid(),tenant,address,'Admin',hash_password(self.password),'admin',now())
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,'whatsapp',?,'PG','v26.0','verified',?)",(aid,tenant,uid(),now()))
            contact,identity,ticket=uid(),uid(),uid()
            db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,?,?)',(contact,tenant,'PG Graph','+9665'+str(time.time_ns())[-8:],'',now()))
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)',(identity,tenant,aid,uid(),'PG',contact,now()))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,last_customer_at,created_at,updated_at) VALUES(?,?,?,?,?,?)",(ticket,tenant,identity,int(time.time()),int(time.time()),int(time.time())))
        g=lambda text:{'schema_version':2,'nodes':[{'id':'t','type':'manual_trigger','config':{}},{'id':'s','type':'send_message','config':{'text':text}},
                                                    {'id':'w','type':'wait_for_reply','config':{'timeout_seconds':600}}],
                       'edges':[{'source':'t','target':'s'},{'source':'s','target':'w'}]}
        with TestClient(app) as client:
            client.headers['Origin']='http://localhost:8000'
            client.post('/api/auth/login',json={'email':address,'password':self.password});client.headers['X-CSRF-Token']=client.get('/api/me').json()['csrf']
            flows=[]
            for name in ('A','B'):
                flow=client.post('/api/v2/workflows/graph',json={'name':name,'graph':g(name)}).json()['id']
                client.post(f'/api/v2/workflows/{flow}/graph/publish',json={'revision':1}).raise_for_status()
                flows.append(flow)
            for n,flow in enumerate(flows):
                for _ in range(2):   # the same idempotency key twice starts one run
                    client.post(f'/api/v2/workflows/{flow}/graph/run?ticket_id={ticket}',json={},headers={'Idempotency-Key':'pg-graph-run-%010d'%n}).raise_for_status()
        with ThreadPoolExecutor(4) as pool:
            for _ in range(6):
                list(pool.map(lambda _:graph_runtime.process_graph(),range(4)))
        with transaction() as db:
            runs=rows(db,'SELECT state,error,reply_owner FROM workflow_runs WHERE tenant_id=? ORDER BY state',(tenant,))
            sent=db.execute("SELECT count(*) FROM service_messages WHERE ticket_id=? AND direction='out'",(ticket,)).fetchone()[0]
        self.assertEqual(len(runs),2)
        self.assertEqual(sorted(r['state'] for r in runs),['failed','waiting'])
        self.assertEqual(sent,1)
        with transaction() as db:
            self.assertTrue(flow_runtime.on_inbound(db,tenant,ticket,uid(),'reply',False))

    def test_saas_quota_concurrent_and_grant_tenant_fk(self):
        from labbily.saas import consume_message
        from fastapi import HTTPException
        from labbily.db import one
        import psycopg
        plan=uid();aid=uid()
        with transaction() as db:
            db.execute('INSERT INTO service_plans VALUES(?,?,?,?,?,1,?)',(plan,'PG sandbox','SAR',0,1,now()))
            db.execute('INSERT INTO service_subscriptions VALUES(?,?,?,?,?)',(self.b,plan,json.dumps({'message_limit':1}),'trial',now()))
            db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,created_at) VALUES(?,?,?,?,?,?,?)',(aid,self.a,'whatsapp',uid(),'PG lifecycle','v26.0',now()))
        def reserve(_):
            try:
                with transaction() as db:consume_message(db,self.b)
                return 200
            except HTTPException as error:return error.status_code
        with ThreadPoolExecutor(2) as pool:self.assertEqual(sorted(pool.map(reserve,range(2))),[200,429])
        with self.assertRaises(psycopg.errors.ForeignKeyViolation):
            with transaction() as db:db.execute('INSERT INTO meta_grants VALUES(?,?,?,?,NULL,?)',(aid,self.b,'123','hash','unchecked'))

    def test_rate_limit_is_atomic_under_concurrency(self):
        from labbily.security import limit
        from fastapi import HTTPException
        key='pg-rate-'+uid()
        def attempt(_):
            try:
                with transaction() as db:limit(db,key,5,600)
                return 200
            except HTTPException as error:return error.status_code
        with ThreadPoolExecutor(8) as pool:results=list(pool.map(attempt,range(20)))
        self.assertEqual(results.count(200),5);self.assertEqual(results.count(429),15)
        with transaction() as db:self.assertEqual(db.execute('SELECT count FROM rate_limits WHERE key=?',(key,)).fetchone()[0],5)

@unittest.skipUnless(TEST_URL,'Needs disposable PostgreSQL LABBILY_TEST_DATABASE_URL')
class PostgreSQLCompletion(unittest.TestCase):
    def setUp(self):
        from cryptography.fernet import Fernet
        self.old=dict(os.environ);os.environ.update(DATABASE_URL=TEST_URL,LABBILY_ENV='development',LABBILY_ORIGIN='http://localhost:8000',LABBILY_TOKEN_ENCRYPTION_KEY=Fernet.generate_key().decode(),LABBILY_EMAIL_MODE='local')
        initialize();self.tid=uid();self.user=uid()
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(self.tid,'Completion PG',now()))
            create_account(db, *(self.user,self.tid,uid()+'@example.test','Admin',hash_password('postgres-completion-password'),'admin',now()))
    def tearDown(self):os.environ.clear();os.environ.update(self.old)
    def test_migration_is_repeatable_and_fk_rejects_cross_tenant_records(self):
        import psycopg
        initialize()
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM schema_migrations WHERE version=10').fetchone()[0],1)
            aid=uid();db.execute('INSERT INTO meta_data_connections(id,tenant_id,kind,provider_id,label,api_version,ciphertext,app_id,subject_hash,scopes) VALUES(?,?,?,?,?,?,?,?,?,?)',(aid,self.tid,'catalogs',uid(),'Catalog','v26.0','encrypted','123','subject','[]'))
        with self.assertRaises(psycopg.errors.ForeignKeyViolation):
            with transaction() as db:db.execute('INSERT INTO meta_data_records VALUES(?,?,?,?,?,?)',(aid,uid(),'1','products','encrypted',1))
    def test_concurrent_seat_and_api_reservations(self):
        from fastapi import HTTPException
        from labbily.entitlements import capacity,consume_api
        with transaction() as db:
            plan=uid();db.execute('INSERT INTO service_plans VALUES(?,?,?,?,?,1,?)',(plan,'Concurrent','SAR',0,10,now()))
            db.execute('INSERT INTO service_subscriptions VALUES(?,?,?,?,?)',(self.tid,plan,json.dumps({'message_limit':10,'limits':{'seats':2,'api_requests':1}}),'trial',now()))
        def seat(_):
            try:
                with transaction() as db:
                    capacity(db,self.tid,'seat')
                    create_account(db, *(uid(),self.tid,uid()+'@example.test','Seat','not-login','reader',now()))
                return 200
            except HTTPException as e:return e.status_code
        with ThreadPoolExecutor(4) as pool:self.assertEqual(sorted(pool.map(seat,range(4))),[200,409,409,409])
        def reserve(_):
            try:
                with transaction() as db:consume_api(db,self.tid)
                return 200
            except HTTPException as e:return e.status_code
        with ThreadPoolExecutor(4) as pool:self.assertEqual(sorted(pool.map(reserve,range(4))),[200,429,429,429])
    def test_literal_percent_and_bound_parameters(self):
        with transaction() as db:
            row=db.execute("SELECT ? AS arg, 'stage%' AS pattern, 7 % 3 AS remainder",('50%',)).fetchone()
            self.assertEqual((row['arg'],row['pattern'],row['remainder']),('50%','stage%',1))
            self.assertEqual(db.execute("SELECT 'restore:%'").fetchone()[0],'restore:%')
        from scripts.deletion_ledger import export_ledger
        self.assertEqual(export_ledger()['format'],'labbily-erasure-ledger-v1')

    def test_email_verification_single_use_under_concurrency(self):
        from labbily.email_verification import enqueue
        from labbily.service_oauth import cipher
        from labbily.db import one
        with transaction() as db:
            db.execute('UPDATE users SET active=0 WHERE id=?',(self.user,))
            db.execute("INSERT INTO service_registrations VALUES(?,?,'pending','sandbox-v1','',?)",(self.tid,self.user,now()))
            enqueue(db,self.user)
            token=json.loads(cipher().decrypt(one(db,'SELECT ciphertext FROM email_jobs WHERE user_id=?',(self.user,))['ciphertext'].encode()))['url'].split('#')[1]
        def verify(_):
            with TestClient(app) as client:return client.post('/api/auth/verification/complete',json={'token':token},headers={'Origin':'http://localhost:8000'}).status_code
        with ThreadPoolExecutor(4) as pool:self.assertEqual(sorted(pool.map(verify,range(4))),[200,409,409,409])
    def test_invitation_accept_is_single_use_under_concurrency(self):
        import secrets as _secrets
        from labbily.security import digest
        from labbily.db import one
        from time import time
        token=_secrets.token_urlsafe(32);address='invite-'+uid()+'@example.test'
        with transaction() as db:
            inviter=self.user
            db.execute("INSERT INTO workspace_invitations(id,tenant_id,email,role,token_hash,invited_by,expires_at,created_at,updated_at) VALUES(?,?,?,'sales',?,?,?,?,?)",
                       (uid(),self.tid,address,digest(token),inviter,int(time())+600,int(time()),int(time())))
        def accept(index):
            with TestClient(app) as client:
                return client.post('/api/auth/invitations/accept',json={'token':token,'name':'Racer '+str(index),'password':'invited-postgres-password'},headers={'Origin':'http://localhost:8000'}).status_code
        with ThreadPoolExecutor(4) as pool:self.assertEqual(sorted(pool.map(accept,range(4))),[200,404,404,404])
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM users WHERE email=?',(address,)).fetchone()[0],1)
            self.assertEqual(one(db,'SELECT status FROM workspace_invitations WHERE email=?',(address,))['status'],'accepted')
    def test_concurrent_invitations_from_two_organizations_share_one_identity(self):
        import secrets as _secrets
        from time import time
        from labbily.security import digest
        other=uid();address='multi-'+uid()+'@example.test';tokens=[]
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(other,'Second org',now()))
            for tenant in (self.tid,other):
                token=_secrets.token_urlsafe(32);tokens.append(token)
                db.execute("INSERT INTO workspace_invitations(id,tenant_id,email,role,token_hash,invited_by,expires_at,created_at,updated_at) VALUES(?,?,?,'sales',?,?,?,?,?)",
                           (uid(),tenant,address,digest(token),self.user,int(time())+600,int(time()),int(time())))
        def accept(token):
            with TestClient(app) as client:
                return client.post('/api/auth/invitations/accept',json={'token':token,'name':'Multi','password':'invited-postgres-password'},headers={'Origin':'http://localhost:8000'}).status_code
        with ThreadPoolExecutor(2) as pool:results=sorted(pool.map(accept,tokens))
        with transaction() as db:
            identities=db.execute('SELECT count(*) FROM identities WHERE email=?',(address,)).fetchone()[0]
            members=db.execute('SELECT count(*) FROM users WHERE email=?',(address,)).fetchone()[0]
        # Either both joined one identity, or the racer lost cleanly with no orphan rows.
        self.assertEqual(identities,1)
        self.assertEqual(members,results.count(200))
        self.assertIn(results,[[200,200],[200,409]])
    def test_team_routing_capacity_and_reset_under_concurrency(self):
        import secrets as _secrets
        from time import time
        from labbily.access_policy import route_to_team
        from labbily.db import one
        from labbily.security import digest
        aid,team=uid(),uid();members=[uid(),uid()];tickets=[]
        with transaction() as db:
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,'messenger',?,'Routing','v26.0','verified',?)",(aid,self.tid,uid(),now()))
            db.execute("INSERT INTO workspace_teams(id,tenant_id,name,routing) VALUES(?,?,?,'round_robin')",(team,self.tid,'routing-'+team))
            for member in members:
                create_account(db, *(member,self.tid,member+'@example.test','Member','not-login','sales',now()))
                db.execute('INSERT INTO workspace_team_members(team_id,user_id) VALUES(?,?)',(team,member))
            for _ in range(4):
                identity,ticket=uid(),uid();tickets.append(ticket)
                db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)',(identity,self.tid,aid,uid(),'C',now()))
                db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,category,team,source,last_customer_at,created_at,updated_at) VALUES(?,?,?,'general','x','messenger',0,0,0)",(ticket,self.tid,identity))
        def route(ticket):
            with transaction() as db:
                owner=route_to_team(db,self.tid,one(db,'SELECT * FROM workspace_teams WHERE id=?',(team,)),aid,1)
                db.execute('UPDATE service_tickets SET assignee_id=? WHERE id=?',(owner,ticket))
                return owner
        with ThreadPoolExecutor(4) as pool:owners=list(pool.map(route,tickets))
        # Capacity 1 per member: exactly one ticket each, the rest stay unassigned.
        self.assertEqual(sorted(o for o in owners if o),sorted(members));self.assertEqual(owners.count(None),2)
        from labbily.access_policy import ticket_scope,can_use_account
        from labbily.db import rows
        manager=uid()
        with transaction() as db:
            create_account(db, *(manager,self.tid,manager+'@example.test','Lead','not-login','supervisor',now()))
            db.execute("INSERT INTO workspace_channel_grants(id,tenant_id,account_id,subject_type,subject_id,created_at) VALUES(?,?,?,'team',?,0)",(uid(),self.tid,aid,team))
            db.execute('UPDATE service_accounts SET grants_restricted=1 WHERE id=?',(aid,))
            base_sql='SELECT t.id FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id JOIN service_accounts a ON a.id=i.account_id WHERE t.tenant_id=? AND a.id=?'
            sql,args=ticket_scope({'id':manager,'role':'supervisor','tenant_id':self.tid})
            self.assertEqual(rows(db,base_sql+sql,(self.tid,aid,*args)),[])
            self.assertTrue(can_use_account(db,members[0],'sales',aid));self.assertFalse(can_use_account(db,manager,'supervisor',aid))
            db.execute('INSERT INTO workspace_team_members(team_id,user_id) VALUES(?,?)',(team,manager))
            db.execute('UPDATE workspace_teams SET manager_id=? WHERE id=?',(manager,team))
            visible={r['id'] for r in rows(db,base_sql+sql,(self.tid,aid,*args))}
            self.assertEqual(visible,{t for t,o in zip(tickets,owners) if o})
        token=_secrets.token_urlsafe(32)
        with transaction() as db:
            db.execute('UPDATE users SET active=1 WHERE id=?',(self.user,))
            db.execute('INSERT INTO password_resets VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at',(self.user,digest(token),int(time())+600,int(time())))
        def reset(index):
            with TestClient(app) as client:
                return client.post('/api/auth/password-reset/complete',json={'token':token,'password':'concurrent-reset-password-'+str(index)},headers={'Origin':'http://localhost:8000'}).status_code
        with ThreadPoolExecutor(4) as pool:self.assertEqual(sorted(pool.map(reset,range(4))),[200,409,409,409])
    def test_lead_dedup_and_exclusive_worker(self):
        from labbily import meta_data
        from labbily.db import one
        from labbily.service_oauth import cipher
        from unittest.mock import patch
        import time
        aid=uid();pageid=str(int(uuid4().hex[:10],16));leadid='123456';credential=cipher().encrypt(b'pg-only-token').decode()
        with transaction() as db:db.execute('INSERT INTO meta_data_connections(id,tenant_id,kind,provider_id,label,api_version,ciphertext,app_id,subject_hash,scopes) VALUES(?,?,?,?,?,?,?,?,?,?)',(aid,self.tid,'leads',pageid,'Page','v26.0',credential,'123','subject','[]'))
        payload={'object':'page','entry':[{'id':pageid,'changes':[{'field':'leadgen','value':{'page_id':pageid,'leadgen_id':leadid}}]}]}
        with ThreadPoolExecutor(4) as pool:list(pool.map(lambda _:meta_data.ingest_leads(payload),range(4)))
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM meta_lead_events WHERE connection_id=?',(aid,)).fetchone()[0],1)
            account=one(db,'SELECT * FROM meta_data_connections WHERE id=?',(aid,))
        def fetch(*args,**kwargs):time.sleep(.1);return {'id':leadid,'field_data':[]}
        with patch('labbily.meta_data.connection',return_value=(account,'pg-only-token')),patch('labbily.meta_data.graph',side_effect=fetch) as graph:
            with ThreadPoolExecutor(2) as pool:list(pool.map(lambda _:meta_data.process_lead(),range(2)))
            graph.assert_called_once()
        with transaction() as db:self.assertEqual(db.execute('SELECT count(*) FROM meta_data_records WHERE connection_id=?',(aid,)).fetchone()[0],1)
    def test_complete_erasure_with_all_completion_foreign_keys(self):
        from labbily import privacy,email_verification
        from labbily.db import one
        aid=uid()
        with transaction() as db:
            email_verification.enqueue(db,self.user)
            db.execute('INSERT INTO meta_data_connections(id,tenant_id,kind,provider_id,label,api_version,ciphertext,app_id,subject_hash,scopes) VALUES(?,?,?,?,?,?,?,?,?,?)',(aid,self.tid,'catalogs',uid(),'Catalog','v26.0','','123','subject','[]'))
            db.execute('INSERT INTO meta_data_records VALUES(?,?,?,?,?,?)',(aid,self.tid,'item','products','ciphertext',1))
            db.execute('INSERT INTO meta_lead_events(id,connection_id,tenant_id,lead_id) VALUES(?,?,?,?)',(uid(),aid,self.tid,'lead'))
            db.execute('INSERT INTO meta_data_sessions(state_hash,tenant_id,user_id,session_hash,kind,app_id,config_id,api_version,expires_at) VALUES(?,?,?,?,?,?,?,?,?)',(uid(),self.tid,self.user,'hash','catalogs','123','456','v26.0',1))
            job=privacy.queue(db,self.tid,self.user,'tenant')
        with ThreadPoolExecutor(2) as pool:list(pool.map(lambda _:privacy.process_deletion(),range(2)))
        with transaction() as db:
            self.assertIsNone(one(db,'SELECT id FROM tenants WHERE id=?',(self.tid,)))
            self.assertEqual(one(db,'SELECT state FROM deletion_jobs WHERE id=?',(job,))['state'],'completed')
            self.assertIsNone(one(db,'SELECT id FROM users WHERE id=?',(self.user,)))
    def test_page_ownership_is_atomic_across_messenger_and_leads(self):
        from fastapi import HTTPException
        from labbily.entitlements import page_ownership
        page_id=str(int(uuid4().hex[:10],16));other=uid()
        with transaction() as db:db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(other,'Other PG',now()))
        def connect(kind):
            tid=self.tid if kind=='messenger' else other
            try:
                with transaction() as db:
                    page_ownership(db,tid,page_id)
                    if kind=='messenger':db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,created_at) VALUES(?,?,'messenger',?,'Page','v26.0',?)",(uid(),tid,page_id,now()))
                    else:db.execute("INSERT INTO meta_data_connections(id,tenant_id,kind,provider_id,label,api_version,ciphertext,app_id,subject_hash,scopes) VALUES(?,?,'leads',?,'Page','v26.0','','123','subject','[]')",(uid(),tid,page_id))
                return 200
            except HTTPException as e:return e.status_code
        with ThreadPoolExecutor(2) as pool:self.assertEqual(sorted(pool.map(connect,['messenger','leads'])),[200,409])

    def test_workflow_concurrent_trigger_claim_and_durable_wait(self):
        from labbily.flow_runtime import process_flow,trigger
        from labbily.db import one
        aid,identity,ticket,flow=[uid() for _ in range(4)]
        steps=json.dumps([{'action':'wait','value':'1'},{'action':'assign','value':'support'}])
        with transaction() as db:
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,created_at) VALUES(?,?,'whatsapp',?,'QA','v27.0',?)",(aid,self.tid,uid(),now()))
            db.execute("INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,'QA',?)",(identity,self.tid,aid,uid(),now()))
            db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at) VALUES(?,?,?,1,1)",(ticket,self.tid,identity))
            db.execute("INSERT INTO workspace_flows(id,tenant_id,name,trigger_type,draft,published,active_trigger,published_revision) VALUES(?,?,'QA','manual',?,?,'manual',1)",(flow,self.tid,steps,steps))
        def start(_):
            with transaction() as db:return trigger(db,self.tid,ticket,'manual','same-event',flow)
        with ThreadPoolExecutor(4) as pool:
            self.assertEqual(len(set(pool.map(start,range(4)))),1)
            self.assertEqual(sum(pool.map(lambda _:process_flow(),range(4))),1)
        with transaction() as db:
            run=one(db,'SELECT * FROM workspace_flow_runs WHERE flow_id=?',(flow,))
            self.assertEqual((run['position'],run['state']),(1,'queued'))
            db.execute('UPDATE workspace_flow_runs SET due_at=0 WHERE id=?',(run['id'],))
        with ThreadPoolExecutor(4) as pool:self.assertEqual(sum(pool.map(lambda _:process_flow(),range(4))),1)
        with transaction() as db:
            run=one(db,'SELECT * FROM workspace_flow_runs WHERE flow_id=?',(flow,))
            self.assertEqual(run['state'],'done')
            self.assertEqual([item['step'] for item in json.loads(run['trace'])],[1,2])

    def test_provider_member_updates_preserve_an_active_admin_under_concurrency(self):
        from fastapi import HTTPException
        from labbily.db import one
        from labbily.provider_console import update_workspace_member
        from labbily.service_health import platform_queue_counts

        second=uid()
        with transaction() as db:
            create_account(db, *(second,self.tid,uid()+'@example.test','Second admin','unused','admin',now()))
            existing=one(db,"SELECT id FROM users WHERE role='provider'")
            provider_id=existing['id'] if existing else uid()
            if not existing:
                create_account(db, *(provider_id,None,uid()+'@example.test','Provider fixture','unused','provider',now()))
        def disable(member):
            try:
                update_workspace_member(self.tid,member,{'role':'reader','active':False},
                                        {'id':provider_id,'role':'provider','tenant_id':None})
                return 200
            except HTTPException as error:
                return error.status_code
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(disable,[self.user,second])),[200,409])
        with transaction() as db:
            count=one(db,"SELECT count(*) AS total FROM users WHERE tenant_id=? AND role='admin' AND active=1",(self.tid,))
            self.assertEqual(count['total'],1)
            self.assertIn('workflows',platform_queue_counts(db))


@unittest.skipUnless(TEST_URL,'Needs disposable PostgreSQL LABBILY_TEST_DATABASE_URL')
class PostgreSQLRefinement(unittest.TestCase):
    """P9-R5 and P9-R7 SQL on PostgreSQL: task series idempotency and the WhatsApp widget counters and CRM dedupe."""
    setUpClass = classmethod(PostgreSQLAcceptance.setUpClass.__func__)
    tearDownClass = classmethod(PostgreSQLAcceptance.tearDownClass.__func__)
    def client(self):
        c = TestClient(app); c.headers['Origin'] = 'http://localhost:8000'
        self.assertEqual(c.post('/api/auth/login', json={'email':self.email_a,'password':self.password}).status_code, 200)
        c.headers['X-CSRF-Token'] = c.get('/api/me').json()['csrf']
        return c

    def test_task_series_generation_is_idempotent(self):
        from labbily import task_engine
        c = self.client()
        r = c.post('/api/tasks', json={'title':'Weekly review '+uid(),'due_at':'2027-01-04T09:00:00Z','kind':'meeting',
                                        'recurrence':{'freq':'weekly','interval':1,'weekdays':[0],'end':{'type':'count','count':4}}})
        self.assertEqual(r.status_code, 200, r.text)
        with transaction() as db:
            series = one(db, 'SELECT series_id FROM task_details WHERE task_id=?', (r.json()['id'],))['series_id']
            before = one(db, 'SELECT COUNT(*) n FROM task_details WHERE series_id=?', (series,))['n']
            db.execute("UPDATE task_series SET generated_until='0' WHERE id=?", (series,))
        with transaction() as db:
            row = one(db, 'SELECT * FROM task_series WHERE id=?', (series,))
            task_engine.generate(db, row, task_engine.horizon(base=row['starts_at']))
            self.assertEqual(one(db, 'SELECT COUNT(*) n FROM task_details WHERE series_id=?', (series,))['n'], before)
        self.assertEqual(before, 4)

    def test_wa_widget_counters_and_contact_dedupe(self):
        c = self.client()
        site = 'https://shop-'+uid()[:8]+'.example.com'
        w = c.post('/api/v2/wa-widgets', json={'label':'PG','origins':[site],'config':{'buttons':[{'id':'sales','number':'+966500000009','message':{'en':'Hi {{page_link}}'}}]}})
        self.assertEqual(w.status_code, 201, w.text)
        key, public = w.json()['public_key'], TestClient(app)
        headers = {'Origin':site,'Content-Type':'application/json'}
        number = '+9665' + str(int(uid().replace('-','')[:8], 16) % 10**8).zfill(8)
        for _ in range(2):
            self.assertEqual(public.post(f'/api/public/wa-widget/{key}/events', json={'event':'open'}, headers=headers).status_code, 202)
            lead = public.post(f'/api/public/wa-widget/{key}/leads', json={'button':'sales','phone':number,'consent':True,'page':site+'/p?q=1','language':'en'}, headers=headers)
            self.assertEqual(lead.status_code, 201, lead.text)
        stats = c.get('/api/v2/wa-widgets/%s/stats' % w.json()['id']).json()
        self.assertEqual(stats['totals'], {'open':2,'phone':2,'redirect':2,'contact':1})
        self.assertEqual(c.get('/api/v2/wa-widgets').json()['widgets'][-1]['stats']['phone'], 2)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT COUNT(*) n FROM contacts WHERE tenant_id=? AND phone=?', (self.a, number))['n'], 1)

    def test_lead_form_concurrent_deliveries_make_one_contact_and_one_workflow_event(self):
        c = self.client()
        site = 'https://forms-'+uid()[:8]+'.example.com'
        made = c.post('/api/v2/lead-forms', json={'name':'PG '+uid()[:8]})
        self.assertEqual(made.status_code, 201, made.text)
        ident = made.json()['id']
        form = c.get('/api/v2/lead-forms/'+ident).json()
        config = {'settings':{'origins':[site]},'fields':[{'key':'phone','target':'phone','required':True},{'key':'name','target':'name'}]}
        self.assertEqual(c.put('/api/v2/lead-forms/'+ident, json={'name':form['name'],'step':5,'config':config,'revision':form['revision']}).status_code, 200)
        key = form['url'].rsplit('/', 1)[1]
        public, headers = TestClient(app), {'Origin':site}
        self.assertEqual(public.post('/api/public/lead-forms/'+key, json={'phone':'+966500000001','name':'S'}, headers=headers).status_code, 202)
        revision = c.get('/api/v2/lead-forms/'+ident).json()['revision']
        self.assertEqual(c.post('/api/v2/lead-forms/'+ident+'/activate', json={'revision':revision}).status_code, 200)
        number = '+9665' + str(int(uid().replace('-','')[:8], 16) % 10**8).zfill(8)
        bodies = [{'phone':number,'name':'Lead %d' % (i % 3)} for i in range(9)]
        with ThreadPoolExecutor(6) as pool:
            codes = sorted(pool.map(lambda b: public.post('/api/public/lead-forms/'+key, json=b, headers=headers).status_code, bodies))
        self.assertEqual(set(codes), {200, 201})
        self.assertEqual(codes.count(201), 3)     # three distinct payloads; repeats of each are duplicates
        with transaction() as db:
            contact = one(db, 'SELECT id FROM contacts WHERE tenant_id=? AND phone=?', (self.a, number))
            self.assertEqual(one(db, 'SELECT COUNT(*) n FROM contacts WHERE tenant_id=? AND phone=?', (self.a, number))['n'], 1)
            self.assertEqual(one(db, "SELECT COUNT(*) n FROM outbox_events WHERE event_type='contact.created' AND resource_id=?", (contact['id'],))['n'], 1)
            outcomes = [r['outcome'] for r in rows(db, 'SELECT outcome FROM lead_form_submissions WHERE form_id=?', (ident,))]
        self.assertEqual(sorted(outcomes).count('created'), 1)
        self.assertEqual(len(outcomes), 3)


@unittest.skipUnless(TEST_URL, 'Needs disposable PostgreSQL LABBILY_TEST_DATABASE_URL')
class PostgreSQLCalendarAndProfiles(unittest.TestCase):
    """R11 on PostgreSQL: one export per task under concurrent workers, private import, profile and routing queries."""

    @classmethod
    def setUpClass(cls):
        import time
        from cryptography.fernet import Fernet
        from labbily import google_calendar
        cls.old = dict(os.environ)
        os.environ.update(DATABASE_URL=TEST_URL, LABBILY_ENV='development', LABBILY_ORIGIN='http://localhost:8000',
                          GOOGLE_CALENDAR_CLIENT_ID='pg-client', GOOGLE_CALENDAR_CLIENT_SECRET='pg-client-value',
                          LABBILY_OAUTH_ORIGIN='https://staging.example.test', LABBILY_TOKEN_ENCRYPTION_KEY=Fernet.generate_key().decode())
        initialize()
        cls.tenant, cls.member, cls.connection = uid(), uid(), uid()
        clock = int(time.time())
        with transaction() as db:
            db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)', (cls.tenant, 'calendar-' + cls.tenant, now()))
            create_account(db, *(cls.member, cls.tenant, 'cal-' + cls.member + '@example.test', 'Calendar Member', hash_password('pg-calendar-password'), 'sales', now()))
            db.execute('INSERT INTO tenant_apps(tenant_id,app,enabled,updated_by,updated_at) VALUES(?,?,1,?,?)', (cls.tenant, 'google_calendar', cls.member, clock))
            db.execute("INSERT INTO calendar_connections(id,tenant_id,user_id,subject_hash,account_hint,calendar_id,ciphertext,scopes,status,next_sync_at,created_at,updated_at) "
                       "VALUES(?,?,?,?,?,'primary',?,?,'connected',?,?,?)",
                       (cls.connection, cls.tenant, cls.member, 'h-' + cls.member, 'c•••l@example.test',
                        google_calendar.seal({'refresh_token': 'r', 'access_token': 'a', 'access_expires': clock + 3600}),
                        google_calendar.EVENTS_SCOPE, clock + 86400, clock, clock))

    @classmethod
    def tearDownClass(cls):
        from labbily import google_calendar
        google_calendar.TRANSPORT = None
        os.environ.clear(); os.environ.update(cls.old)

    def test_export_is_claimed_once_by_concurrent_workers(self):
        import time
        import httpx
        from test_google_calendar import FakeGoogle
        from labbily import google_calendar
        fake = FakeGoogle()
        google_calendar.TRANSPORT = httpx.MockTransport(fake)
        task, link, clock = uid(), uid(), int(time.time())
        with transaction() as db:
            db.execute('INSERT INTO tasks(id,tenant_id,owner_id,title,due_at,created_at) VALUES(?,?,?,?,?,?)',
                       (task, self.tenant, self.member, 'PG export', '2030-01-02T09:00:00+00:00', now()))
            db.execute("INSERT INTO task_details(task_id,tenant_id,kind,body,duration_minutes) VALUES(?,?,'meeting','',30)", (task, self.tenant))
            db.execute("INSERT INTO calendar_links(id,tenant_id,connection_id,task_id,event_id,origin,op,state,version,next_attempt_at,created_at,updated_at) "
                       "VALUES(?,?,?,?,?,'labbily','upsert','pending',1,0,?,?)", (link, self.tenant, self.connection, task, 'lb' + link, clock, clock))
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(lambda _: google_calendar.process_calendar(), range(4)))
        posts = [c for c in fake.calls if c[0] == 'POST']
        self.assertEqual(len(posts), 1)
        with transaction() as db:
            row = one(db, 'SELECT state,etag,synced_version FROM calendar_links WHERE id=?', (link,))
        self.assertEqual((row['state'], row['synced_version']), ('synced', 1))

    def test_import_creates_private_tasks_and_profile_routing_queries_run(self):
        import httpx
        from test_google_calendar import FakeGoogle, at
        from labbily import google_calendar, member_profiles
        from labbily.access_policy import member_limit
        fake = FakeGoogle()
        fake.add(summary='PG imported', start={'dateTime': at(1)}, end={'dateTime': at(1, 1)})
        fake.add(summary='PG series', recurrence=['RRULE:FREQ=WEEKLY'], start={'dateTime': at(2)}, end={'dateTime': at(2, 1)})
        google_calendar.TRANSPORT = httpx.MockTransport(fake)
        with transaction() as db:
            db.execute('UPDATE calendar_connections SET import_enabled=1,next_sync_at=0 WHERE id=?', (self.connection,))
        for _ in range(10):
            if not google_calendar.process_calendar():
                break
        with transaction() as db:
            imported = rows(db, "SELECT t.title,t.visibility,l.state FROM calendar_links l JOIN tasks t ON t.id=l.task_id WHERE l.connection_id=? AND l.origin='google'", (self.connection,))
            series = one(db, "SELECT count(*) n FROM calendar_links WHERE connection_id=? AND state='read_only'", (self.connection,))['n']
            member = one(db, 'SELECT * FROM users WHERE id=?', (self.member,))
            view = member_profiles.profile(db, self.tenant, member, member)
            db.execute('UPDATE users SET conversation_limit=2,accepting=0 WHERE id=?', (self.member,))
            paused = one(db, 'SELECT count(*) n FROM users WHERE tenant_id=? AND accepting=1', (self.tenant,))['n']
        self.assertEqual([(r['title'], r['visibility'], r['state']) for r in imported], [('PG imported', 'private', 'synced')])
        self.assertEqual(series, 1)
        self.assertTrue(view['calendar']['connected'])
        self.assertEqual(view['calendar']['account'], 'c•••l@example.test')
        self.assertEqual(paused, 0)
        self.assertEqual(member_limit({'conversation_limit': 2}, 5), 2)
