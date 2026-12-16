"""Immutable linear follow-ups. Only trusted application events may select a non-manual anchor."""
import json
import os
import re
import time
from typing import Literal

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .main import operation, user
from . import followup_policy as policy
from .db import audit, one, rows, transaction, uid
from .saas import lock_tenant
from .security import digest
from .service_api import get, router
from .zernio_connect import admin

BASE='/api/v2/followups'


class Strict(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True,str_strip_whitespace=True)


class FollowupStep(Strict):
    delay:int=Field(ge=60,le=259199)
    anchor:Literal['trigger','previous']='trigger'
    purpose:Literal['service','marketing']='service'
    text:str=Field(default='',max_length=900)
    template:str=Field(default='',pattern='^[a-z0-9_]{0,120}$')
    language:Literal['ar','en','en_US']='ar'

    @model_validator(mode='after')
    def content(self):
        if bool(self.text)==bool(self.template):
            raise ValueError('choose_one_message')
        literal=re.sub(r'\{\{(customer\.first_name|company\.name|conversation\.channel)\}\}', '',self.text)
        if '{' in literal or '}' in literal or '\x00' in literal:
            raise ValueError('unsupported_variable')
        return self


class FollowupSpec(Strict):
    name:str=Field(min_length=1,max_length=100)
    trigger:Literal['manual','inbound','stage_changed','no_response','booking','workflow']
    goal:Literal['reply','customer','booked']='reply'
    expiry:int=Field(default=259200,ge=61,le=259200)
    steps:list[FollowupStep]=Field(min_length=1,max_length=3)

    @model_validator(mode='after')
    def timeline(self):
        if self.trigger=='booking' and (len(self.steps)!=1 or self.goal=='booked'):
            raise ValueError('one_pre_meeting_reminder')
        due=0
        for step in self.steps:
            if not due and step.anchor=='previous':
                raise ValueError('missing_previous')
            next_due=step.delay+(due if step.anchor=='previous' else 0)
            if not due<next_due<self.expiry:
                raise ValueError('invalid_step_order')
            due=next_due
        return self


class FollowupDraft(Strict):
    account:str
    spec:FollowupSpec
    id:str=''
    revision:int=Field(default=0,ge=0)


class FollowupSettings(Strict):
    enabled:bool
    daily_limit:int=Field(ge=0,le=100,default=10)


class FollowupPreview(Strict):
    account:str
    ticket:str
    step:FollowupStep


class FollowupRevision(Strict):
    revision:int


class FollowupPublish(FollowupRevision):
    reviewed:bool


class FollowupManual(Strict):
    ticket:str
    version:int|None=None


def require_enabled(db,tid):
    if not one(db,'SELECT 1 FROM followup_settings WHERE tenant_id=? AND enabled=1',(tid,)):
        raise HTTPException(409,'DISABLED')


def deny_unsupported(a):
    if a['channel'] not in policy.CHANNELS:
        raise HTTPException(409,'X_MANUAL_ONLY' if a['channel']=='x' else 'CAPABILITY_UNKNOWN')


def stop(db,tid,reason,*,ticket=None,identity=None,account=None,sequence=None,run=None,actor=None,pause=False):
    filters={'ticket_id':ticket,'identity_id':identity,'account_id':account,'sequence_id':sequence,'id':run}
    conditions=''.join(' AND '+key+'=?' for key,v in filters.items() if v is not None)
    args=[tid]+[v for v in filters.values() if v is not None]
    state='paused' if pause else 'stopped'
    pending="state='active'" if pause else "state IN ('active','paused')"
    clock=int(time.time())
    result=db.execute(f"""UPDATE followup_runs SET state=?,reason=?,fence=fence+1,updated_at=?
               WHERE tenant_id=? AND {pending}{conditions} RETURNING id""",(state,reason,clock,*args))
    for item in result.fetchall():
        audit(db,actor or {'tenant_id':tid,'id':None},'followup.'+state,item['id'],reason)


@router.put(BASE+'/settings')
def settings(data:FollowupSettings,u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    with transaction() as db:
        lock_tenant(db,tid)
        db.execute("""INSERT INTO followup_settings VALUES(?,?,?,1) ON CONFLICT(tenant_id) DO UPDATE SET
            enabled=excluded.enabled,daily_limit=excluded.daily_limit,revision=followup_settings.revision+1""",
            (tid,int(data.enabled),data.daily_limit))
        if not data.enabled:
            stop(db,tid,'DISABLED',actor=u)
        audit(db,u,'followup.settings',tid,'enable' if data.enabled else 'disable')
    return data


@router.get(BASE)
def directory(u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    with transaction() as db:
        flags=one(db,'SELECT enabled,daily_limit FROM followup_settings WHERE tenant_id=?',(tid,))
        return dict(zone=one(db,'SELECT timezone FROM tenants WHERE id=?',(tid,))['timezone'],enabled=bool(flags and flags['enabled']),daily_limit=flags['daily_limit'] if flags else 10,
            accounts=rows(db,"""SELECT id,label,channel,state FROM service_accounts
               WHERE tenant_id=? ORDER BY channel,id""",(tid,)),
            conversations=rows(db,"""SELECT t.id,i.name,i.account_id FROM service_tickets t JOIN service_identities i
               ON i.id=t.identity_id AND t.tenant_id=i.tenant_id WHERE t.tenant_id=? AND t.archived_at IS NULL
               ORDER BY t.updated_at DESC,t.id LIMIT 100""",(tid,)),
            sequences=rows(db,"""SELECT id,account_id,draft,revision,published,active_trigger,archived
               FROM followup_sequences WHERE tenant_id=? ORDER BY updated_at DESC,id LIMIT 200""",(tid,)))


@router.post(BASE+'/draft')
def save(data:FollowupDraft,u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    with transaction() as db:
        lock_tenant(db,tid)
        require_enabled(db,tid)
        account=get(db,'service_accounts',data.account,u)
        deny_unsupported(account)
        ident=data.id or uid()
        values=(data.spec.model_dump_json(),int(time.time()),tid,data.account,ident)
        if data.id:
            if not db.execute("""UPDATE followup_sequences SET draft=?,updated_at=?,revision=revision+1
                WHERE tenant_id=? AND account_id=? AND id=? AND archived=0 AND revision=?""",
                (*values,data.revision)).rowcount:
                raise HTTPException(409,'STALE_DRAFT')
        elif data.revision:
            raise HTTPException(422,'NEW_DRAFT_REQUIRED')
        else:
            db.execute("""INSERT INTO followup_sequences(draft,updated_at,tenant_id,account_id,id,revision)
                VALUES(?,?,?,?,?,1)""",values)
        audit(db,u,'followup.draft',ident,str(data.revision+1))
        return dict(id=ident,revision=data.revision+1)


@router.post(BASE+'/{ident}/publish')
def publish(ident:str,data:FollowupPublish,u=Depends(user)):
    from .followup_builder import check_account
    admin(u)
    if not data.reviewed:
        raise HTTPException(422,'REVIEW_REQUIRED')
    tid=u['tenant_id']
    with transaction() as db:
        lock_tenant(db,tid)
        require_enabled(db,tid)
        seq=get(db,'followup_sequences',ident,u)
        if seq['archived'] or seq['revision']!=data.revision:
            raise HTTPException(409,'STALE_DRAFT')
        account=get(db,'service_accounts',seq['account_id'],u)
        deny_unsupported(account)
        spec=FollowupSpec.model_validate_json(seq['draft'])
        check_account(db,u,account,spec)
        if seq['published']==data.revision:
            return dict(version=data.revision)
        if one(db,"""SELECT 1 FROM followup_sequences WHERE tenant_id=? AND account_id=?
               AND active_trigger=? AND id<>?""",(tid,account['id'],spec.trigger,ident)):
            raise HTTPException(409,'DUPLICATE_TRIGGER')
        db.execute('INSERT INTO followup_versions VALUES(?,?,?,?,?,?,?,?)',
            (tid,ident,account['id'],data.revision,seq['draft'],policy.binding_key(db,account),u['id'],int(time.time())))
        db.execute('UPDATE followup_sequences SET active_trigger=?,published=? WHERE id=? AND tenant_id=?',
                   (spec.trigger,data.revision,ident,tid))
        audit(db,u,'followup.published',ident,str(data.revision))
        return dict(version=data.revision)


@router.post(BASE+'/preview')
def preview(data:FollowupPreview,u=Depends(user)):
    admin(u)
    with transaction() as db:
        account=get(db,'service_accounts',data.account,u)
        ticket=get(db,'service_tickets',data.ticket,u)
        peer=get(db,'service_identities',ticket['identity_id'],u)
        if peer['account_id']!=data.account:
            raise HTTPException(404,'record_not_found')
        clock=int(time.time())
        return policy.assess(db,u,account,ticket,data.step.model_dump(),clock+data.step.delay,clock+3*policy.DAY,clock)


def version(db,tid,seq,aid,revision):
    return one(db,"""SELECT * FROM followup_versions WHERE tenant_id=? AND sequence_id=?
               AND account_id=? AND revision=?""",(tid,seq,aid,revision))


def enroll(db,seq,ticket,peer,kind,event_id,anchor,clock):
    tid,aid,sid=seq['tenant_id'],seq['account_id'],seq['id']
    if (ticket['tenant_id']!=tid or peer['tenant_id']!=tid or peer['id']!=ticket['identity_id']
            or aid!=peer['account_id'] or seq['archived'] or seq['active_trigger']!=kind
            or not event_id or (anchor>clock and kind!='booking') or anchor<=0):
        return policy.outcome('INVALID_TRIGGER')
    previous=one(db,"""SELECT * FROM followup_runs WHERE tenant_id=? AND account_id=? AND sequence_id=?
        AND identity_id=? ORDER BY created_at DESC LIMIT 1""",(tid,aid,sid,peer['id']))
    key=digest(json.dumps([kind,ticket['id'],event_id]))
    if previous:
        if previous['event_id']==key:
            return dict(id=previous['id'],reason='DUPLICATE')
        if kind!='manual' or previous['state'] in ('active','paused') or previous['updated_at']>clock-policy.DAY:
            return policy.outcome('ALREADY_ENROLLED')
    rev=version(db,tid,sid,aid,seq['published'])
    author=one(db,"SELECT * FROM users WHERE tenant_id=? AND id=? AND active=1 AND role='admin'",(tid,rev['author_id']))
    if not author:
        return policy.outcome('ACCESS_DENIED')
    account=get(db,'service_accounts',aid,author)
    spec=json.loads(rev['spec'])
    expires=anchor+spec['expiry']
    first=spec['steps'][0]
    due=anchor+first['delay']
    if kind=='booking':
        due=anchor-first['delay']
        expires=min(anchor,clock+spec['expiry'])
        if due<=clock:
            return policy.outcome('EXPIRED')
    decision=policy.assess(db,author,account,ticket,first,due,expires,clock,binding=rev['binding'])
    if not decision['next_at']:
        return decision
    ident=uid()
    added=db.execute("""INSERT INTO followup_runs(id,tenant_id,sequence_id,account_id,version,identity_id,
        ticket_id,recipient_hash,event_id,anchor,due_at,expires_at,state,reason,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?,?) ON CONFLICT DO NOTHING""",
        (ident,tid,sid,aid,seq['published'],peer['id'],ticket['id'],digest(peer['provider_user_id']),key,
         anchor,decision['next_at'],expires,decision['reason'],clock,clock))
    if not added.rowcount:
        return policy.outcome('DUPLICATE')
    audit(db,author,'followup.enrolled',ident,kind+' v'+str(seq['published']))
    return dict(id=ident,**decision)


@router.post(BASE+'/{ident}/enroll')
def manual(ident:str,data:FollowupManual,request:Request,u=Depends(user)):
    admin(u)
    with transaction() as db:
        ticket=get(db,'service_tickets',data.ticket,u,True)
        lock_tenant(db,u['tenant_id'])
        require_enabled(db,u['tenant_id'])
        seq=get(db,'followup_sequences',ident,u)
        if data.version is not None and seq['published']!=data.version:
            raise HTTPException(409,'STALE_DRAFT')
        peer=get(db,'service_identities',ticket['identity_id'],u)
        deny_unsupported(get(db,'service_accounts',peer['account_id'],u))
        clock=int(time.time())
        result=enroll(db,seq,ticket,peer,'manual',operation(request),clock,clock)
        if 'id' not in result:
            raise HTTPException(409,result['reason'])
        if result['reason']!='DUPLICATE':
            touch(db,dict(ticket_id=ticket['id'],tenant_id=u['tenant_id']))
            audit(db,u,'followup.manual',result['id'])
        return result


@router.post(BASE+'/runs/{ident}/stop')
def cancel(ident:str,data:FollowupRevision,u=Depends(user)):
    admin(u)
    with transaction() as db:
        initial=get(db,'followup_runs',ident,u)
        get(db,'service_tickets',initial['ticket_id'],u,True)
        run=get(db,'followup_runs',ident,u,True)
        if run['fence']!=data.revision:
            raise HTTPException(409,'STALE_RUN')
        if run['state'] not in ('active','paused'):
            raise HTTPException(409,'STALE_RUN')
        stop(db,u['tenant_id'],'CANCELLED',run=ident,actor=u)
        touch(db,run)
        return {'id':ident}


def signal(db,tid,ticket_id,kind,event_id,anchor,*,goal=None):
    """Internal only. No browser-supplied event IDs, times or goal evidence."""
    if os.getenv('LABBILY_LOCAL_ONLY')!='1' or os.getenv('VERCEL_ENV'):
        return
    if not one(db,'SELECT 1 FROM followup_settings WHERE tenant_id=?',(tid,)):
        return
    clock=int(time.time())
    ticket=one(db,'SELECT * FROM service_tickets WHERE tenant_id=? AND id=?',(tid,ticket_id))
    if not ticket:
        return
    peer=one(db,'SELECT * FROM service_identities WHERE tenant_id=? AND id=?',(tid,ticket['identity_id']))
    if not peer:
        return
    if kind=='inbound':
        prior=one(db,"""SELECT 1 FROM followup_runs WHERE tenant_id=? AND identity_id=? AND event_id=?""",
                  (tid,peer['id'],digest(json.dumps([kind,ticket_id,event_id]))))
        if prior:
            return
        inbound=one(db,"SELECT body FROM service_messages WHERE id=? AND ticket_id=? AND tenant_id=? AND direction='in'",
                    (event_id,ticket_id,tid))
        if not inbound:
            return
        if inbound['body'].strip().casefold() in ('stop','unsubscribe','إلغاء','توقف','الغاء'):
            db.execute("""UPDATE service_consents SET revoked_at=? WHERE tenant_id=? AND identity_id=?
                AND purpose IN ('followup_service','followup_marketing') AND revoked_at IS NULL""",(clock,tid,peer['id']))
            stop(db,tid,'OPT_OUT',identity=peer['id'])
            return
        from .followup_facts import attribute
        attribute(db,tid,peer['id'],event_id,anchor,clock,'reply')
        stop(db,tid,'REPLIED',identity=peer['id'])
    if goal:
        from .followup_facts import attribute
        attribute(db,tid,peer['id'],event_id,clock if kind=='booking' else anchor,clock,goal)
        for run in rows(db,"""SELECT r.id,v.spec FROM followup_runs r JOIN followup_versions v
                ON r.tenant_id=v.tenant_id AND r.sequence_id=v.sequence_id AND r.version=v.revision
                AND r.account_id=v.account_id WHERE r.tenant_id=? AND r.identity_id=? AND r.state IN ('active','paused')""",
                (tid,peer['id'])):
            if json.loads(run['spec'])['goal']==goal:
                stop(db,tid,'GOAL_REACHED',run=run['id'])
    if not one(db,'SELECT 1 FROM followup_settings WHERE tenant_id=? AND enabled=1',(tid,)):
        return
    seq=one(db,'SELECT * FROM followup_sequences WHERE tenant_id=? AND account_id=? AND active_trigger=?',
            (tid,peer['account_id'],kind))
    if seq and kind!='manual':
        spec=json.loads(version(db,tid,seq['id'],peer['account_id'],seq['published'])['spec'])
        if goal and spec['goal']==goal:
            return policy.outcome('GOAL_REACHED')
        return enroll(db,seq,ticket,peer,kind,event_id,anchor,clock)


@router.get(BASE+'/runs')
def runs(u=Depends(user)):
    from .followup_dispatch import public_summary
    admin(u)
    with transaction() as db:
        return public_summary(db,u['tenant_id'])


@router.post(BASE+'/runs/{ident}/pause')
def pause(ident:str,data:FollowupRevision,u=Depends(user)):
    from .followup_dispatch import move
    admin(u)
    with transaction() as db:
        initial=get(db,'followup_runs',ident,u)
        get(db,'service_tickets',initial['ticket_id'],u,True)
        run=get(db,'followup_runs',ident,u,True)
        if run['state']!='active' or run['fence']!=data.revision:
            raise HTTPException(409,'STALE_RUN')
        move(db,run,'paused','MANUAL',int(time.time()),u)
        touch(db,run)
    return {'id':ident}


@router.post(BASE+'/runs/{ident}/resume')
def resume(ident:str,data:FollowupRevision,u=Depends(user)):
    from .followup_dispatch import context,move
    admin(u)
    clock=int(time.time())
    with transaction() as db:
        run=get(db,'followup_runs',ident,u)
        get(db,'service_tickets',run['ticket_id'],u,True)
        lock_tenant(db,u['tenant_id'])
        run=get(db,'followup_runs',ident,u,True)
        if run['state']!='paused' or run['fence']!=data.revision:
            raise HTTPException(409,'STALE_RUN')
        item=one(db,'SELECT * FROM followup_occurrences WHERE tenant_id=? AND run_id=? AND step=?',
                 (u['tenant_id'],ident,run['step']))
        if item:
            raise HTTPException(409,'REVIEW_OUTBOX')
        due=max(clock+60,run['due_at'])
        *_,decision=context(db,run,clock,at=due)
        move(db,run,'active',decision['reason'],clock,u,due=decision['next_at'])
        touch(db,run)
        return decision


def touch(db,run):
    db.execute('UPDATE service_tickets SET version=version+1 WHERE id=? AND tenant_id=?',
               (run['ticket_id'],run['tenant_id']))


def meeting(db,tid,contact,task,at):
    # One explicit meeting on a verified linked contact. No recurring/bulk task fan-out.
    if not one(db,'SELECT 1 FROM followup_settings WHERE tenant_id=? AND enabled=1',(tid,)):
        return
    records=rows(db,"""SELECT t.id FROM service_tickets t JOIN service_identities i
        ON t.identity_id=i.id AND t.tenant_id=i.tenant_id WHERE i.tenant_id=? AND i.customer_id=?
        AND i.verified_at IS NOT NULL AND t.status NOT IN ('closed','resolved')
        AND t.archived_at IS NULL ORDER BY t.updated_at DESC,t.id LIMIT 2""",(tid,contact))
    if len(records)==1:
        signal(db,tid,records[0]['id'],'booking',task,at,goal='booked')


@router.post(BASE+'/runs/{ident}/recover')
def recover(ident:str,data:FollowupRevision,u=Depends(user)):
    """Deliberate requeue for a confirmed rejection only. Never reset uncertain dispatches."""
    from .followup_dispatch import context,move,locked
    admin(u)
    tid=u['tenant_id']
    clock=int(time.time())
    with transaction() as db:
        run=get(db,'followup_runs',ident,u)
        item=one(db,'SELECT * FROM followup_occurrences WHERE tenant_id=? AND run_id=? AND step=?',
                 (tid,ident,run['step']))
        if not item:
            raise HTTPException(409,'NO_SAFE_RETRY')
        job=one(db,'SELECT * FROM service_outbox WHERE tenant_id=? AND message_id=?'+locked(db),(tid,item['message_id']))
        get(db,'service_tickets',run['ticket_id'],u,True)
        lock_tenant(db,tid)
        run=get(db,'followup_runs',ident,u,True)
        if (not job or run['fence']!=data.revision or run['state']!='paused' or job['state']!='dead'
                or job['error'] not in ('rate_limited','connection_failed') or item['state']!='dead'
                or job['attempts']!=5 or job['next_attempt']>clock):
            raise HTTPException(409,'NO_SAFE_RETRY')
        payload=json.loads(job['payload'])
        *_,decision=context(db,run,clock,item['id'],at=clock+60)
        payload['fence']=run['fence']+1
        move(db,run,'active','RECOVERY',clock,u,due=decision['next_at'])
        db.execute("""UPDATE service_outbox SET state='retry',payload=?,next_attempt=?,error=''
                      WHERE id=? AND tenant_id=?""",(json.dumps(payload),decision['next_at'],job['id'],tid))
        db.execute("UPDATE service_messages SET status='retry' WHERE id=? AND tenant_id=?",(job['message_id'],tid))
        db.execute("""UPDATE followup_occurrences SET state='retry',reason='RECOVERY',fence=?,updated_at=?
                      WHERE tenant_id=? AND id=?""",(payload['fence'],clock,tid,item['id']))
        touch(db,run)
        return decision


# Register builder routes only after the domain is ready. Workers can import the
# domain before main imports service_channels on a cold process start.
from . import followup_builder, followup_insights  # noqa: E402,F401
