import unittest
from unittest.mock import patch
import httpx
import test_zernio_connect as sessions
from test_zernio_events import submit
from labbily import service,zernio,zernio_reviews as reviews,followup_policy
from labbily.db import transaction,uid,one


class Reviews(unittest.TestCase):
    login=sessions.Connect.login
    tearDown=sessions.Connect.tearDown
    root=sessions.Connect.root
    start=sessions.Connect.start
    finish=sessions.Connect.finish

    def connect(self,slot):
        return self.finish(self.start(channel='googlebusiness',location=slot))

    def setUp(self):
        sessions.Connect.setUp(self)
        self.aid=self.connect('north').json()['account']
        self.path=self.root+'reviews/'+self.aid
        self.url=self.path+'/a/action'
        self.sync_data=dict(grant=1,page_token=self.get()['page_token'])
        self.client.post(self.path+'/sync',json=self.sync_data).raise_for_status()
        self.base=dict(grant=1,version=1,location='north')

    def get(self):
        return self.client.get(self.path).json()

    def event(self,review='a',stamp='2026-01-03T00:00:00Z',rating=2):
        with transaction() as db:
            ref=reviews.location(db,'a',self.aid)['location_ref']
            ext=one(db,'SELECT external_account FROM channel_bindings WHERE account_id=?',(self.aid,))['external_account']
        return dict(id=uid(),event='review.updated',timestamp=stamp,account=dict(id=ext,platform='googlebusiness'),
                    review=dict(id=ref+'/reviews/'+review,platform='googlebusiness',text='Edited',rating=rating,
                                createdAt='2026-01-01T00:00:00Z',hasReply=False))

    def commit(self,params):
        preview=self.client.post(self.url,json=params)
        preview.raise_for_status()
        data=dict(params,confirmation=preview.json()['confirmation'],confirm_public=True)
        result=self.client.post(self.url,json=data)
        result.raise_for_status()
        self.assertEqual(self.client.post(self.url,json=data).status_code,409)
        return result.json()['state']

    def test_ownership_cross_location_revocation(self):
        self.assertEqual(self.connect('north').status_code,409)
        with patch.object(reviews,'owner',return_value={'owned':False}):
            self.assertEqual(self.connect('south').status_code,409)
        second=self.connect('south').json()['account']
        path=self.root+'reviews/'+second
        self.assertFalse(self.client.get(path).json()['items'])
        data=self.event()
        with transaction() as db:
            data['account']['id']=one(db,'SELECT external_account FROM channel_bindings WHERE account_id=?',(second,))['external_account']
        submit(data,'fixture')
        self.assertFalse(service.process_event())
        self.assertEqual(self.client.post(path+'/sync',json=self.sync_data).status_code,409)
        self.client.post(self.root+'accounts/'+self.aid+'/disconnect',json={}).raise_for_status()
        self.assertEqual(self.client.get(self.path).status_code,403)
        self.client.get(path).raise_for_status()
        self.login('admin-b')
        self.assertEqual(self.client.get(path).status_code,404)

    def test_permission_loss_and_matrix(self):
        self.assertEqual(set(zernio.REGISTRY),{'googlebusiness','x','tiktok','whatsapp','instagram','messenger','telegram'})
        for channel,ops in zernio.REGISTRY.items():
            self.assertEqual('review.read' in ops,channel=='googlebusiness')
            self.assertEqual('public.reply' in ops,channel in ('x','tiktok'))
            self.assertEqual('dm.reply' in ops,channel!='googlebusiness')
            self.assertEqual(channel in followup_policy.CHANNELS,channel not in ('x','googlebusiness'))
        self.assertEqual(self.client.get(self.root+'social/'+self.aid+'/dm').status_code,409)
        self.assertEqual(self.client.post(self.root+'social/'+self.aid+'/sample',json={}).status_code,409)
        self.client.put('/api/v2/followups/settings',json=dict(enabled=True,daily_limit=10)).raise_for_status()
        draft=dict(account=self.aid,spec=dict(name='Service',trigger='manual',steps=[dict(delay=60,text='Test')]))
        self.assertIn(self.client.post('/api/v2/followups/draft',json=draft).status_code,(409,422))
        with transaction() as db:
            db.execute("""UPDATE channel_bindings SET permissions='["review.read"]' WHERE account_id=?""",(self.aid,))
        self.assertEqual(self.get()['permissions'],['review.read'])
        self.assertEqual(self.client.post(self.url,json=dict(self.base,operation='draft',language='ar')).status_code,403)
        with transaction() as db:
            db.execute("UPDATE channel_bindings SET permissions='[]' WHERE account_id=?",(self.aid,))
        self.assertEqual(self.client.get(self.path).status_code,403)

    def test_page_replay_and_partial(self):
        self.assertEqual(self.client.post(self.path+'/sync',json=self.sync_data).status_code,409)
        next_page=dict(grant=1,page_token=self.get()['page_token'])
        with patch.object(reviews,'fixture_page',return_value=dict(meta=dict(accountsFailed=1))):
            self.assertEqual(self.client.post(self.path+'/sync',json=next_page).status_code,409)
        self.client.post(self.path+'/sync',json=next_page).raise_for_status()
        self.assertFalse(self.get()['partial'])
        for i in range(10):
            event=self.event('r'+str(i))
            event['event']='review.new'
            submit(event,'fixture')
            self.assertTrue(service.process_event())
        self.assertEqual(len(self.get()['items']),10)
        self.assertEqual(len(self.client.get(self.path+'?page=1').json()['items']),2)
        self.assertEqual(self.get()['metrics']['stars'],[0,10,1,0,1])
        self.assertEqual(self.get()['metrics']['total'],12)
        self.assertIsNone(self.get()['metrics']['seconds'])

    def test_signed_duplicates_stale_and_metrics(self):
        event=self.event()
        submit(event,'fixture')
        submit(event,'fixture')
        self.assertTrue(service.process_event())
        self.assertFalse(service.process_event())
        for other in [dict(event,id=uid()),self.event(stamp='2026-01-02T06:00:00Z',rating=1)]:
            submit(other,'fixture')
            self.assertTrue(service.process_event())
        self.assertEqual(self.get()['items'][0]['version'],2)
        self.assertEqual(self.get()['items'][0]['rating'],2)
        event=self.event(stamp='2026-01-04T00:00:00Z')
        event['review'].update(hasReply=True,reply=dict(text='Handled',createdAt='2026-01-01T00:00:42Z'))
        submit(event,'fixture')
        self.assertTrue(service.process_event())
        self.assertEqual(self.get()['metrics']['seconds'],42)
        self.assertEqual(self.get()['metrics']['replied'],1)
        with transaction() as db:
            for table in ('service_identities','service_messages','followup_runs','service_tickets'):
                self.assertEqual(one(db,'SELECT count(*) n FROM '+table)['n'],0)

    def test_human_approval_edit_delete_and_unknown(self):
        draft=self.client.post(self.url,json=dict(self.base,operation='draft',language='ar'))
        draft.raise_for_status()
        self.assertTrue(draft.json()['requires_review'])
        self.assertIsNone(self.get()['items'][0]['owner_reply'])
        data=dict(self.base,operation='reply',message='Edited by admin')
        self.assertEqual(self.client.post(self.url,json=dict(data,message='ع'*2049)).status_code,422)
        token=self.client.post(self.url,json=data).json()['confirmation']
        self.assertEqual(self.client.post(self.url,json=dict(data,confirmation=token,confirm_public=True,message='Changed')).status_code,409)
        with patch.object(reviews,'mock_write',wraps=reviews.mock_write) as mock:
            self.assertEqual(self.commit(data),'accepted')
            self.assertIn('%2Freviews%2Fa',mock.call_args.args[1])
            self.assertEqual(self.commit(dict(data,operation='edit',version=2,message='Changed')),'accepted')
            self.assertEqual(self.get()['items'][0]['owner_reply'],'Changed')
            self.assertEqual(self.commit(dict(self.base,operation='delete',version=3)),'accepted')
            self.assertEqual(mock.call_args.args[0],'DELETE')
            self.assertIsNone(self.get()['items'][0]['owner_reply'])
        with patch.object(reviews,'mock_write',side_effect=httpx.ReadTimeout('fixture')) as mock:
            self.assertEqual(self.commit(dict(data,version=4)),'unknown')
            self.assertEqual(mock.call_count,1)
            self.assertEqual(self.get()['metrics']['unknown'],1)
            self.assertEqual(self.client.post(self.url,json=dict(data,version=5)).status_code,409)
        with transaction() as db:
            self.assertEqual(one(db,"SELECT count(*) n FROM channel_usage WHERE resource LIKE 'review_%'")['n'],5)

    def test_conflict_between_preview_and_confirmation(self):
        data=dict(self.base,operation='reply',message='Test')
        token=self.client.post(self.url,json=data).json()['confirmation']
        submit(self.event(),'fixture')
        self.assertTrue(service.process_event())
        with patch.object(reviews,'mock_write') as mock:
            self.assertEqual(self.client.post(self.url,json=dict(data,confirmation=token,confirm_public=True)).status_code,409)
            mock.assert_not_called()
