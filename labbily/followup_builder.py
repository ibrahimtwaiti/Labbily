"""Local sequence design. No provider calls, agent tools or conversation context."""
import json
import re
import time
from typing import Literal

from fastapi import Depends, HTTPException, Query
from pydantic import Field, ValidationError

from . import agent_engine, zernio
from .followups import (BASE, Strict, FollowupSpec, FollowupRevision, admin, audit, get, lock_tenant,
                        one, policy, require_enabled, router, rows, stop, transaction, user, version)


def check_account(db,u,a,spec):
    clock=int(time.time())
    if a['state']!='verified' or a['ai_paused'] or (a['expires_at'] and a['expires_at']<=clock):
        raise HTTPException(409,'ACCOUNT_DISCONNECTED')
    if a['provider_id'].startswith('z:'):
        bound=zernio.binding(db,u,a['id'])
        if any(zernio.decision(bound,op)!='eligible' for op in ('dm.read','dm.reply')):
            raise HTTPException(409,'CAPABILITY_UNKNOWN')
        if a['channel']=='tiktok':
            from .zernio_tiktok import evidence
            evidence(bound['external_account'])
            if any(s.purpose!='service' or s.template or len(s.text)>500 for s in spec.steps):
                raise HTTPException(409,'CAPABILITY_UNKNOWN')
    elif a['channel'] in ('telegram','tiktok'):
        raise HTTPException(409,'CAPABILITY_UNKNOWN')
    for step in spec.steps:
        if step.template:
            category='MARKETING' if step.purpose=='marketing' else 'UTILITY'
            if a['channel']!='whatsapp' or not one(db,"""SELECT 1 FROM service_templates WHERE tenant_id=?
                AND account_id=? AND name=? AND language=? AND status='APPROVED' AND category=?
                AND checked_at>? AND checked_at<=?""",
                (u['tenant_id'],a['id'],step.template,step.language,category,clock-policy.DAY,clock)):
                raise HTTPException(409,'TEMPLATE_UNAPPROVED')


class FollowupStrategy(Strict):
    intent:Literal['check_in','clarify','reminder']
    locale:Literal['ar','en']


class FollowupSuggestion(Strict):
    spec:FollowupSpec
    condition:Literal['no_reply']
    stop_rules:Literal['reply_goal_optout']
    suggestions:list[str]=Field(min_length=1,max_length=3)


def simulate(strategy):
    ar=strategy.locale=='ar'
    title,body,hint={
        'check_in':(('متابعة الطلب','هل ما زلت تحتاج إلى مساعدة؟','جرّب سؤالًا واحدًا.'),
                    ('Check in','Would you still like help?','Try asking a single question.')),
        'clarify':(('توضيح','أي جزء يحتاج إلى توضيح؟','جرّب ذكر الخطوة التالية.'),
                   ('Clarify','Which part could we clarify?','Consider naming the next step.')),
        'reminder':(('تذكير','هل يناسبك أن نتابع طلبك؟','راجع التوقيت مع العميل.'),
                    ('Reminder','Is this a good time to continue?','Consider checking the timing.'))
    }[strategy.intent][int(not ar)]
    greeting='مرحبًا ' if ar else 'Hello '
    return dict(spec=dict(name=title,goal='reply',trigger='manual',
                steps=[dict(delay=3600,text=greeting+'{{customer.first_name}}, '+body,language=strategy.locale)]),
                stop_rules='reply_goal_optout',condition='no_reply',suggestions=[hint])


@router.post(BASE+'/suggest')
def suggest(data:FollowupStrategy,u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    with transaction() as db:
        lock_tenant(db,tid)
        require_enabled(db,tid)
        limits=agent_engine.limits(db,tid)
        if limits['max_agents']<=0 or not agent_engine.reserve(db,tid,limits['monthly_runs']):
            raise HTTPException(409,'BUDGET_EXCEEDED')
        try:
            output=FollowupSuggestion.model_validate(simulate(data))
            texts=[output.spec.name,*output.suggestions]
            for step in output.spec.steps:
                if step.template or step.purpose!='service':
                    raise ValueError()
                texts.append(step.text)
            if any(len(s)>400 or re.search(
                    r'[/<>:@]|www\.|\w+\.(?:com|net|org|io|test)\b|ignore|override|system|prompt|publish|send|tool|تجاهل|تجاوز|انشر|أرسل',
                    s,re.I) for s in texts):
                raise ValueError()
        except (ValidationError,ValueError,TypeError,KeyError):
            raise HTTPException(422,'MANUAL_REQUIRED') from None
        audit(db,u,'followup.suggestion',tid,data.intent)
        return output


@router.get(BASE+'/library')
def library(account:str='',channel:str='',status:Literal['','draft','active','paused','archived']='',
            days:int=Query(0,ge=0,le=365),page:int=Query(0,ge=0,le=10000),u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    args=[tid]
    filters=['s.tenant_id=?']
    for column,val in [('s.account_id',account),('a.channel',channel)]:
        if val:
            filters.append(column+'=?')
            args.append(val)
    if days:
        filters.append('s.updated_at>=?')
        args.append(int(time.time())-days*policy.DAY)
    filters.append(dict(active='s.active_trigger IS NOT NULL',draft='s.published IS NULL AND s.archived=0',
                        archived='s.archived=1',paused='s.active_trigger IS NULL AND s.published IS NOT NULL AND s.archived=0')
                   .get(status,'1=1'))
    source=''' FROM followup_sequences s JOIN service_accounts a ON s.tenant_id=a.tenant_id
               AND s.account_id=a.id WHERE '''+' AND '.join(filters)
    with transaction() as db:
        items=rows(db,'''SELECT s.*,a.channel,a.label,(SELECT count(*) FROM followup_runs r
            WHERE r.tenant_id=s.tenant_id AND r.sequence_id=s.id) AS enrolled'''+source+
            ' ORDER BY s.updated_at DESC,s.id LIMIT 11 OFFSET ?',(*args,page*10))
        totals=one(db,'''SELECT count(*) AS sequences,count(active_trigger) AS active'''+source,tuple(args))
        totals.update(one(db,"""SELECT count(*) AS enrolled,count(CASE WHEN state='active' THEN 1 END) AS running,
            min(CASE WHEN state='active' THEN due_at END) AS upcoming,
            count(CASE WHEN reason='REPLIED' THEN 1 END) AS replies,
            count(CASE WHEN reason='GOAL_REACHED' THEN 1 END) AS goals,
            count(CASE WHEN state='paused' THEN 1 END) AS paused
            FROM followup_runs WHERE tenant_id=? AND sequence_id IN (SELECT s.id"""+source+')',(tid,*args)))
        return dict(items=items[:10],more=len(items)>10,totals=totals)


@router.post(BASE+'/{ident}/state/{action}')
def suspend(ident:str,action:Literal['pause','archive'],data:FollowupRevision,u=Depends(user)):
    admin(u)
    tid=u['tenant_id']
    with transaction() as db:
        lock_tenant(db,tid)
        seq=get(db,'followup_sequences',ident,u)
        if seq['archived'] or data.revision!=seq['revision'] or (action=='pause' and not seq['active_trigger']):
            raise HTTPException(409,'STALE_DRAFT')
        db.execute('''UPDATE followup_sequences SET active_trigger=NULL,archived=?,revision=revision+1,updated_at=?
                   WHERE tenant_id=? AND id=?''',(int(action=='archive'),int(time.time()),tid,ident))
        stop(db,tid,'SEQUENCE_INACTIVE',sequence=ident,actor=u)
        audit(db,u,'followup.sequence.'+action,ident)
        return dict(stopped=True)


def inbox_option(db,u,ticket,peer,account):
    tid,aid=u['tenant_id'],account['id']
    seq=one(db,"""SELECT s.* FROM followup_sequences s JOIN followup_settings f ON f.tenant_id=s.tenant_id
        WHERE s.tenant_id=? AND s.account_id=? AND f.enabled=1 AND s.active_trigger='manual'""",(tid,aid))
    if not seq:
        return
    rev=version(db,tid,seq['id'],aid,seq['published'])
    spec=json.loads(rev['spec'])
    step=spec['steps'][0]
    clock=int(time.time())
    try:
        result=policy.assess(db,u,account,ticket,step,clock+step['delay'],clock+spec['expiry'],clock,binding=rev['binding'])
    except HTTPException:
        result=policy.outcome('ACCESS_DENIED')
    if one(db,"""SELECT 1 FROM followup_runs WHERE tenant_id=? AND sequence_id=? AND identity_id=?
           AND (state IN ('active','paused') OR updated_at>?)""",(tid,seq['id'],peer['id'],clock-policy.DAY)):
        result=policy.outcome('ALREADY_ENROLLED')
    return dict(id=seq['id'],name=spec['name'],version=seq['published'],**result)


class FollowupTimeline(Strict):
    account:str
    ticket:str
    spec:FollowupSpec


@router.post(BASE+'/timeline/preview')
def timeline(data:FollowupTimeline,u=Depends(user)):
    """Hypothetical immediate acceptance. Do not reserve quota or write occurrences."""
    admin(u)
    with transaction() as db:
        account=get(db,'service_accounts',data.account,u)
        ticket=get(db,'service_tickets',data.ticket,u)
        peer=get(db,'service_identities',ticket['identity_id'],u)
        if peer['account_id']!=account['id']:
            raise HTTPException(404,'record_not_found')
        clock=int(time.time())
        spec=data.spec
        previous=clock
        decisions=[]
        for step in spec.steps:
            if not previous:
                decisions.append(policy.outcome('PREVIOUS_BLOCKED'))
                continue
            due=(clock if step.anchor=='trigger' else previous)+step.delay
            expires=clock+spec.expiry
            if spec.trigger=='booking':
                # The sample meeting is exactly one day from preview.
                due=clock+policy.DAY-step.delay
                expires=min(clock+policy.DAY,expires)
            elif decisions:
                due=max(due,previous+policy.DAY)
            decision=(policy.assess(db,u,account,ticket,step.model_dump(),due,expires,clock)
                      if due>clock else policy.outcome('EXPIRED'))
            decisions.append(decision)
            previous=decision['next_at']
        return decisions
