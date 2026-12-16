"""One simulated Embedded Signup number on an authorized WhatsApp account. No QR secrets."""
import json
import secrets
import time
from datetime import datetime,timezone
from typing import Literal

from fastapi import Depends,HTTPException,Request
from pydantic import BaseModel,ConfigDict,Field

from . import zernio, zernio_events as events, zernio_business as business
from .db import audit,one,rows,transaction,postgres
from .main import user
from .security import digest,limit
from .service_api import router
from .zernio_connect import admin,profile,require_source,session_key

BASE='/api/v2/zernio/phone/{aid}'
KIND='zernio_phone'
SOURCES=('whatsapp_business_app','cloud_api','meta_business_agent')


class PhoneIntent(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    mode:Literal['cloud','coexistence']


class PhoneResult(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    state:str=Field(min_length=32,max_length=64)
    decision:Literal['allow','deny','cancel']
    history:bool=False


class PhoneAction(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    action:Literal['activate','history','decline','check','disconnect','incoming','phone_reply','resume','rollback']
    grant:int
    cursor:str=Field('',max_length=32)
    thread:str=Field('',max_length=128)
    changed_at:int=0


def lookup(db,tid,aid):
    return one(db,'SELECT * FROM channel_phone_links WHERE tenant_id=? AND account_id=?',(tid,aid))


def observed(p,bound,mode):
    """Only the server fixture produces ownership, number-info and subscription evidence."""
    zernio.local_only()
    return dict(profile=p['profile_id'],owner=p['tenant_id'],account=bound['external_account'],
                waba='fixture-waba-'+p['profile_id'],number='fixture-number-'+p['profile_id'],
                eligible=True,business_app_eligible=True,registered=True,link='connected',
                subscribed=True,token_valid=True,history='requested',mode=mode)


def identity(db,u,p,b,mode):
    result=observed(p,b,mode)
    if not result.get('registered'):
        raise HTTPException(409,'not_registered')
    if not result.get('number') or result.get('account')!=b['external_account'] or result.get('mode')!=mode:
        raise HTTPException(409,'unverified_number')
    business.signup(db,u,mode,result)
    return result


def account(db,u,aid):
    b=business.link(db,u,aid,'dm.read')
    require_source(b)
    if zernio.decision(b,'dm.reply')!='eligible':
        raise HTTPException(409,'missing_grant')
    return b


def active(row,grant,at):
    return bool(row and row['grant_version']==grant and row['health']=='connected'
                and 0<=at-row['checked_at']<3600)


@router.post(BASE+'/start')
def start(aid:str,data:PhoneIntent,request:Request,u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    with transaction() as db:
        p=profile(db,u)
        b=account(db,u,aid)
        clock=int(time.time())
        limit(db,'phone.start:'+tid,20,600)
        if one(db,'SELECT 1 FROM channel_sandbox WHERE tenant_id=? AND account_id=? AND expires_at>?',(tid,aid,clock)):
            raise HTTPException(409,'sandbox_busy')
        previous=lookup(db,tid,aid)
        if previous and previous['mode']!=data.mode:
            raise HTTPException(409,'mode_pinned')
        evidence=identity(db,u,p,b,data.mode)
        state=secrets.token_urlsafe(32)
        session=session_key(request)
        config=[aid,b['grant_version'],data.mode,digest(evidence['number']),digest(evidence['waba'])]
        db.execute('DELETE FROM meta_data_sessions WHERE kind=? AND tenant_id=? AND (expires_at<=? OR user_id=?)',
                   (KIND,tid,clock,u['id']))
        db.execute("""INSERT INTO meta_data_sessions
            (state_hash,tenant_id,user_id,session_hash,kind,app_id,config_id,api_version,expires_at)
            VALUES(?,?,?,?,?,?,?,?,?)""",(digest(state),tid,u['id'],session,KIND,p['profile_id'],json.dumps(config),
                                        str(p['revision']),clock+120))
        audit(db,u,'phone.intent',aid,data.mode)
        return dict(state=state,expires_in=120,onboarding='business_app' if data.mode=='coexistence' else 'api',
                    simulation=True)


@router.post(BASE+'/complete')
def complete(aid:str,data:PhoneResult,request:Request,u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    with transaction() as db:
        p=profile(db,u)
        row=db.execute("""UPDATE meta_data_sessions SET stage='consumed' WHERE state_hash=? AND kind=?
            AND tenant_id=? AND user_id=? AND session_hash=? AND app_id=? AND api_version=?
            AND stage='started' AND expires_at>? RETURNING config_id""",
            (digest(data.state),KIND,tid,u['id'],session_key(request),p['profile_id'],str(p['revision']),int(time.time()))).fetchone()
        if not row:
            raise HTTPException(403,'expired_signup')
        expected,grant,mode,number,waba=json.loads(row['config_id'])
        audit(db,u,'phone.'+data.decision,expected)
    if data.decision!='allow':
        return {'connected':False}
    with transaction() as db:
        current=profile(db,u)
        b=account(db,u,aid)
        if (expected!=aid or current['profile_id']!=p['profile_id'] or current['revision']!=p['revision']
                or grant!=b['grant_version'] or (mode=='cloud' and data.history)):
            raise HTTPException(409,'stale_grant')
        proof=identity(db,u,current,b,mode)
        if number!=digest(proof['number']) or waba!=digest(proof['waba']):
            raise HTTPException(409,'unverified_number')
        if one(db,'SELECT 1 FROM channel_sandbox WHERE tenant_id=? AND account_id=? AND expires_at>?',(tid,aid,int(time.time()))):
            raise HTTPException(409,'sandbox_busy')
        if one(db,"""SELECT 1 FROM service_outbox o JOIN service_messages m ON m.id=o.message_id AND m.tenant_id=o.tenant_id
               WHERE m.account_id=? AND m.tenant_id=? AND o.state IN ('sending','unknown')""",(aid,tid)):
            raise HTTPException(409,'reconcile_before_retry')
        history='declined' if not data.history else proof.get('history')
        if history not in ('requested','already_synced','refused','declined'):
            history='unavailable'
        previous=lookup(db,tid,aid)
        if previous:
            if (previous['phone_hash'],previous['waba_hash'],previous['mode'])!=(number,waba,mode):
                raise HTTPException(409,'number_pinned')
            db.execute("""UPDATE channel_phone_links SET grant_version=?,health='setup',checked_at=?,history=?
                         WHERE tenant_id=? AND account_id=?""",(grant+1,int(time.time()),history,tid,aid))
        elif not db.execute("""INSERT INTO channel_phone_links VALUES(?,?,?,?,?,?,'setup',?,?)
                 ON CONFLICT DO NOTHING""",(tid,aid,grant+1,mode,number,waba,int(time.time()),history)).rowcount:
            raise HTTPException(409,'number_pinned')
        fence(db,tid,aid,'PHONE_SETUP')
        return summary(db,u,aid)


def fence(db,tid,aid,reason):
    from .followups import stop
    stop(db,tid,reason,account=aid)
    db.execute('UPDATE channel_bindings SET grant_version=grant_version+1 WHERE tenant_id=? AND account_id=?',(tid,aid))


def summary(db,u,aid):
    tid=u['tenant_id']
    b=zernio.binding(db,u,aid)
    if b['channel']!='whatsapp':
        raise HTTPException(404,'not_whatsapp')
    row=lookup(db,tid,aid)
    if not row:
        return {'mode':None,'grant':b['grant_version']}
    grant=b['grant_version']
    permitted=zernio.decision(b,'dm.read')=='eligible'
    valid=active(row,grant,int(time.time())) and permitted and b['transfer_stage']=='source'
    health=row['health']
    if not valid and health in ('connected','setup') and (health=='connected' or grant!=row['grant_version']):
        health='reverify'
    cursor=one(db,"SELECT cursor_value FROM channel_sync WHERE tenant_id=? AND account_id=? AND surface='dm' AND grant_version=?",
               (tid,aid,grant))
    sources=rows(db,"""SELECT c.send_origin,c.direction,c.imported,c.occurred_at,c.thread_id,o.owner,o.changed_at
            FROM channel_items c LEFT JOIN channel_control o ON o.thread_id=c.thread_id AND c.tenant_id=o.tenant_id
            AND c.account_id=o.account_id WHERE c.tenant_id=? AND c.account_id=? AND c.surface='dm'
            ORDER BY c.occurred_at DESC,c.platform_id DESC LIMIT 20""",(tid,aid)) if permitted else []
    counts=one(db,"""SELECT COUNT(*) AS messages,COUNT(DISTINCT author_ref) AS contacts FROM channel_items
        WHERE tenant_id=? AND account_id=? AND imported=1 AND direction='in'""",(tid,aid)) if permitted else {}
    return dict(mode=row['mode'],grant=grant,health=health,active=valid,checked_at=row['checked_at'],
                history=row['history'],cursor=cursor['cursor_value'] if cursor else '',sources=sources,**counts)


@router.get(BASE)
def status(aid:str,u=Depends(user)):
    admin(u)
    with transaction() as db:
        return summary(db,u,aid)


def fixture(b,mid,origin='',days=0):
    at=datetime.fromtimestamp(time.time()-days*86400,timezone.utc).isoformat()
    chat='phone-demo'
    return dict(event='message.sent' if origin else 'message.received',timestamp=at,
                account=dict(id=b['external_account'],platform='whatsapp'),conversation=dict(id=chat),
                message=dict(id='fixture-'+mid,platformMessageId=mid,conversationId=chat,
                platform='whatsapp',text='Synthetic',sender=dict(id='demo-contact'),
                direction='outgoing' if origin else 'incoming',source=origin,sentAt=at))


def probe(db,u,p,b,row,disconnect):
    tid,aid=u['tenant_id'],b['account_id']
    proof=observed(p,b,row['mode'])
    if disconnect:
        proof['link']='disconnected'
    healthy=(proof.get('link')=='connected' and proof.get('token_valid') is True and proof.get('registered') is True
             and proof.get('subscribed') is True and proof.get('owner')==tid and proof.get('profile')==p['profile_id']
             and proof.get('account')==b['external_account'] and proof.get('mode')==row['mode']
             and proof.get('eligible') is True and (row['mode']=='cloud' or proof.get('business_app_eligible') is True)
             and digest(proof.get('number') or '')==row['phone_hash'] and digest(proof.get('waba') or '')==row['waba_hash'])
    health='connected' if healthy else 'phone_disconnected' if proof.get('link')=='disconnected' else 'unverified'
    if not healthy:
        fence(db,tid,aid,'PHONE_UNAVAILABLE')
    db.execute("UPDATE channel_phone_links SET health=?,checked_at=? WHERE tenant_id=? AND account_id=?",
               (health,int(time.time()),tid,aid))
    return health


@router.post(BASE+'/action')
def perform(aid:str,data:PhoneAction,u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    action=data.action
    with transaction() as db:
        p=profile(db,u)
        b=account(db,u,aid)
        row=lookup(db,tid,aid)
        if not row or data.grant!=b['grant_version'] or row['grant_version']!=data.grant:
            raise HTTPException(409,'fresh_signup_required')
        limit(db,'phone.actions:'+tid,60,600)
        if action in ('check','activate','disconnect'):
            if (action=='activate')!=(row['health']=='setup') or row['health']=='paused':
                raise HTTPException(409,'wrong_stage')
            probe(db,u,p,b,row,action=='disconnect')
        elif action=='rollback':
            fence(db,tid,aid,'PHONE_PAUSED')
            db.execute("UPDATE channel_phone_links SET health='paused' WHERE tenant_id=? AND account_id=?",(tid,aid))
        elif not active(row,data.grant,int(time.time())):
            raise HTTPException(409,'recheck_phone')
        elif action=='decline':
            db.execute("UPDATE channel_phone_links SET history='declined' WHERE tenant_id=? AND account_id=?",(tid,aid))
        elif action=='history':
            if row['mode']!='coexistence' or row['history']!='requested' or data.cursor not in ('','page2'):
                raise HTTPException(409,'history_unavailable')
            next_page='done' if data.cursor else 'page2'
            events.sync_page(db,u,aid,'dm',data.grant,data.cursor,next_page,
                             [fixture(b,'prior-'+next_page,days=2 if data.cursor else 1)])
            if next_page=='done':
                db.execute("UPDATE channel_phone_links SET history='partial' WHERE tenant_id=? AND account_id=?",(tid,aid))
        elif action=='resume':
            if not db.execute("""UPDATE channel_control SET owner='app',changed_at=? WHERE tenant_id=? AND account_id=?
                AND thread_id=? AND owner<>'app' AND changed_at=?""",
                (max(data.changed_at+1,int(time.time())),tid,aid,data.thread,data.changed_at)).rowcount:
                raise HTTPException(409,'stale_owner')
            from .zernio_automation import control_changed
            control_changed(db,tid,aid,data.thread,'app')
        else:
            if action=='phone_reply' and row['mode']!='coexistence':
                raise HTTPException(409,'unsupported_phone_action')
            origin='whatsapp_business_app' if action=='phone_reply' else ''
            key='phone-'+action+'-'+str(data.grant)
            event=events.normalize(fixture(b,key,origin))
            events.enqueue(db,b,event,key,int(time.time()))
        audit(db,u,'phone.'+action,aid)
        return summary(db,u,aid)


def authorize(db,link,row,ticket,payload,enqueue):
    from .zernio_sandbox import reserve
    tid,aid=link['tenant_id'],link['account_id']
    clock=int(time.time())
    if (not active(row,link['grant_version'],clock) or link['transfer_stage']!='source'
            or any(zernio.decision(link,op)!='eligible' for op in ('dm.read','dm.reply'))):
        raise HTTPException(409,'phone_unavailable')
    if payload.get('kind')!='text' or payload.get('agent_id') or payload.get('flow_run_id'):
        raise HTTPException(409,'unsupported_phone_action')
    peer=one(db,"""SELECT t.external_thread,c.platform_id,c.status,o.owner,o.changed_at FROM service_messages m
        JOIN channel_items c ON c.account_id=m.account_id AND c.tenant_id=m.tenant_id AND c.platform_id=m.provider_id
        JOIN channel_threads t ON t.id=c.thread_id AND t.account_id=c.account_id AND t.tenant_id=c.tenant_id
        LEFT JOIN channel_control o ON o.thread_id=t.id AND o.tenant_id=t.tenant_id AND o.account_id=t.account_id
        WHERE m.tenant_id=? AND m.account_id=? AND m.ticket_id=? AND m.direction='in'
        AND c.surface='dm' AND c.imported=0 AND c.direction='in'
        ORDER BY m.occurred_at DESC,m.id DESC LIMIT 1""",(tid,aid,ticket['id']))
    if not peer or peer['owner'] not in ('app',None) or peer['status']=='standby':
        raise HTTPException(409,'phone_control')
    if one(db,"""SELECT 1 FROM service_outbox o JOIN service_messages m ON m.id=o.message_id AND m.tenant_id=o.tenant_id
           WHERE m.ticket_id=? AND m.tenant_id=? AND o.state='unknown'""",(ticket['id'],tid)):
        raise HTTPException(409,'reconcile_before_retry')
    proof=[link['revision'],link['grant_version'],peer['external_thread'],peer['platform_id'],peer['changed_at']]
    if enqueue:
        payload['phone']=proof
    elif payload.get('phone')!=proof:
        raise HTTPException(409,'phone_context_changed')
    else:
        reserve(db,tid,str(clock),'phone_second',20)
    return link,peer['external_thread']


def source(db,account,event,thread):
    """Only authoritative outgoing events can change ownership. Late history never does."""
    from .zernio_automation import control_changed
    tid,aid=account['tenant_id'],account['id']
    origin=event.get('source')
    origin=origin if origin in SOURCES else 'unknown'
    db.execute("""UPDATE channel_items SET send_origin=? WHERE tenant_id=? AND account_id=?
        AND surface='dm' AND platform_id=?""",(origin,tid,aid,event['id']))
    if event['imported'] or origin=='cloud_api':
        return
    owner='ai_agent' if origin=='meta_business_agent' else 'other'
    applied=db.execute("""INSERT INTO channel_control VALUES(?,?,?,?,?)
        ON CONFLICT(tenant_id,account_id,thread_id) DO UPDATE SET owner=excluded.owner,changed_at=excluded.changed_at
        WHERE excluded.changed_at>=channel_control.changed_at""",(tid,aid,thread,owner,event['at']))
    if applied.rowcount:
        control_changed(db,tid,aid,thread,owner)
        audit(db,dict(tenant_id=tid,id=None),'phone.control',aid,origin)
