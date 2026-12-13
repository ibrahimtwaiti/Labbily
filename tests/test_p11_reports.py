import csv
import io
import time
import unittest
from unittest.mock import patch
import httpx
import test_acceptance as base
import test_service_v2 as v2

from labbily import service
from labbily.db import transaction, uid
from labbily.report_api import safe_cell
from labbily.report_metrics import delivery, logical_messages
from labbily.report_reader import REPORTS


class Reports(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login
    post = base.Acceptance.post
    create_contact = base.Acceptance.create_contact
    incoming = v2.ServiceV2.incoming
    account = v2.ServiceV2.account
    enqueue = v2.ServiceV2.enqueue

    def read(self, report, path='summary', **data):
        return self.client.post('/api/v2/analytics/'+report+'/'+path,json=data)

    def summary(self, report, **data):
        r = self.read(report,**data)
        self.assertEqual(r.status_code,200,r.text[:300])
        self.assertIn('no-store',r.headers['cache-control'])
        return r.json()

    def test_empty_and_denied(self):
        self.login()
        for report in REPORTS:
            data = self.summary(report)
            self.assertEqual(data['report_id'],report)
            self.assertEqual((data['range']['end']-data['range']['start'])//86400,30)
            self.assertEqual(data['coverage']['status'],'partial')
        self.assertIsNone(self.summary('lifecycle')['metrics']['conversion']['value'])
        self.assertEqual(self.read('invalid').status_code,404)
        for invalid in ({'tenant_id':'b'},{'end':'yesterday'},{'channel_id':'x'},{'user_id':'admin-b'},
                        {'start':'2024-01-01','end':'2026-01-02'},{'sent_by':'admin-a'}):
            self.assertIn(self.read('messages',**invalid).status_code,(404,422))
        self.login('sales-a')
        self.assertEqual(self.read('messages').status_code,403)
        self.assertEqual(self.client.get('/api/v2/analytics/options').status_code,403)

    def test_lifecycle_cohort_archive_and_scope(self):
        self.login()
        ids = [self.create_contact(number='+96651000000'+str(n)) for n in range(4)]
        for ident, stage in zip(ids,['customer','uninterested']):
            self.client.put('/api/v2/crm/contacts/'+ident+'/stage',json={'stage':stage,'revision':0}).raise_for_status()
        path = '/api/v2/crm/contacts/'+ids[0]+'/archive'
        for _ in range(2):
            self.client.put(path,json={'archived':True}).raise_for_status()
        directory = self.client.get('/api/v2/crm/contacts').json()['items']
        self.assertEqual(next(r for r in directory if r['id']==ids[0])['archive_state'],'archive')
        report = self.summary('lifecycle',source='manual')
        for key in ('conversion','churn'):
            value = report['metrics'][key]
            self.assertEqual((value['numerator'],value['denominator'],value['value']),(1,4,25))
        self.assertEqual(report['metrics']['archive_count']['value'],1)
        self.assertEqual(report['groups']['journey']['new'],4)
        board=self.client.post('/api/v2/dashboard/summary',json={'view':'crm'}).json()
        self.assertEqual(board['funnel'],dict(entrants=4,won=1,lost=1,undecided=2))
        self.assertEqual(board['conversion'],report['metrics']['conversion'])
        self.assertEqual(sum(r['won'] for r in board['cohort'].values()),1)
        self.assertEqual(sum(board['archive'].values()),1)
        self.assertEqual(board['new_contacts'],4)
        self.assertEqual(self.summary('lifecycle',source='api')['metrics']['archive_count']['value'],0)
        self.login('admin-b')
        self.assertEqual(self.read('lifecycle').json()['groups']['journey']['new'],0)
        self.assertEqual(self.client.put(path,json={'archived':True}).status_code,404)

    def test_scoped_options_grants_and_responses(self):
        aid,t,*_ = self.incoming(stamp=int(time.time())-60)
        self.enqueue(t).raise_for_status()
        with patch.object(service,'provider_request',return_value=httpx.Response(200,json={'messages':[{'id':'reply'}]})):
            service.send_outbox()
        second = self.account('whatsapp','555')
        other = self.account('instagram','666')
        with transaction() as db:
            db.execute("UPDATE service_accounts SET state='disconnected' WHERE id=?",(second,))
        data = self.summary('messages',channel_id=aid,channel_type='whatsapp')
        self.assertEqual(len(data['options']['accounts']),3)
        self.assertEqual(data['metrics']['outbound']['value'],1)
        self.assertEqual(data['groups']['origin'],{'human':1})
        self.assertEqual(self.summary('messages',channel_id=second)['metrics']['inbound']['value'],0)
        self.assertEqual(self.read('users',channel_id=other,channel_type='whatsapp').status_code,422)
        self.assertEqual(self.summary('conversations')['metrics']['opened']['value'],1)
        responses = self.summary('responses')
        self.assertGreaterEqual(responses['metrics']['first_mean']['value'],60)
        self.assertEqual(responses['metrics']['reply_mean']['samples'],1)
        self.assertEqual(len(self.summary('users')['groups']['reply_ranking']),1)
        self.client.put('/api/v2/workspace/channel-grants/'+aid,json={'users':['sales-a']}).raise_for_status()
        self.login('reader-a')
        self.assertNotIn(aid,[a['id'] for a in self.summary('messages')['options']['accounts']])
        self.assertEqual(self.read('messages',channel_id=aid).status_code,404)
        self.assertEqual(self.summary('responses')['tables']['responses']['total'],0)
        self.assertEqual(self.read('messages','export/failures').status_code,403)
        self.login('admin-b')
        self.assertEqual(self.read('messages',channel_id=aid).status_code,404)
        self.assertEqual(self.summary('messages')['options']['accounts'],[])

    def test_paginated_table_and_safe_export(self):
        self.login()
        with transaction() as db:
            for n in range(16):
                db.execute('INSERT INTO contact_stages(id,tenant_id,name,position) VALUES(?,?,?,?)',
                           (uid(),'a','=formula'+str(n),n))
        report = self.summary('lifecycle')['tables']['stages']
        self.assertEqual((report['total'],len(report['rows'])),(21,10))
        page = self.read('lifecycle','tables/stages',page_size=20,page=2).json()
        self.assertEqual(len(page['rows']),1)
        self.assertEqual(self.read('lifecycle','tables/stages',page_size=10000).status_code,422)
        self.assertEqual(self.read('lifecycle','tables/stages',sort='private').status_code,422)
        export = self.read('lifecycle','export/stages')
        export.raise_for_status()
        data = list(csv.reader(io.StringIO(export.content.decode('utf-8-sig'))))
        self.assertEqual(len(data),22)
        self.assertIn("'=formula0", [row[0] for row in data])
        for literal in ['+1','-1',' =1','\t@x','\r1','@x']:
            self.assertTrue(safe_cell(literal).startswith("'"))
        self.login('reader-a')
        self.assertEqual(self.read('lifecycle','export/stages').status_code,403)

    def test_aggregate_oracle_bursts_keyset_and_masked_export(self):
        clock=int(time.time())-120
        aid,t,*_=self.incoming(stamp=clock)
        with transaction() as db:
            for i in range(32):
                direction='in' if i<10 else 'out'
                db.execute("""INSERT INTO service_messages
                    (id,tenant_id,ticket_id,account_id,direction,kind,body,status,occurred_at,created_at)
                    VALUES(?,?,?,?,?,'text','private body',?,?,?)""",
                    (f"m-{i:03}",'a',t['id'],aid,direction,'received' if i<10 else 'failed',clock+2,clock+2))
        self.enqueue(t).raise_for_status()
        with patch.object(service,'provider_request',return_value=httpx.Response(200,json={'messages':[{'id':'reply'}]})):
            service.send_outbox()
        for name in ['users','responses','messages','conversations']:
            actual=self.summary(name)
            with patch('labbily.report_reader.postgres',return_value=False):
                oracle=self.summary(name)
            for key in ['metrics','groups','series','tables','coverage']:
                self.assertEqual(actual[key],oracle[key],(name,key))
        self.assertEqual(actual['tables']['conversations']['rows'][0]['inbound'],11)
        for sort in ['','user','account','contact','time','content','origin']:
            def page():
                return self.read('messages','tables/failures',page=3,page_size=10,sort=sort).json()
            result=page()
            with patch('labbily.report_reader.postgres',return_value=False):
                expected=page()
            self.assertEqual(result['rows'],expected['rows'])
            self.assertEqual((result['total'],len(result['rows'])),(22,2))
        export=self.read('messages','export/failures')
        self.assertEqual(export.status_code,200)
        self.assertNotIn('private body',export.text)
        self.assertEqual(len(export.text.splitlines()),23)
        self.login('admin-b')
        self.assertEqual(self.read('messages','tables/failures').json()['total'],0)
        self.assertEqual(self.read('messages','export/failures').status_code,422)

    def test_response_prior_and_pending_across_both_boundaries(self):
        # Fix a local day independently of the clock used to seed the account.
        aid,t,*_=self.incoming()
        window=dict(start='2026-02-15',end='2026-02-15',channel_id=aid)
        start=self.summary('responses',**window)['range']['start']
        before=start-90000
        with transaction() as db:
            db.execute("UPDATE report_ticket_events SET occurred_at=? WHERE tenant_id='a' AND ticket_id=?",
                       (before,t['id']))
            db.execute("UPDATE service_messages SET occurred_at=? WHERE tenant_id='a' AND ticket_id=?",
                       (before,t['id']))
            for i,at in enumerate([start-120,start-60,start+180]):
                db.execute("""INSERT INTO service_messages
                    (id,tenant_id,ticket_id,account_id,direction,kind,body,status,author_id,occurred_at,created_at)
                    VALUES(?,'a',?,?,?,'text','fixture','sent',?,?,?)""",
                    (str(i),t['id'],aid,'in' if i==1 else 'out',None if i==1 else 'admin-a',at,at))
                if i!=1:
                    db.execute("INSERT INTO report_dispatch(message_id,tenant_id,origin,accepted_at) VALUES(?,'a','human',?)",
                               (str(i),at))
        actual=self.summary('responses',**window)
        with patch('labbily.report_reader.postgres',return_value=False):
            expected=self.summary('responses',**window)
        for key in ['metrics','tables','groups']:
            self.assertEqual(actual[key],expected[key])
        metrics=actual['metrics']
        self.assertEqual(metrics['prior_first_mean']['value'],89880)
        self.assertIsNone(metrics['first_mean']['value'])
        self.assertEqual(metrics['reply_mean']['value'],240)

    def test_denominators_and_retries(self):
        data = [dict(id=str(i),accepted=int(i!=3),channel='whatsapp',recipient_id=str(i),step=0,
                     status=status,attempt=1,occurred_at=i,replied=0)
                for i,status in enumerate(('read','read','delivered','failed'))]
        data.append(dict(data[0],id='retry',status='failed',attempt=0))
        data.append(dict(data[0],id='web',recipient_id='web',status='accepted',channel='webchat'))
        reduced = logical_messages(data)
        self.assertEqual(len(reduced),5)
        self.assertEqual(delivery(reduced)['delivery_rate']['value'],75)
        self.assertEqual(delivery(reduced)['read_rate']['value'],50)
        self.assertEqual(delivery(logical_messages(data[:4]))['failure_rate']['value'],25)
        self.assertIsNone(delivery([data[-1]])['read_rate']['value'])

    def test_campaign_scope_and_delivery(self):
        from test_campaign_delivery import CampaignDelivery, cd
        self.contact = CampaignDelivery.contact.__get__(self)
        ident = CampaignDelivery.prepare(self)
        CampaignDelivery.launch(self,ident).raise_for_status()
        self.assertTrue(cd.process_campaigns())
        with patch.object(service,"provider_request",side_effect=[httpx.Response(200,json={"messages":[{"id":uid()}]}) for _ in self.ok]):
            for _ in self.ok:
                service.send_outbox()
        data = self.summary('campaigns',campaign_name='spri',sent_by='admin-a')
        self.assertEqual(data['metrics']['recipients']['value'],2)
        self.assertEqual(data['tables']['recipients']['total'],2)
        self.assertEqual(data['metrics']['completed']['value'],1)
        self.assertEqual(data['tables']['campaigns']['rows'][0]['progress'],100)
        self.assertEqual(data['metrics']['sent']['value'],2)
        self.assertEqual(self.summary('messages')['groups']['origin'],{'campaign':2})
        self.assertEqual(self.summary('campaigns',campaign_name='missing')['metrics']['completed']['value'],0)
        self.assertEqual(self.summary('messages')['tables']['templates']['rows'][0]['template'],'offer')
        self.login('admin-b')
        self.assertEqual(self.summary('campaigns')['tables']['recipients']['total'],0)

    def test_contact_creation_uses_linked_account_and_historical_assignment(self):
        aid,t,*_ = self.incoming()
        path='/api/v2/identities/'+t['identity_id']+'/crm'
        contact=self.client.post(path,json={'name':'Demo','phone':'+966500000555',
            'evidence':'Synthetic verified customer identity'}).json()['customer_id']
        self.client.put('/api/v2/crm/contacts/'+contact+'/stage',json={'stage':'customer','revision':0}).raise_for_status()
        cohort=self.summary('lifecycle',source='channel',channel_id=aid)
        self.assertEqual(cohort['metrics']['conversion']['denominator'],1)
        self.assertEqual(cohort['metrics']['conversion']['value'],100)
        self.assertEqual(self.summary('conversations',source='channel')['metrics']['opened']['value'],1)
        self.assertEqual(self.summary('conversations',source='manual')['metrics']['opened']['value'],0)
        self.login('admin-b')
        self.assertEqual(self.read('lifecycle',channel_id=aid).status_code,404)

    def test_activity_equal_time_boundaries_and_csv(self):
        aid, ticket, *_ = self.incoming()
        window = dict(start='2026-02-15', end='2026-02-15', channel_id=aid)
        start = self.summary('responses', **window)['range']['start']
        with transaction() as db:
            db.execute("UPDATE report_ticket_events SET occurred_at=? WHERE ticket_id=?", (start, ticket['id']))
            db.execute("UPDATE service_messages SET occurred_at=? WHERE ticket_id=?", (start, ticket['id']))
            for revision, kind, offset in [(2, 'closed', 10), (3, 'reopened', 20)]:
                db.execute("""INSERT INTO report_ticket_events
                    VALUES('a',?,?,?,?,'admin-a',NULL,'support','human','inbox')""",
                           (ticket['id'], revision, kind, start+offset))
            for i, (offset, delay) in enumerate([(0, 0), (10, None), (15, None), (20, None),
                                                  (21, 20), (30, None), (41, None), (42, 3)]):
                at = start + offset
                mid = 'edge-' + str(i)
                db.execute("""INSERT INTO service_messages
                    (id,tenant_id,ticket_id,account_id,direction,body,status,author_id,occurred_at,created_at)
                    VALUES(?,'a',?,?,?,'private','sent',?,?,?)""",
                           (mid, ticket['id'], aid, 'in' if delay is None else 'out',
                            None if delay is None else 'admin-a', at, at))
                if delay is not None:
                    db.execute("INSERT INTO report_dispatch(message_id,tenant_id,origin,accepted_at) VALUES(?,'a','human',?)",
                               (mid, at+delay))
        for report in ('responses', 'conversations'):
            actual = self.summary(report, **window)
            csv_data = self.read(report, 'export/' + report, **window)
            csv_data.raise_for_status()
            with patch('labbily.report_reader.postgres', return_value=False):
                expected = self.summary(report, **window)
                expected_csv = self.read(report, 'export/' + report, **window)
            for key in ('metrics', 'groups', 'series', 'tables', 'coverage'):
                self.assertEqual(actual[key], expected[key], (report, key))
            self.assertEqual(csv_data.content, expected_csv.content)
            self.assertNotIn('private', csv_data.text)
        self.assertEqual(sorted(r['inbound'] for r in actual['tables']['conversations']['rows']), [2, 3])
