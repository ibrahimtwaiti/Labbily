"""P10.8: interactive session messages, inbound taps, richer drafts, synced categories and personal favourites."""
import hashlib
import hmac
import json
import time
import unittest
from unittest.mock import patch
import httpx
from fastapi import HTTPException
import test_service_v2 as service_tests
from labbily.db import transaction, one, rows
from labbily import service as s
from labbily.service_templates import interactive_message, interactive_body, draft_components, text_parameters, components


class InteractiveContract(unittest.TestCase):
    def test_reply_buttons_get_server_ids_and_reject_what_meta_would(self):
        m=interactive_message({'type':'button','body':'Pick a time','footer':'Labbily','buttons':[{'title':'Morning','id':'evil'},{'title':'Evening'}]})
        self.assertEqual([b['id'] for b in m['buttons']],['b1','b2'])  # ids come from the server, never the browser
        self.assertEqual(interactive_body(m)['action']['buttons'][0],{'type':'reply','reply':{'id':'b1','title':'Morning'}})
        bad=[{'type':'button','body':'x','buttons':[{'title':str(i)} for i in range(4)]},          # four buttons
             {'type':'button','body':'x','buttons':[{'title':'A'*21}]},                            # long title
             {'type':'button','body':'x','buttons':[{'title':'Same'},{'title':'Same'}]},            # duplicate
             {'type':'button','body':'Hi {{1}}','buttons':[{'title':'Yes'}]},                       # variables
             {'type':'button','body':'','buttons':[{'title':'Yes'}]},                               # no body
             {'type':'carousel','body':'x'}, 'not a dict']
        for data in bad:
            with self.subTest(data=data), self.assertRaises(HTTPException): interactive_message(data)

    def test_list_rows_are_bounded_and_named(self):
        rows_=[{'title':f'Option {i}','description':'d'} for i in range(10)]
        m=interactive_message({'type':'list','body':'C'*4096,'button':'Options','sections':[{'title':'Branches','rows':rows_}]})
        self.assertEqual(m['sections'][0]['rows'][9]['id'],'r10')
        for bad in ([{'title':'S','rows':rows_+[{'title':'Eleven'}]}],                    # eleven rows
                    [{'rows':[{'title':'A'}]}],                                          # Meta marks the section title required
                    [{'title':'S','rows':[{'title':'A'*25}]}],                           # row title over 24
                    [{'title':'S'*25,'rows':[{'title':'A'}]}]):                          # section title over 24
            with self.assertRaises(HTTPException): interactive_message({'type':'list','body':'x','button':'Go','sections':bad})
        with self.assertRaises(HTTPException): interactive_message({'type':'list','body':'C'*4097,'button':'Go','sections':[{'title':'S','rows':[{'title':'A'}]}]})
        with self.assertRaises(HTTPException): interactive_message({'type':'button','body':'C'*1025,'buttons':[{'title':'A'}]})

    def test_named_and_positional_parameters_follow_meta(self):
        self.assertEqual(text_parameters('Hi {{first_name}}, order {{order_id}}',{'order_id':'7','first_name':'Sara'}),
                         [{'type':'text','parameter_name':'first_name','text':'Sara'},{'type':'text','parameter_name':'order_id','text':'7'}])
        self.assertEqual(text_parameters('Hi {{1}} and {{2}}',['A','B']),[{'type':'text','text':'A'},{'type':'text','text':'B'}])
        self.assertEqual(text_parameters('No variables',[]),[])
        for text,values in (('Hi {{1}} {{name}}',['a']),               # mixed formats
                            ('Hi {{first_name}}',['Sara']),             # named body sent positionally
                            ('Hi {{first_name}}',{'other':'x'}),        # wrong name
                            ('Hi {{1}} {{3}}',['a','b']),               # gap in positions
                            ('Hi {{1}}',['']),                          # empty value
                            ('Hi {{First}}',{'First':'x'})):            # Meta names are lowercase
            with self.assertRaises(HTTPException,msg=text): text_parameters(text,values)
        named=[{'type':'HEADER','format':'TEXT','text':'For {{first_name}}'},{'type':'BODY','text':'Order {{order_id}} is ready'}]
        self.assertEqual(components(None,named,{'parameters':{'order_id':'7'},'header_parameters':{'first_name':'Sara'}},{'tenant_id':'t','id':'x'}),
                         [{'type':'header','parameters':[{'type':'text','parameter_name':'first_name','text':'Sara'}]},
                          {'type':'body','parameters':[{'type':'text','parameter_name':'order_id','text':'7'}]}])

    def test_draft_components_follow_meta_limits(self):
        parts=draft_components('Order {{1}}','Reply STOP to opt out',[{'type':'URL','text':'Track','url':'https://example.com/t/{{1}}'},{'type':'PHONE_NUMBER','text':'Call us','phone':'+966500000001'},{'type':'QUICK_REPLY','text':'Thanks'}])
        self.assertEqual([p['type'] for p in parts],['HEADER','FOOTER','BUTTONS'])
        self.assertEqual(parts[2]['buttons'][1]['phone_number'],'+966500000001')
        for header,footer,buttons in [('{{1}} {{2}}','',[]),('','Hi {{1}}',[]),('','',[{'type':'URL','text':'Go','url':'http://insecure.example'}]),
                                      ('','',[{'type':'URL','text':'Go','url':'https://a.example/{{1}}/x'}]),('','',[{'type':'PHONE_NUMBER','text':'Call','phone':'0500'}]),
                                      ('','',[{'type':'URL','text':'A','url':'https://a.example'}]*3),('','',[{'type':'COPY_CODE','text':'A'}])]:
            with self.subTest(header=header,footer=footer,buttons=buttons), self.assertRaises(HTTPException): draft_components(header,footer,buttons)
        qr={'type':'QUICK_REPLY','text':'Yes'};url={'type':'URL','text':'Go','url':'https://a.example'}
        self.assertEqual(len(draft_components('','',[qr,{**qr,'text':'No'},url])[0]['buttons']),3)       # grouped first
        self.assertEqual(len(draft_components('','',[url,qr,{**qr,'text':'No'}])[0]['buttons']),3)       # grouped last
        self.assertEqual(draft_components('Hi {{first_name}}','',[])[0]['text'],'Hi {{first_name}}')     # named header variable
        with self.assertRaises(HTTPException): draft_components('','',[qr,url,{**qr,'text':'No'}])       # Meta: quick replies stay together


class TemplateLibraryApi(unittest.TestCase):
    # Reuse the service suite's fixture and helpers without inheriting (and re-running) its tests.
    V2=service_tests.ServiceV2
    setUp,tearDown,login,account,incoming,enqueue=V2.setUp,V2.tearDown,V2.login,V2.account,V2.incoming,V2.enqueue

    def tap(self,aid,message):
        value={'metadata':{'phone_number_id':'12345'},'messages':[{'id':message['id'],'from':'966500000003','timestamp':str(int(time.time())),**message}]}
        raw=json.dumps({'object':'whatsapp_business_account','entry':[{'changes':[{'value':value}]}]}).encode()
        r=self.client.post('/api/webhooks/v2/whatsapp',content=raw,headers={'X-Hub-Signature-256':'sha256='+hmac.new(b'test-webhook-secret',raw,hashlib.sha256).hexdigest(),'Content-Type':'application/json'})
        self.assertEqual(r.status_code,200,r.text);self.assertTrue(s.process_event())
        with transaction() as db: return one(db,'SELECT kind,body FROM service_messages WHERE provider_id=?',(message['id'],))

    def test_interactive_reply_is_validated_queued_and_dispatched_inside_the_window(self):
        aid,t,*_=self.incoming()
        r=self.enqueue(t,kind='interactive',body='ignored',interactive={'type':'button','body':'Confirm your visit?','buttons':[{'title':'Yes'},{'title':'Change time'}]})
        self.assertEqual(r.status_code,201,r.text)
        with transaction() as db: m=one(db,'SELECT body,kind FROM service_messages WHERE id=?',(r.json()['id'],))
        self.assertEqual((m['kind'],m['body']),('interactive','Confirm your visit?'))  # the stored text is the message the customer sees
        with patch('labbily.service.provider_request',return_value=httpx.Response(200,json={'messages':[{'id':'sent-i'}]})) as provider: self.assertTrue(s.send_outbox())
        sent=provider.call_args.kwargs.get('json') or provider.call_args.args[-1]
        self.assertEqual(sent['type'],'interactive')
        self.assertEqual(sent['interactive']['action']['buttons'][1]['reply'],{'id':'b2','title':'Change time'})
        # A broken message never reaches the outbox.
        with transaction() as db: t=one(db,'SELECT * FROM service_tickets WHERE id=?',(t['id'],))
        self.assertEqual(self.enqueue(t,kind='interactive',interactive={'type':'button','body':'x','buttons':[]}).status_code,422)
        self.assertEqual(self.enqueue(t,kind='interactive',direction='note',interactive={'type':'button','body':'x','buttons':[{'title':'A'}]}).status_code,422)

    def test_interactive_message_needs_the_customer_service_window(self):
        aid,t,*_=self.incoming(stamp=int(time.time())-90000)
        r=self.enqueue(t,kind='interactive',interactive={'type':'button','body':'Still there?','buttons':[{'title':'Yes'}]})
        self.assertEqual((r.status_code,r.json()['detail']),(409,'reply_window_expired_template_required'))

    def test_customer_taps_arrive_as_the_text_they_chose(self):
        aid,t,*_=self.incoming()
        self.assertEqual(self.tap(aid,{'id':'tap1','type':'interactive','interactive':{'type':'button_reply','button_reply':{'id':'b2','title':'Change time'}}}),{'kind':'text','body':'Change time'})
        self.assertEqual(self.tap(aid,{'id':'tap2','type':'interactive','interactive':{'type':'list_reply','list_reply':{'id':'r3','title':'Riyadh branch','description':'Olaya'}}}),{'kind':'text','body':'Riyadh branch'})
        self.assertEqual(self.tap(aid,{'id':'tap3','type':'button','button':{'text':'Stop promotions','payload':'stop'}}),{'kind':'text','body':'Stop promotions'})

    def test_drafts_keep_header_footer_and_buttons(self):
        self.login()
        r=self.client.post('/api/v2/workspace/template-drafts',json={'name':'visit_confirmation','language':'en','category':'UTILITY','body':'Your visit is on {{1}} at the clinic.',
            'header':'Visit {{1}}','footer':'Labbily clinic','buttons':[{'type':'QUICK_REPLY','text':'Confirm'},{'type':'URL','text':'Directions','url':'https://example.com/map'}]})
        self.assertEqual(r.status_code,200,r.text)
        draft=next(d for d in self.client.get('/api/v2/workspace/template-drafts').json() if d['id']==r.json()['id'])
        self.assertEqual([c['type'] for c in json.loads(draft['components'])],['HEADER','FOOTER','BUTTONS'])
        bad=self.client.post('/api/v2/workspace/template-drafts',json={'name':'bad_button','language':'en','category':'UTILITY','body':'Hi','buttons':[{'type':'URL','text':'Go','url':'javascript:alert(1)'}]})
        self.assertEqual(bad.status_code,422)

    def test_submit_sends_meta_named_examples_for_body_header_and_url(self):
        """Meta's contract: named variables get body_text_named_params / header_text_named_params and parameter_format."""
        self.login()
        def draft(name,body,header):
            r=self.client.post('/api/v2/workspace/template-drafts',json={'name':name,'language':'en','category':'UTILITY','body':body,'header':header,
                'buttons':[{'type':'URL','text':'Track','url':'https://example.com/o/{{1}}'}]})
            self.assertEqual(r.status_code,200,r.text); return r.json()['id']
        sent=[]
        def graph(tenant,version,kind,path,token=None,method='GET',payload=None,**k):
            sent.append(payload); return {'id':'tpl-1','status':'PENDING'}
        named=draft('order_named','Hi {{first_name}}, order {{order_id}} ships today.','Order {{order_id}}')
        with patch('labbily.meta_onboarding.connection',return_value=({'api_version':'v23.0'},{'business_account_id':'777'},'token')),patch('labbily.meta_onboarding.graph',side_effect=graph):
            submit=lambda ident,**body:self.client.post(f'/api/v2/workspace/template-drafts/{ident}/submit',json={'account_id':'wa1',**body})
            self.assertEqual(submit(named,examples={'first_name':'Sara','order_id':'A-7'},url_example='A-7').status_code,422)  # header example missing
            r=submit(named,examples={'first_name':'Sara','order_id':'A-7'},header_example='A-7',url_example='A-7')
            self.assertEqual(r.status_code,200,r.text)
            mixed=draft('order_mixed','Hi {{first_name}}.','Order {{1}}')
            self.assertEqual(submit(mixed,examples={'first_name':'Sara'},header_example='A-7',url_example='A-7').status_code,422)
        payload=sent[-1]
        self.assertEqual(payload['parameter_format'],'named')
        parts={c['type']:c for c in payload['components']}
        self.assertEqual(list(parts),['HEADER','BODY','BUTTONS'])
        self.assertEqual(parts['BODY']['example'],{'body_text_named_params':[{'param_name':'first_name','example':'Sara'},{'param_name':'order_id','example':'A-7'}]})
        self.assertEqual(parts['HEADER']['example'],{'header_text_named_params':[{'param_name':'order_id','example':'A-7'}]})
        self.assertEqual(parts['BUTTONS']['buttons'][0]['example'],['https://example.com/o/A-7'])

    def test_sync_keeps_the_meta_category(self):
        aid=self.account()
        page={'data':[{'name':'order_update','language':'ar','status':'APPROVED','category':'UTILITY','components':[{'type':'BODY','text':'Order {{1}}'}]},
                      {'name':'odd','language':'ar','status':'APPROVED','category':'<script>','components':[]}]}
        def provider(account,method,url,*a,**k):
            return httpx.Response(200,json={'data':[{'id':'12345'}]} if 'phone_numbers' in url else page)
        with patch('labbily.service.provider_request',side_effect=provider):
            r=self.client.post(f'/api/v2/accounts/{aid}/templates/sync',json={'business_account_id':'777'})
        self.assertEqual(r.status_code,200,r.text)
        found={t['name']:t['category'] for t in self.client.get('/api/v2/templates').json()}
        self.assertEqual(found,{'order_update':'UTILITY','odd':''})

    def test_favorites_are_personal_and_tenant_scoped(self):
        self.login()
        self.assertEqual(self.client.put('/api/v2/template-favorites/starter:order_confirmed',json={}).status_code,200)
        self.assertEqual(self.client.put('/api/v2/template-favorites/starter:order_confirmed',json={}).status_code,200)  # idempotent
        self.assertEqual(self.client.get('/api/v2/template-favorites').json(),['starter:order_confirmed'])
        for key in ['other:x','starter:../../etc','starter:'+'a'*121,'starter:<b>']:
            self.assertIn(self.client.put('/api/v2/template-favorites/'+key,json={}).status_code,{404,422})
        self.login('sales-a')
        self.assertEqual(self.client.get('/api/v2/template-favorites').json(),[])  # another member of the same tenant
        self.login('admin-b')
        self.assertEqual(self.client.get('/api/v2/template-favorites').json(),[])  # another tenant
        self.client.request('DELETE','/api/v2/template-favorites/starter:order_confirmed',json={})
        self.login()
        self.assertEqual(self.client.get('/api/v2/template-favorites').json(),['starter:order_confirmed'])  # tenant b cannot remove it
        self.assertEqual(self.client.request('DELETE','/api/v2/template-favorites/starter:order_confirmed',json={}).status_code,200)
        self.assertEqual(self.client.get('/api/v2/template-favorites').json(),[])
        self.login('provider')
        self.assertEqual(self.client.get('/api/v2/template-favorites').status_code,403)


if __name__ == '__main__':
    unittest.main()
