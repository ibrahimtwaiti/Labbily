import time
import unittest
from unittest.mock import patch
import httpx
import test_acceptance as baseline
from labbily import flow_runtime as flows, service
from labbily.db import now, transaction


class FocusedWorkspace(unittest.TestCase):
    setUp=baseline.Acceptance.setUp
    tearDown=baseline.Acceptance.tearDown
    login=baseline.Acceptance.login

    def test_directory_import_history_isolation_and_legacy_contacts(self):
        self.login()
        path='/api/v2/crm'
        csv='name,phone,tags\nSame Name,+966510000001,one\nSame Name,+966510000002,two'
        self.client.post(path+'/import',json={'csv_text':csv}).raise_for_status()
        self.assertEqual(self.client.get('/api/contacts').json(),[])
        self.assertEqual(self.client.post(path+'/import',json={'csv_text':csv,'apply':True}).json()['added'],2)
        self.assertEqual(self.client.post(path+'/import',json={'csv_text':csv,'apply':True}).json()['skipped'],2)
        bad=csv+'\nBad,invalid,tag'
        self.assertEqual(self.client.post(path+'/import',json={'csv_text':bad,'apply':True}).status_code,422)
        page=self.client.get(path+'/contacts',params={'limit':1}).json()
        next_page=self.client.get(path+'/contacts',params={'before':page['next'],'limit':1}).json()
        self.assertNotEqual(page['items'][0]['id'],next_page['items'][0]['id'])
        contact=page['items'][0];self.assertEqual(contact['stage'],'new');self.assertFalse(contact['marketing_consent'])
        stage=self.client.post(path+'/stages',json={'name':'VIP'}).json()['id']
        url=path+'/contacts/'+contact['id']
        payload={'revision':0,'email':'qa@example.test','stage':stage,'tags':'premium'}
        self.client.put(url,json=payload).raise_for_status()
        self.assertEqual(self.client.put(url,json=payload).status_code,409)
        self.assertEqual(self.client.get(url+'/history').json()[0]['stage'],stage)
        self.assertEqual(len(self.client.get(path+'/contacts',params={'q':'QA@','stage':stage,'consent':'no'}).json()['items']),1)
        self.client.post(path+'/segments',json={'name':'VIP','filters':{'stage':stage}}).raise_for_status()
        self.login('admin-b')
        self.assertEqual(self.client.get(url+'/history').status_code,404)
        self.assertEqual(self.client.get(path+'/settings').json(),{'segments':[],'stages':[]})
        self.login('sales-a')
        self.assertEqual(self.client.post(path+'/import',json={'csv_text':csv,'apply':True}).status_code,403)

    def seed_tickets(self):
        self.login()
        with transaction() as db:
            db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES('acc','a','whatsapp','wa','WA','v27.0','verified',?)",(now(),))
            db.execute("INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES('person','a','acc','123','Test',?)",(now(),))
            for ident,owner in [('t1',None),('t2','admin-a'),('t3','sales-a')]:
                db.execute("INSERT INTO service_tickets(id,tenant_id,identity_id,assignee_id,last_customer_at,created_at,updated_at) VALUES(?,'a','person',?,?,10,10)",(ident,owner,int(time.time())))

    def test_ticket_cursor_ties_filters_and_assignment(self):
        self.seed_tickets()
        endpoint='/api/v2/tickets'
        self.assertEqual([t['id'] for t in self.client.get(endpoint,params={'limit':1}).json()],['t3'])
        self.assertEqual([t['id'] for t in self.client.get(endpoint,params={'before':'10|t3','limit':1}).json()],['t2'])
        self.assertEqual(self.client.get(endpoint,params={'scope':'mine','team':'support'}).json()[0]['id'],'t2')
        self.assertEqual(self.client.get(endpoint,params={'order':'oldest'}).json()[0]['id'],'t1')
        self.login('sales-a')
        self.assertEqual(self.client.get(endpoint,params={'scope':'unassigned'}).json(),[])
        self.assertEqual(self.client.get(endpoint,params={'scope':'mine'}).json()[0]['id'],'t3')
        self.login('admin-b')
        self.assertEqual(self.client.get(endpoint).json(),[])

    def test_inbox_channel_filter_and_saved_view_scope(self):
        self.seed_tickets()
        endpoint='/api/v2/tickets'
        self.assertEqual(len(self.client.get(endpoint,params={'channel':'whatsapp'}).json()),3)
        self.assertEqual(self.client.get(endpoint,params={'channel':'instagram'}).json(),[])
        views='/api/v2/inbox-views'
        old=self.client.post(views,json={'name':'Old filters','criteria':{'scope':'mine'}})
        self.assertEqual(old.status_code,201)
        saved=self.client.post(views,json={'name':'WhatsApp','criteria':{'channel':'whatsapp'}})
        self.assertEqual(saved.status_code,201)
        self.assertEqual([v['criteria']['channel'] for v in self.client.get(views).json()],['','whatsapp'])
        self.assertEqual(self.client.post(views,json={'name':'Unknown','criteria':{'channel':'unknown'}}).status_code,422)
        self.login('sales-a')
        self.assertEqual(self.client.get(views).json(),[])
        self.assertEqual([t['id'] for t in self.client.get(endpoint,params={'channel':'whatsapp'}).json()],['t3'])
        self.login('admin-b')
        self.assertEqual(self.client.get(views).json(),[])
        self.assertEqual(self.client.request('DELETE',views+'/'+saved.json()['id'],json={}).status_code,200)
        self.assertEqual(self.client.get(endpoint+'/t3').status_code,404)
        self.login()
        self.assertIn(saved.json()['id'],[view['id'] for view in self.client.get(views).json()])

    def test_contact_conversation_history_follows_inbox_assignment(self):
        self.seed_tickets()
        contact=self.client.post('/api/contacts',json={'name':'Linked customer','phone':'+966510000001'}).json()['id']
        with transaction() as db:
            db.execute("UPDATE service_identities SET customer_id=? WHERE id='person'",(contact,))
        path=f'/api/v2/crm/contacts/{contact}/conversations'
        history=self.client.get(path).json()
        self.assertEqual([row['id'] for row in history],['t3','t2','t1'])
        self.assertIsNotNone(history[0]['assignee'])
        self.login('sales-a')
        self.assertEqual([row['id'] for row in self.client.get(path).json()],['t3'])
        self.login('admin-b')
        self.assertEqual(self.client.get(path).status_code,404)

    def publish(self, steps, trigger='manual'):
        path='/api/v2/workflows'
        r=self.client.post(path,json={'name':'QA','trigger':trigger,'steps':steps});r.raise_for_status()
        base=path+'/'+r.json()['id']
        self.assertEqual(self.client.post(base+'/publish',json={'revision':1}).status_code,409)
        self.client.post(base+'/simulate',json={'revision':1}).raise_for_status()
        self.client.post(base+'/publish',json={'revision':1}).raise_for_status()
        return base

    def test_workflow_version_idempotency_resume_pause_and_tenant_boundary(self):
        self.seed_tickets()
        steps=[{'action':'condition','field':'channel','value':'whatsapp','otherwise':4},{'action':'wait','value':'2'},{'action':'assign','value':'support'}]
        base=self.publish(steps)
        self.assertEqual(self.client.post(base+'/simulate',json={'revision':1,'channel':'instagram'}).json()['trace'],[{'step':1,'action':'condition'}])
        headers={'Idempotency-Key':'manual-key-0000001'}
        url=base+'/tickets/t1'
        first=self.client.post(url,headers=headers,json={}).json()
        self.assertEqual(first,self.client.post(url,headers=headers,json={}).json())
        self.assertTrue(flows.process_flow());self.assertTrue(flows.process_flow());self.assertFalse(flows.process_flow())
        with transaction() as db:db.execute("UPDATE workspace_flow_runs SET due_at=0")
        self.assertTrue(flows.process_flow())
        self.assertEqual(self.client.get(base).json()['runs'][0]['state'],'done')
        self.client.post(base+'/pause',json={'revision':1}).raise_for_status()
        self.assertEqual(self.client.post(url,headers=headers,json={}).status_code,409)
        self.login('admin-b');self.assertEqual(self.client.get(base).status_code,404)
        self.login('sales-a');self.assertEqual(self.client.get(base).status_code,403)

    def test_question_waits_for_reply_and_handover_blocks_dispatch(self):
        self.seed_tickets()
        base=self.publish([{'action':'question','value':'Which service?'},{'action':'message','value':'Thanks!'}])
        self.client.post(base+'/tickets/t1',json={},headers={'Idempotency-Key':'question-test-0000001'}).raise_for_status()
        with patch.object(service,'token',return_value='test'),patch.object(service,'provider_request',return_value=httpx.Response(200,json={'messages':[{'id':'wa-test'}]})) as provider:
            self.assertTrue(flows.process_flow());self.assertTrue(service.send_outbox())
            self.assertEqual(self.client.get(base).json()['runs'][0]['state'],'answer')
            with transaction() as db:flows.on_inbound(db,'a','t1','reply','Support',False)
            self.assertTrue(flows.process_flow())
            with transaction() as db:flows.on_inbound(db,'a','t1','help','موظف',False)
            self.assertTrue(service.send_outbox());self.assertEqual(provider.call_count,1)
        self.assertEqual(self.client.get(base).json()['runs'][0]['state'],'stopped')
        with transaction() as db:
            self.assertIsNone(db.execute("SELECT first_human_at FROM service_tickets WHERE id='t1'").fetchone()[0])

    def test_provider_channel_pause_and_contact_block(self):
        self.seed_tickets()
        self.login('provider')
        self.client.patch('/api/admin/workspaces/a/integrations/acc',json={'api_version':'v27.0','label':'WA','ai_paused':True}).raise_for_status()
        self.login()
        self.assertEqual(self.client.get('/api/v2/tickets/t1/copilot').json(),[])
        r=self.client.post('/api/v2/tickets/t1/copilot',json={'agent_id':'any','operation':'draft','text':'hi'})
        self.assertEqual(r.json()['detail'],'channel_ai_paused')
        c=self.client.post('/api/contacts',json={'name':'QA','phone':'+966511111111'}).json()['id']
        with transaction() as db:db.execute("UPDATE service_identities SET customer_id=? WHERE id='person'",(c,))
        path='/api/v2/crm/contacts/'+c
        data={'stage':'customer','blocked':True,'revision':0}
        self.login('sales-a');self.assertEqual(self.client.put(path,json=data).status_code,403)
        self.login();self.client.put(path,json=data).raise_for_status()
        base=self.publish([{'action':'message','value':'Hello'}])
        self.client.post(base+'/tickets/t1',json={},headers={'Idempotency-Key':'test-block-request-0001'}).raise_for_status()
        with patch.object(service,'token',return_value='test'):
            self.assertTrue(flows.process_flow())
        self.assertEqual(self.client.get(base).json()['runs'][0]['detail'],'contact_messages_blocked')

    def test_contact_creation_template_runs_once_and_preserves_failed_contacts(self):
        self.login()
        base=self.publish([{'action':'condition','field':'source','value':'manual','otherwise':3},
                           {'action':'tag','value':'new-lead'}],'contact_created')
        endpoint='/api/contacts'
        self.client.post(endpoint,json={'name':'New lead','phone':'+966501111002'}).raise_for_status()
        self.assertEqual(self.client.get(endpoint).json()[0]['tags'],'new-lead')
        csv={'csv_text':'name,phone\nImported,+966501111003','apply':True}
        for _ in range(2):self.client.post('/api/v2/crm/import',json=csv).raise_for_status()
        runs=self.client.get(base).json()['runs']
        self.assertEqual(sorted(r['position'] for r in runs),[1,2])
        self.client.post(endpoint,json={'name':'Full tags','phone':'+966501111004','tags':'x'*400}).raise_for_status()
        self.assertTrue(any(r['state']=='failed' and r['detail']=='tag_limit' for r in self.client.get(base).json()['runs']))
        invalid=self.client.post('/api/v2/workflows',json={'name':'Invalid','trigger':'contact_created','steps':[{'action':'message','value':'test'}]})
        self.assertEqual(invalid.status_code,422)

    def test_task_calendar_team_and_campaign_state_are_isolated(self):
        self.login()
        task={'title':'Follow-up','owner_id':'sales-a','due_at':'2026-12-01T09:30:00+03:00','priority':'high'}
        ident=self.client.post('/api/tasks',json=task).json()['id']
        self.assertEqual(self.client.get('/api/tasks').json(),[])
        self.assertEqual(self.client.get('/api/tasks?scope=team').json()[0]['priority'],'high')
        self.assertEqual(self.client.post('/api/tasks',json={**task,'owner_id':'admin-b'}).status_code,422)
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/tasks?scope=team').status_code,403)
        self.client.patch('/api/tasks/'+ident,json={'status':'done','due_at':'2026-12-03T08:00:00Z'}).raise_for_status()
        self.assertEqual(self.client.get('/api/tasks').json()[0]['status'],'done')
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/tasks?scope=team').json(),[])
        self.assertEqual(self.client.patch('/api/tasks/'+ident,json={'priority':'low'}).status_code,404)
        url='/api/v2/campaigns'
        plan={'name':'Winter','channel':'whatsapp','body':'Welcome'}
        campaign=self.client.post(url,json=plan).json()['id']
        self.assertEqual(self.client.post(url,json=plan).status_code,409)
        edit={**plan,'revision':1,'state':'planned','planned_at':'2026-12-01T09:30:00+03:00'}
        self.client.put(url+'/'+campaign,json=edit).raise_for_status()
        self.assertEqual(self.client.put(url+'/'+campaign,json=edit).status_code,409)
        self.login()
        self.assertEqual(self.client.get(url).json()['items'],[])
        self.assertEqual(self.client.put(url+'/'+campaign,json=edit).status_code,404)

    def test_trigger_gate_branch_limits_and_isolated_effects(self):
        self.seed_tickets()
        path='/api/v2/workflows'
        data={'name':'Route','trigger':'manual','gate':{'match':'all','conditions':[
            {'field':'channel','value':'whatsapp'},{'field':'priority','value':'high'}]},
            'steps':[{'action':'condition','field':'language','value':'en','match':'any',
                      'conditions':[{'field':'team','value':'support'}],'otherwise':3},
                     {'action':'assign','value':'support'},{'action':'close','value':'complete'}]}
        flow=path+'/'+self.client.post(path,json=data).json()['id']
        self.assertFalse(self.client.post(flow+'/simulate',json={'revision':1}).json()['matched'])
        self.assertEqual(self.client.post(flow+'/publish',json={'revision':1}).status_code,409)
        result=self.client.post(flow+'/simulate',json={'revision':1,'priority':'high','team':'sales'}).json()
        self.assertEqual([x['action'] for x in result['trace']],['condition','close'])
        self.assertEqual([c['actual'] for c in result['effects'][0]['checks']],['ar','sales'])
        self.client.post(flow+'/publish',json={'revision':1}).raise_for_status()
        headers={'Idempotency-Key':'gate-test-00000001'}
        self.assertEqual(self.client.post(flow+'/tickets/t1',json={},headers=headers).json()['detail'],'trigger_conditions_unmatched')
        with transaction() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM workspace_flow_runs').fetchone()[0],0)
            db.execute("UPDATE service_tickets SET priority='high',team='sales' WHERE id='t1'")
        self.client.post(flow+'/tickets/t1',json={},headers=headers).raise_for_status()
        self.assertTrue(flows.process_flow());self.assertTrue(flows.process_flow())
        with transaction() as db:self.assertEqual(db.execute("SELECT status FROM service_tickets WHERE id='t1'").fetchone()[0],'closed')
        for invalid in ([{'action':'condition','field':'language','value':'en','otherwise':1}],
                        [{'action':'condition','field':'language','value':'en','otherwise':3}],
                        [{'action':'close','value':'done'},{'action':'wait','value':'1'}],
                        [{'action':'message','value':'{{not.available}}'}],
                        [{'action':'wait','value':'10081'}],[{'action':'wait','value':'1'}]*13):
            self.assertEqual(self.client.post(path,json={**data,'steps':invalid}).status_code,422)

    def test_rate_limited_question_and_uncertain_delivery(self):
        self.seed_tickets()
        base=self.publish([{'action':'question','value':'Hello {{customer.first_name}}'},{'action':'close','value':'done'}])
        self.client.post(base+'/tickets/t1',json={},headers={'Idempotency-Key':'retry-test-0000001'}).raise_for_status()
        with patch.object(service,'token',return_value='test'),patch.object(service,'provider_request',
              side_effect=[httpx.Response(429,headers={'Retry-After':'30'}),httpx.ReadTimeout('fixture')]) as provider:
            self.assertTrue(flows.process_flow())
            self.assertTrue(service.send_outbox())
            self.assertFalse(service.send_outbox())
            self.assertTrue(flows.process_flow())
            with transaction() as db:
                self.assertEqual(db.execute("SELECT body FROM service_messages WHERE direction='out'").fetchone()[0],'Hello Test')
                db.execute("UPDATE service_outbox SET next_attempt=0")
            self.assertTrue(service.send_outbox())
            self.assertFalse(service.send_outbox())
            with transaction() as db:db.execute('UPDATE workspace_flow_runs SET due_at=0')
            self.assertTrue(flows.process_flow())
            self.assertFalse(flows.process_flow())
            self.assertEqual(provider.call_count,2)
        run=self.client.get(base).json()['runs'][0]
        self.assertEqual((run['state'],run['detail']),('blocked','dispatch_outcome_unknown'))
        with transaction() as db:self.assertEqual(db.execute('SELECT count(*) FROM service_outbox').fetchone()[0],1)

    def test_reply_received_while_question_acknowledgement_is_in_flight(self):
        self.seed_tickets()
        path=self.publish([{'action':'question','value':'Which team?'},{'action':'assign','value':'support'}])
        self.client.post(path+'/tickets/t1',headers={'Idempotency-Key':'early-answer-0000001'},json={}).raise_for_status()
        def accept(*args,**kwargs):
            with transaction() as db:flows.on_inbound(db,'a','t1','fixture-early','Support',False)
            return httpx.Response(200,json={'messages':[{'id':'confirmed-question'}]})
        with patch.object(service,'token',return_value='fixture'),patch.object(service,'provider_request',side_effect=accept):
            self.assertTrue(flows.process_flow());self.assertTrue(service.send_outbox())
        self.assertTrue(flows.process_flow())
        with transaction() as db:
            run=db.execute('SELECT state,inbound_id FROM workspace_flow_runs').fetchone()
            self.assertEqual(tuple(run),('done','fixture-early'))
