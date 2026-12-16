from datetime import datetime, timezone
import os
import secrets
import unittest
from unittest.mock import patch

import test_agent_interop as interop
from test_zernio_events import sample, submit, attach
from labbily import agent_engine, service, zernio
from labbily.db import transaction, one, uid


class Handoff(unittest.TestCase):
    login=interop.AgentInterop.login
    tearDown=interop.AgentInterop.tearDown
    prepare_channel=interop.AgentInterop.prepare_channel
    publish=interop.AgentInterop.publish
    build=interop.AgentInterop.build
    graph=interop.AgentInterop.graph

    def setUp(self):
        interop.AgentInterop.setUp(self)
        os.environ['LABBILY_LOCAL_ONLY']='1'
        self.agent=self.prepare_channel('auto')
        self.secret=secrets.token_hex()
        actor=dict(id='admin-a',tenant_id='a',role='admin',provider_delegated=True)
        with transaction() as db:
            zernio.configure(db,actor,True)
            self.aid=attach(db,actor,'page','messenger')
        self.client.put(self.agent+'/deployment',json={'account_id':self.aid,'mode':'auto'}).raise_for_status()
        self.receive('first')
        self.ticket=self.client.get('/api/v2/tickets?channel=messenger').json()[0]
        self.url='/api/v2/tickets/'+self.ticket['id']
        self.consent='/api/v2/identities/'+self.ticket['identity_id']+'/consents'
        self.grant={'purpose':'conversation_automation','source':'fixture'}
        self.assertEqual(self.info()['handoff']['reason'],'consent')
        self.client.post(self.consent,json=self.grant).raise_for_status()

    def receive(self,mid,text='ساعات العمل',**attrs):
        event=sample(mid,'facebook','page')
        event['message'].update(text=text,sentAt=datetime.now(timezone.utc).isoformat())
        event.update(attrs)
        submit(event,self.secret)
        self.assertTrue(service.process_event())
        return event

    def info(self):
        return self.client.get(self.url).json()

    def test_local_only_one_decision_and_standby(self):
        with patch('labbily.agent_jobs.enqueue_job') as external:
            event=self.receive('match')
            submit(dict(event,id='event-replay'),self.secret)
            self.assertTrue(service.process_event())
            self.receive('standby',metadata={'standby':True})
            external.assert_not_called()
        with transaction() as db:
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM agent_runs')['n'],1)
            self.assertEqual(one(db,'SELECT result FROM agent_runs')['result'],'suggestion')
            self.assertFalse(one(db,'SELECT id FROM service_outbox'))
        self.assertFalse(self.info()['handoff']['suggest'])

    def test_one_workflow_and_recheck_before_next_step(self):
        self.graph('Local',[
            {'id':'start','type':'incoming_message','config':{}},
            {'id':'note','type':'create_note','config':{'text':'Internal only'}}],
            [('start','out','note')])
        event=self.receive('msg','customer@example.test 123456789')
        submit(dict(event,id='other'),self.secret)
        self.assertTrue(service.process_event())
        with transaction() as db:
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM workflow_runs')['n'],1)
            ctx=one(db,'SELECT context FROM workflow_runs')['context']
            self.assertNotIn('customer@',ctx)
            self.assertNotIn('123456789',ctx)
            self.assertFalse(one(db,'SELECT id FROM agent_runs'))
        self.assertTrue(interop.graph_runtime.process_graph())
        self.client.post(self.consent,json=dict(self.grant,revoke=True)).raise_for_status()
        interop.drain()
        with transaction() as db:
            self.assertFalse(one(db,"SELECT id FROM service_messages WHERE direction!='in'"))

    def test_takeover_and_external_control_fence(self):
        self.receive('turn')
        before=self.info()
        self.receive('control',event='conversation.control_changed',control={'owner':'other'},
                     changedAt=datetime.now(timezone.utc).isoformat())
        after=self.info()
        self.assertGreater(after['version'],before['version'])
        self.assertEqual(after['handoff']['owner'],'external')
        self.receive('later')
        self.assertEqual(self.client.get(self.url+'/copilot').json(),[])
        with transaction() as db:
            self.assertEqual(one(db,'SELECT COUNT(*) n FROM agent_runs')['n'],1)
            self.assertFalse(one(db,'SELECT id FROM service_outbox'))

    def test_copilot_redaction_quota_and_isolation(self):
        request={'operation':'draft','text':'ساعات العمل','agent_id':self.agent.split('/')[-1]}
        path=self.url+'/copilot'
        with patch('labbily.agent_api.httpx.post') as network,patch.object(agent_engine,'decide',wraps=agent_engine.decide) as decide:
            result=self.client.post(path,json=request).json()
            self.assertFalse(result['sent'])
            self.assertEqual(result['answer'],'من التاسعة إلى الخامسة')
            self.client.post(path,json=dict(request,text='Bearer private_value 123456789')).raise_for_status()
            self.assertNotIn('private_value',decide.call_args.args[1])
            self.assertEqual(self.client.post(path,json=dict(request,operation='rewrite')).status_code,409)
            network.assert_not_called()
        for i in range(2):
            self.client.post(path,json=request).raise_for_status()
        self.assertEqual(self.client.post(path,json=request).status_code,429)
        self.login('admin-b')
        self.assertEqual(self.client.post(path,json=request).status_code,404)
        with transaction() as db:
            self.assertFalse(one(db,'SELECT id FROM service_outbox'))
            self.assertEqual(one(db,"SELECT COUNT(*) n FROM audit WHERE action='agent.local.preview'")['n'],4)

    def test_request_for_human_stops_agent_and_rejects_queued_dispatch(self):
        self.receive('request','I need a human agent')
        info=self.info()
        self.assertEqual(info['handoff']['reason'],'human_requested')
        self.assertTrue(info['automation_paused'])
        with transaction() as db:
            self.assertFalse(one(db,'SELECT id FROM agent_runs'))
            self.assertFalse(one(db,'SELECT id FROM service_outbox'))
            account=one(db,'SELECT * FROM service_accounts WHERE id=?',(self.aid,))
            self.assertFalse(agent_engine.dispatch_allowed(db,info,account,dict(
                agent_id=self.agent.split('/')[-1],agent_version=1,ticket_version=info['version'])))
