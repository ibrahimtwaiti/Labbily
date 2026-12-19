"""Local conversation adapters. No external client, key lookup or autonomous publishing."""
from datetime import datetime, timezone
import hashlib
import json
import re
import time

import httpx
from fastapi import Depends, HTTPException, Query

from . import zernio, zernio_events as events
from .db import audit, one, rows, transaction, uid
from .main import user
from .service_api import router
from .security import digest as digest_id
from .zernio_connect import admin
from .zernio_sandbox import reserve

TEXT_LIMIT = {'instagram': 1000, 'messenger': 2000, 'telegram': 4000, 'x': 4000, 'tiktok': 500}
WINDOW = {'instagram': 86400, 'messenger': 86400, 'tiktok': 172800}


def segment(value):
    if not isinstance(value,str) or not re.fullmatch('[A-Za-z0-9_:-]{1,256}',value):
        raise HTTPException(409,'unsupported_thread')
    return value


def granted(bound, surface, reply=False):
    if not bound or bound['channel'] not in TEXT_LIMIT:
        raise HTTPException(409,'unsupported_channel')
    for action in (['read','reply'] if reply else ['read']):
        reason=zernio.decision(bound,surface+'.'+action)
        if reason!='eligible':
            raise HTTPException(403,reason)


def meter(db,bound,operation,key,units=None):
    # Local safety ceiling for synthetic operations, never a price or a vendor quota.
    if bound['channel']=='x':
        from .zernio_usage import reserve as record
        if not record(db,bound,operation,key,units,fixture=True):
            return
        reserve(db,bound['tenant_id'],str(int(time.time())//86400),'x_mock_'+operation,100)


def authorize(db,account,ticket,payload,body,*,enqueue=False,operation=None):
    tid,aid=account['tenant_id'],account['id']
    bound=one(db,"""SELECT b.*,a.channel,a.state,p.enabled,p.revision FROM channel_bindings b
        JOIN channel_profiles p ON p.tenant_id=b.tenant_id JOIN service_accounts a ON a.id=b.account_id
        WHERE b.tenant_id=? AND b.account_id=?""",(tid,aid))
    granted(bound,'dm',True)
    image=account['channel']=='tiktok' and payload.get('kind')=='image'
    if ((not image and (payload.get('kind')!='text' or not body.strip() or len(body)>TEXT_LIMIT[account['channel']]))
            or 'agent_id' in payload or 'flow_run_id' in payload):
        raise HTTPException(409,'human_text_only')
    target=one(db,"""SELECT t.external_thread,c.thread_id,c.platform_id,co.owner FROM service_messages m
        JOIN channel_items c ON c.account_id=m.account_id AND c.tenant_id=m.tenant_id
          AND c.surface='dm' AND c.platform_id=m.provider_id AND c.imported=0 AND c.direction='in'
        JOIN channel_threads t ON t.id=c.thread_id AND t.account_id=c.account_id AND t.tenant_id=c.tenant_id
        LEFT JOIN channel_control co ON co.thread_id=t.id AND co.account_id=t.account_id AND co.tenant_id=t.tenant_id
        WHERE m.tenant_id=? AND m.account_id=? AND m.ticket_id=? AND m.direction='in'
        ORDER BY m.occurred_at DESC,m.id DESC LIMIT 1""",(tid,aid,ticket['id']))
    if not target or target['owner'] not in (None,'app'):
        raise HTTPException(409,'inbound_required')
    if one(db,"""SELECT 1 FROM service_outbox o JOIN service_messages m ON m.id=o.message_id
        WHERE m.tenant_id=? AND m.ticket_id=? AND o.state='unknown'""",(tid,ticket['id'])):
        raise HTTPException(409,'reconcile_before_retry')
    context=[aid,bound['grant_version'],bound['revision'],target['thread_id'],target['platform_id']]
    if enqueue:
        payload['private_context']=context
    elif payload.get('private_context')!=context:
        raise HTTPException(409,'private_target_changed')
    else:
        if not operation:
            raise HTTPException(409,'operation_required')
        meter(db,bound,'dm_reply','private:'+operation,1)
    request={'accountId':bound['external_account'],'message':body}
    if account['channel']=='tiktok':
        from . import zernio_tiktok
        zernio_tiktok.authorize(db,bound,ticket,payload,body,target,enqueue)
        if image:
            request['attachment']={'type':'image','fixture':digest_id(payload['attachment_id'])}
    return '/v1/inbox/conversations/'+segment(target['external_thread'])+'/messages',request


def mock_api(method,path,body):
    zernio.local_only()
    if method=='POST' and re.fullmatch('/v1/inbox/conversations/[A-Za-z0-9_:-]+/messages',path):
        return httpx.Response(200,json={'success':True,'data':{'messageId':'sim-'+uid()}})
    if method=='POST' and path.startswith('/v1/inbox/comments/') and body.get('commentId'):
        return httpx.Response(200,json={'success':True,'data':{'commentId':'sim-'+uid()}})
    raise HTTPException(409,'unsupported_operation')


def import_page(db,actor,aid,surface,grant,cursor,read,*,consent):
    """One explicitly requested mock page. Caller supplies a normalized SDK fixture reader."""
    admin(actor)
    bound=zernio.binding(db,actor,aid)
    if (consent is not True or surface not in ('dm','public') or bound['channel']=='telegram'
            or bound['grant_version']!=grant or not isinstance(cursor,str) or len(cursor)>512):
        raise HTTPException(409,'history_unavailable')
    granted(bound,surface)
    last=one(db,"""SELECT cursor_value FROM channel_sync WHERE tenant_id=? AND account_id=?
        AND surface=? AND grant_version=?""",(actor['tenant_id'],aid,surface,grant))
    if cursor!=(last['cursor_value'] if last else ''):
        raise HTTPException(409,'stale_cursor')
    key=hashlib.sha256(json.dumps([aid,grant,surface,cursor]).encode()).hexdigest()
    meter(db,bound,surface+'_read','history:'+key)
    path='/v1/inbox/'+('conversations' if surface=='dm' else 'comments')
    page=read(path,accountId=bound['external_account'],cursor=cursor,limit=100,
              platform=zernio.PLATFORMS.get(bound['channel'],bound['channel']))
    after=page['next']
    if not isinstance(after,str) or len(after)>512 or (cursor and after==cursor):
        raise HTTPException(409,'invalid_cursor')
    result=events.sync_page(db,actor,aid,surface,grant,cursor,after,page['records'])
    audit(db,actor,'zernio.history.'+surface,aid)
    return result


@router.get('/api/v2/zernio/social/{aid}/{surface}')
def timeline(aid:str,surface:str,offset:int=Query(0,ge=0,le=10000),u=Depends(user)):
    admin(u)
    if surface not in ('dm','public'):
        raise HTTPException(404,'unsupported_surface')
    with transaction() as db:
        bound=zernio.binding(db,u,aid)
        granted(bound,surface)
        items=rows(db,"""SELECT c.thread_id,c.platform_id,c.author_ref,c.direction,c.occurred_at,c.imported,
            c.status,COALESCE(c.preview_text,m.body) AS body,m.ticket_id
            FROM channel_items c LEFT JOIN service_messages m ON c.surface='dm' AND m.tenant_id=c.tenant_id
            AND m.account_id=c.account_id AND m.provider_id=c.platform_id
            WHERE c.tenant_id=? AND c.account_id=? AND c.surface=?
            ORDER BY c.occurred_at DESC,c.thread_id,c.platform_id LIMIT 26 OFFSET ?""",(u['tenant_id'],aid,surface,offset))
        return {'account':aid,'grant':bound['grant_version'],'channel':bound['channel'],'surface':surface,'items':items[:25],
                'partial':True,'more':len(items)>25,'can_reply':zernio.decision(bound,surface+'.reply')=='eligible'}


def proof(db,bound,thread,parent,author,*,own_post,mentioned,allowed):
    """Server-only fixture for a verified author/mention and reply permission observation."""
    zernio.local_only()
    if allowed is not True or (own_post is not True and (bound['channel']=='tiktok' or mentioned is not True)):
        db.execute('DELETE FROM channel_public_grants WHERE tenant_id=? AND account_id=? AND thread_id=? AND parent_ref=?',
                   (bound['tenant_id'],bound['account_id'],thread,parent))
        return False
    db.execute("""INSERT INTO channel_public_grants VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(tenant_id,account_id,thread_id,parent_ref) DO UPDATE SET
        grant_version=excluded.grant_version,author_ref=excluded.author_ref,expires_at=excluded.expires_at""",
        (bound['tenant_id'],bound['account_id'],thread,parent,author,bound['grant_version'],int(time.time())+600))


def public_target(db,actor,aid,thread,parent,body):
    from .service import settings
    admin(actor)
    bound=zernio.binding(db,actor,aid)
    granted(bound,'public',True)
    tid=actor['tenant_id']
    if bound['channel']=='tiktok':
        from .zernio_tiktok import evidence
        evidence(bound['external_account'])
    if bound['channel'] not in ('x','tiktok') or settings(db,tid)['sending_paused']:
        raise HTTPException(409,'public_reply_denied')
    if not isinstance(body,str) or not body.strip() or '\x00' in body or len(body.encode())>280:
        raise HTTPException(422,'invalid_public_text')
    item=one(db,"""SELECT t.external_thread,c.author_ref,c.preview_text FROM channel_items c
        JOIN channel_threads t ON t.tenant_id=c.tenant_id AND t.account_id=c.account_id AND t.id=c.thread_id
        JOIN channel_public_grants g ON g.tenant_id=c.tenant_id AND g.account_id=c.account_id AND g.thread_id=t.id
          AND g.author_ref=c.author_ref AND g.parent_ref=c.platform_id
        WHERE c.tenant_id=? AND c.account_id=? AND c.surface='public' AND t.surface='public'
        AND c.thread_id=? AND c.platform_id=? AND c.direction='in' AND c.status='received'
        AND g.grant_version=? AND g.expires_at>?""",
        (tid,aid,segment(thread),segment(parent),bound['grant_version'],int(time.time())))
    if not item or one(db,"""SELECT 1 FROM channel_items WHERE tenant_id=? AND account_id=? AND surface='public'
        AND thread_id=? AND parent_id=? AND direction='out' AND status IN ('queued','unknown','accepted')""",
        (tid,aid,thread,parent)):
        raise HTTPException(409,'public_target_unavailable')
    path='/v1/inbox/comments/'+segment(item['external_thread'])
    request={'accountId':bound['external_account'],'message':body,'commentId':parent}
    digest=hashlib.sha256(json.dumps([tid,actor['id'],aid,thread,item,bound['revision'],bound['grant_version'],
                                      path,request],sort_keys=True).encode()).hexdigest()
    return bound,path,request,digest


@router.post('/api/v2/zernio/social/{aid}/public')
def public_reply(aid:str,data:dict,u=Depends(user)):
    fields={'thread','parent','body'}
    if set(data) not in (fields,fields|{'confirmation','confirm_public'}):
        raise HTTPException(422,'public_context_required')
    with transaction() as db:
        tid=u['tenant_id']
        from .saas import lock_tenant
        lock_tenant(db,tid)
        thread,parent,body=data['thread'],data['parent'],data['body']
        bound,path,request,digest=public_target(db,u,aid,thread,parent,body)
        now=int(time.time())
        if 'confirmation' not in data:
            token=uid()
            db.execute("DELETE FROM channel_confirmations WHERE tenant_id=? AND expires_at<=?",(tid,now))
            db.execute("INSERT INTO channel_confirmations VALUES(?,?,?,?,?,?,'preview')",
                       (token,tid,aid,u['id'],digest,now+120))
            return {'confirmation':token,'audience':'public','account':aid,'parent':parent,'body':body}
        token=segment(data['confirmation'])
        if data['confirm_public'] is not True or not db.execute("""UPDATE channel_confirmations SET state='confirmed'
                WHERE id=? AND tenant_id=? AND account_id=? AND actor_id=? AND digest=?
                AND expires_at>? AND state='preview'""",(token,tid,aid,u['id'],digest,now)).rowcount:
            raise HTTPException(409,'reconfirm_public_reply')
        from .saas import consume_message
        consume_message(db,tid)
        meter(db,bound,'public_reply','public:'+token,1)
        if bound['channel']=='tiktok':
            from .zernio_tiktok import track
            track(db,bound,'tiktok_public','public:'+token)
        # Claim this exact target before the synthetic write. A second preview cannot race the first.
        if not db.execute("""UPDATE channel_items SET status='replying' WHERE tenant_id=? AND account_id=?
            AND surface='public' AND thread_id=? AND platform_id=? AND status='received'""",
            (tid,aid,thread,parent)).rowcount:
            raise HTTPException(409,'public_target_unavailable')
        state='unknown'
        ref=token
        try:
            result=mock_api('POST',path,request)
            if result.status_code in (401,402,403,429):
                state='blocked'
            elif result.status_code==200 and result.json().get('success') is True:
                ref=segment(result.json()['data']['commentId'])
                state='accepted'
        except (KeyError,TypeError,ValueError,httpx.HTTPError,HTTPException,AttributeError):
            pass
        db.execute("""INSERT INTO channel_items(tenant_id,account_id,surface,thread_id,platform_id,external_id,
            direction,occurred_at,imported,preview_text,parent_id,status)
            VALUES(?,?,'public',?,?,?,'out',?,0,?,?,?)""",(tid,aid,thread,ref,ref,now,body,parent,state))
        db.execute("""UPDATE channel_items SET status=? WHERE tenant_id=? AND account_id=? AND surface='public'
            AND thread_id=? AND platform_id=?""",('received' if state=='blocked' else state,tid,aid,thread,parent))
        audit(db,u,'zernio.public.'+state,token)
        return {'audience':'public','status':state}


@router.post('/api/v2/zernio/social/{aid}/sample')
def sample_conversation(aid:str,u=Depends(user)):
    """Explicit local seed. Repeating a demo must not create another unread or a duplicate reply."""
    from .zernio_events import project
    admin(u)
    with transaction() as db:
        bound=zernio.binding(db,u,aid)
        granted(bound,'dm')
        at=datetime.now(timezone.utc).isoformat()
        platform=zernio.PLATFORMS.get(bound['channel'],bound['channel'])
        account={'id':bound['external_account'],'platform':platform}
        data=dict(event='message.received',timestamp=at,account=account,conversation={'id':'sample-chat'},
                  message=dict(id='sample-dm',platformMessageId='sample-dm',conversationId='sample-chat',
                  text='Private demo',sender={'id':'@demo'},direction='incoming',platform=platform,sentAt=at))
        events.enqueue(db,bound,events.normalize(data),'sample:dm',int(time.time()))
        if platform in ('twitter','tiktok') and zernio.decision(bound,'public.read')=='eligible':
            comment=dict(event='comment.received',timestamp=at,account=account,post={'id':'sample-post'},
                         comment=dict(id='sample-parent',postId='sample-post',text='Public demo',
                                      platform=platform,createdAt=at,author={'id':'@demo'}))
            event=events.normalize(comment)
            project(db,{'tenant_id':u['tenant_id'],'id':aid,'channel':bound['channel']},
                    dict(event,grant=bound['grant_version'],imported=False))
            row=one(db,"""SELECT thread_id FROM channel_items WHERE tenant_id=? AND account_id=?
                       AND surface='public' AND platform_id='sample-parent'""",(u['tenant_id'],aid))
            proof(db,bound,row['thread_id'],'sample-parent','@demo',own_post=True,mentioned=False,allowed=True)
        audit(db,u,'zernio.social.sample',aid)
        return {'queued':True}
