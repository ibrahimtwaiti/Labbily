"""WhatsApp sandbox contract simulator. This module has no live transport."""
import time
from urllib.parse import quote

from fastapi import Depends, HTTPException
import httpx

from . import zernio
from .db import audit, one, postgres, transaction, uid
from .service_api import router
from .main import user
from .zernio_connect import admin, profile

PHONE = '12025550123'  # reserved fictional North American number


def mock_api(method,path,body):
    zernio.local_only()
    if (method,path)==('GET','/v1/phone-numbers'):
        return {'sandbox':True}
    if (method,path)==('POST','/v1/whatsapp/sandbox/sessions') and body=={'phone':'+'+PHONE}:
        return {'session':{'id':uid()}}
    if method=='POST' and path.startswith('/v1/inbox/conversations/') and path.endswith('/messages'):
        return httpx.Response(200,json={'success':True,'data':{'messageId':'sim-'+uid()}})
    raise HTTPException(409,'unsupported_simulation')


@router.post('/api/v2/zernio/sandbox/{aid}')
def start(aid:str,data:dict,u=Depends(user)):
    admin(u)
    if data!={'consent':True} or data['consent'] is not True:
        raise HTTPException(422,'synthetic_consent_required')
    with transaction() as db:
        p=profile(db,u)
        b=zernio.binding(db,u,aid)
        from .zernio_phone import lookup as phone
        if phone(db,u['tenant_id'],aid):
            raise HTTPException(409,'mode_pinned')
        if b['channel']!='whatsapp' or zernio.decision(b,'dm.reply')!='eligible':
            raise HTTPException(409,'sandbox_unavailable')
        clock=int(time.time())
        # Serialize one test phone across the entire simulated provider workspace.
        if postgres():
            db.execute('SELECT pg_advisory_xact_lock(hashtext(?))',('sandbox:'+p['workspace_id'],))
        row=one(db,'SELECT * FROM channel_sandbox WHERE workspace_id=?',(p['workspace_id'],))
        if row and row['expires_at']>clock:
            if row['account_id']!=aid or row['tenant_id']!=u['tenant_id']:
                raise HTTPException(409,'sandbox_busy')
            if row['grant_version']==b['grant_version']:
                return summary(row)
        if not mock_api('GET','/v1/phone-numbers',{}).get('sandbox'):
            raise HTTPException(409,'sandbox_unavailable')
        session=mock_api('POST','/v1/whatsapp/sandbox/sessions',{'phone':'+'+PHONE})['session']
        db.execute("""INSERT INTO channel_sandbox VALUES(?,?,?,?,?,?,NULL,?)
            ON CONFLICT(workspace_id) DO UPDATE SET tenant_id=excluded.tenant_id,account_id=excluded.account_id,
            session_id=excluded.session_id,recipient=excluded.recipient,expires_at=excluded.expires_at,
            activated_at=NULL,grant_version=excluded.grant_version""",
            (p['workspace_id'],u['tenant_id'],aid,session['id'],PHONE,clock+600,b['grant_version']))
        audit(db,u,'zernio.sandbox.pending',aid)
        return summary(lookup(db,u['tenant_id'],aid))


def lookup(db,tid,aid):
    return one(db,'SELECT * FROM channel_sandbox WHERE tenant_id=? AND account_id=?',(tid,aid))


def summary(row):
    if not row:
        return {'state':'inactive','attachments':False,'recipient':None}
    return {'state':'expired' if row['expires_at']<=int(time.time()) else
            'active' if row['activated_at'] else 'pending','recipient':'••• '+row['recipient'][-4:],
            'expires_at':row['expires_at'],'attachments':False}


def activate(db,account,event):
    clock=int(time.time())
    db.execute("""UPDATE channel_sandbox SET activated_at=?,expires_at=?
        WHERE tenant_id=? AND account_id=? AND recipient=? AND activated_at IS NULL
        AND expires_at>? AND grant_version=? AND expires_at-600<=?""",
        (clock,clock+7*86400,account['tenant_id'],account['id'],event['user'],clock,event['grant'],event['at']))


def reserve(db,tid,period,metric,maximum):
    result=db.execute("""INSERT INTO service_usage_counters VALUES(?,?,?,1)
        ON CONFLICT(tenant_id,period,metric) DO UPDATE SET used=service_usage_counters.used+1
        WHERE service_usage_counters.used<?""",(tid,period,metric,maximum))
    if not result.rowcount:
        raise HTTPException(429,'sandbox_limit')


def authorize(db,account,ticket,payload,*,enqueue=False):
    zernio.local_only()
    tid,aid=account['tenant_id'],account['id']
    row=lookup(db,tid,aid)
    link=one(db,"""SELECT b.*,p.enabled,a.state,a.channel,p.revision FROM channel_bindings b
        JOIN channel_profiles p ON p.tenant_id=b.tenant_id JOIN service_accounts a ON a.id=b.account_id
        WHERE b.tenant_id=? AND b.account_id=?""",(tid,aid))
    from . import zernio_phone
    number=zernio_phone.lookup(db,tid,aid)
    if number:
        if not link or link['channel']!='whatsapp' or link['transfer_stage']!='source':
            raise HTTPException(409,'phone_unavailable')
        return zernio_phone.authorize(db,link,number,ticket,payload,enqueue)
    if (not link or link['channel']!='whatsapp' or zernio.decision(link,'dm.reply')!='eligible'
            or summary(row)['state']!='active' or row['grant_version']!=link['grant_version']):
        raise HTTPException(409,'sandbox_inactive')
    if payload.get('kind') not in ('text','interactive') or payload.get('agent_id') or payload.get('flow_run_id'):
        raise HTTPException(409,'unsupported_sandbox_message')
    if payload['kind']=='interactive':
        item=payload['interactive']
        if item['type']!='button' or item.get('header') or item.get('footer'):
            raise HTTPException(409,'unsupported_sandbox_message')
    target=one(db,"""SELECT i.provider_user_id,t.external_thread FROM service_identities i
        JOIN service_tickets k ON k.identity_id=i.id AND k.tenant_id=i.tenant_id
        JOIN service_messages m ON m.ticket_id=k.id AND m.account_id=i.account_id AND m.direction='in'
        JOIN channel_items c ON c.tenant_id=i.tenant_id AND c.account_id=i.account_id AND c.platform_id=m.provider_id
        JOIN channel_threads t ON t.tenant_id=i.tenant_id AND t.account_id=i.account_id AND t.id=c.thread_id
        WHERE i.tenant_id=? AND i.account_id=? AND i.id=? AND k.id=? AND c.surface='dm' AND c.imported=0
        ORDER BY m.occurred_at DESC,m.id DESC LIMIT 1""",(tid,aid,ticket['identity_id'],ticket['id']))
    if not target or target['provider_user_id']!=row['recipient']:
        raise HTTPException(409,'sandbox_recipient_mismatch')
    if one(db,"""SELECT id FROM service_consents WHERE tenant_id=? AND identity_id=?
        AND purpose='sandbox_reply' AND revoked_at IS NOT NULL""",(tid,ticket['identity_id'])):
        raise HTTPException(409,'sandbox_consent_revoked')
    clock=int(time.time())
    binding=[row['session_id'],link['revision'],link['grant_version'],target['external_thread']]
    if enqueue:
        if one(db,'''SELECT o.id FROM service_outbox o JOIN service_messages m ON m.id=o.message_id
            WHERE m.tenant_id=? AND m.ticket_id=? AND o.state='unknown' LIMIT 1''',(tid,ticket['id'])):
            raise HTTPException(409,'reconcile_before_retry')
        payload['sandbox']=binding
        reserve(db,tid,str(clock//86400),'sandbox_day',50)
        reserve(db,tid,row['session_id'],'sandbox_run',10)
    elif payload.get('sandbox')!=binding:
        raise HTTPException(409,'sandbox_session_changed')
    return link,target['external_thread']


def dispatch(db,account,ticket,payload,body):
    link,thread=authorize(db,account,ticket,payload)
    request={'accountId':link['external_account'],'message':body}
    if payload['kind']=='interactive':
        request['buttons']=[{'title':b['title'],'payload':b['id']} for b in payload['interactive']['buttons']]
    return '/v1/inbox/conversations/'+quote(thread,safe='')+'/messages',request


@router.post('/api/v2/zernio/sandbox/{aid}/simulate-reply')
def simulate_reply(aid:str,u=Depends(user)):
    """Local fixture producer only. Activation still requires successful queue processing."""
    from .zernio_events import enqueue
    admin(u)
    with transaction() as db:
        profile(db,u)
        bound=zernio.binding(db,u,aid)
        session=lookup(db,u['tenant_id'],aid)
        if (summary(session)['state']!='pending' or session['grant_version']!=bound['grant_version']
                or zernio.decision(bound,'dm.read')!='eligible'):
            raise HTTPException(409,'sandbox_inactive')
        key='fixture-'+session['session_id']
        clock=int(time.time())
        enqueue(db,bound,dict(surface='dm',type='message',direction='in',at=clock,
                thread='fixture-'+aid,user=PHONE,name='Sandbox • 0123',id=key,provider_id=key,
                kind='text',body='Sandbox • Test reply',standby=True),key,clock)
        audit(db,u,'zernio.sandbox.simulated_reply',aid)
    return {'queued':True}
