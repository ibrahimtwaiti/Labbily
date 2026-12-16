"""A bounded local job type on the existing worker, never an independent sender."""
import json
import os
import time

import httpx
from fastapi import HTTPException

from . import followups as domain, followup_policy as policy, zernio
from .agent_engine import render_variables
from .db import audit, message_id, one, postgres, rows, transaction, uid
from .saas import consume_message, lock_tenant
from .security import digest
from .service_api import get
from .ticket_signals import wake



def locked(db):
    return ' FOR UPDATE' if postgres() else ''


def move(db,run,state,reason,clock,actor=None,*,due=None,step=None):
    updated=db.execute("""UPDATE followup_runs SET state=?,reason=?,updated_at=?,fence=fence+1,
        due_at=COALESCE(?,due_at),step=COALESCE(?,step)
        WHERE id=? AND tenant_id=? AND fence=?""",
        (state,reason,clock,due,step,run['id'],run['tenant_id'],run['fence']))
    if not updated.rowcount:
        raise HTTPException(409,'STALE_RUN')
    audit(db,actor or dict(tenant_id=run['tenant_id'],id=None),'followup.'+state,run['id'],reason)


def context(db,run,clock,occurrence='',at=None):
    tid,aid=run['tenant_id'],run['account_id']
    rev=domain.version(db,tid,run['sequence_id'],aid,run['version'])
    actor=one(db,"SELECT * FROM users WHERE tenant_id=? AND id=? AND active=1 AND role='admin'",(tid,rev['author_id']))
    if not actor:
        raise HTTPException(409,'ACCESS_DENIED')
    account=get(db,'service_accounts',aid,actor)
    ticket=get(db,'service_tickets',run['ticket_id'],actor)
    if ticket['identity_id']!=run['identity_id']:
        raise HTTPException(409,'RECIPIENT_CHANGED')
    spec=json.loads(rev['spec'])
    step=spec['steps'][run['step']]
    if spec['trigger']=='booking':
        from datetime import datetime, timezone
        due=datetime.fromtimestamp(run['anchor'],timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        candidates=rows(db,"""SELECT a.id FROM tasks a JOIN task_details d ON d.task_id=a.id AND d.tenant_id=a.tenant_id
            JOIN service_identities i ON i.customer_id=a.contact_id AND i.tenant_id=a.tenant_id
            WHERE i.id=? AND i.tenant_id=? AND d.kind='meeting' AND a.status='open' AND a.due_at=?""",
            (run['identity_id'],tid,due))
        if not any(digest(json.dumps(['booking',ticket['id'],row['id']]))==run['event_id'] for row in candidates):
            raise HTTPException(409,'BOOKING_CHANGED')
    if one(db,"""SELECT 1 FROM agent_jobs j JOIN agent_runs ar ON j.tenant_id=ar.tenant_id AND ar.id=j.run_id
              WHERE j.tenant_id=? AND ar.ticket_id=? AND j.state IN ('pending','queued','running','approval','unknown')""",
              (tid,ticket['id'])):
        raise HTTPException(409,'WORKFLOW_CONTROL')
    if one(db,"""SELECT 1 FROM workflow_runs WHERE tenant_id=? AND ticket_id=? AND reply_owner=1
                AND state IN ('queued','running','waiting')""",(tid,ticket['id'])) or one(db,
            """SELECT 1 FROM workspace_flow_runs WHERE tenant_id=? AND ticket_id=? AND owns_reply=1
                AND state IN ('queued','dispatch','answer')""",(tid,ticket['id'])):
        raise HTTPException(409,'WORKFLOW_CONTROL')
    decision=policy.assess(db,actor,account,ticket,step,at or run['due_at'],run['expires_at'],clock,
                           binding=rev['binding'],recipient=run['recipient_hash'],exclude=occurrence)
    if not decision['next_at']:
        raise HTTPException(409,decision['reason'])
    return account,ticket,actor,step,decision


def claim(db,clock):
    # Rotate due tenants, then take the oldest due row. A second worker must recheck after locks.
    candidate=one(db,"""WITH due AS (
          SELECT r.tenant_id,r.id,r.ticket_id,r.due_at FROM followup_runs r
          WHERE r.state='active' AND r.due_at<=? AND NOT EXISTS
            (SELECT 1 FROM followup_occurrences o WHERE o.tenant_id=r.tenant_id AND o.run_id=r.id AND o.step=r.step)
        ), active AS (
          SELECT tenant_id,row_number() OVER (ORDER BY tenant_id) AS slot,count(*) OVER () AS total
          FROM due GROUP BY tenant_id
        )
        SELECT d.* FROM due d JOIN active a ON a.tenant_id=d.tenant_id
        ORDER BY CASE WHEN a.slot=1+COALESCE((SELECT position FROM worker_cursors WHERE name='followup_turn'),0)%a.total
                 THEN 0 ELSE 1 END,d.due_at,d.id LIMIT 1""",(clock,))
    if not candidate:
        return
    tid=candidate['tenant_id']
    if not one(db,"SELECT id FROM service_tickets WHERE tenant_id=? AND id=?"+
               (' FOR UPDATE SKIP LOCKED' if postgres() else ''),(tid,candidate['ticket_id'])):
        return
    lock_tenant(db,tid)
    run=one(db,"SELECT * FROM followup_runs WHERE tenant_id=? AND id=? AND state='active' AND due_at<=?"+
            locked(db),(tid,candidate['id'],clock))
    if not run or one(db,'SELECT id FROM followup_occurrences WHERE tenant_id=? AND run_id=? AND step=?',
                      (tid,run['id'],run['step'])):
        return
    db.execute("""INSERT INTO worker_cursors VALUES('followup_turn',1) ON CONFLICT(name)
        DO UPDATE SET position=worker_cursors.position+1""")
    return run


def queue(db,run,clock):
    policy.reserve_slot(db)
    a,t,actor,step,decision=context(db,run,clock)
    if decision['next_at']>clock:
        move(db,run,'active',decision['reason'],clock,due=decision['next_at'])
        return
    tid,aid=run['tenant_id'],run['account_id']
    key=digest(json.dumps([tid,run['id'],run['version'],run['step']]))
    mid=message_id()
    body=render_variables(db,t,a,step['text']) if step['text'] else step['template']
    payload=dict(followup_id=key,fence=run['fence'],kind='template' if step['template'] else 'text',
                 template=step['template'],language=step['language'],parameters=[])
    if a['provider_id'].startswith('z:'):
        if a['channel']=='whatsapp':
            from .zernio_sandbox import authorize
            authorize(db,a,t,payload,enqueue=True)
        else:
            from .zernio_social import authorize
            authorize(db,a,t,payload,body,enqueue=True)
    consume_message(db,tid)
    db.execute("""INSERT INTO followup_occurrences(id,tenant_id,run_id,step,fence,due_at,state,message_id,claimed_at,updated_at)
        VALUES(?,?,?,?,?,?,'queued',?,?,?)""",(key,tid,run['id'],run['step'],run['fence'],run['due_at'],mid,clock,clock))
    db.execute("""INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,kind,body,status,author_id,
         occurred_at,created_at) VALUES(?,?,?,?,'out',?,?,'queued',?,?,?)""",
         (mid,tid,t['id'],aid,payload['kind'],body,actor['id'],clock,clock))
    db.execute("""INSERT INTO service_outbox(id,tenant_id,message_id,request_key,payload_hash,payload,state,created_at)
         VALUES(?,?,?,?,?,?,'queued',?)""",(uid(),tid,mid,'sf-'+key,key,json.dumps(payload),clock))
    db.execute("UPDATE service_tickets SET version=version+1 WHERE id=? AND tenant_id=?",(t['id'],tid))
    audit(db,actor,'followup.queued',key)


def process_due(clock=None):
    if os.getenv('LABBILY_LOCAL_ONLY')!='1' or os.getenv('VERCEL_ENV'):
        return False
    clock=int(time.time()) if clock is None else clock
    with transaction() as db:
        run=claim(db,clock)
        if not run:
            return False
        db.execute('SAVEPOINT followup_claim')
        try:
            queue(db,run,clock)
        except HTTPException as exc:
            db.execute('ROLLBACK TO SAVEPOINT followup_claim')
            from .followup_facts import fact
            reason=str(exc.detail)
            fact(db,run['tenant_id'],run['id'],run['step'],'blocked',reason,[run['id'],run['step']],clock)
            state='expired' if reason=='EXPIRED' else 'paused' if reason in (
                'HUMAN_CONTROL','WORKFLOW_CONTROL','FREQUENCY_CAP','BUDGET_EXCEEDED','CAMPAIGN_ACTIVE') else 'stopped'
            move(db,run,state,reason,clock)
        db.execute('RELEASE SAVEPOINT followup_claim')
    wake(run['tenant_id'],run['ticket_id'])
    return True


def prepare(db,job,message,payload,clock):
    """Last serialized decision. No external transport is reachable from a follow-up."""
    zernio.local_only()
    tid=job['tenant_id']
    one(db,'SELECT id FROM service_tickets WHERE id=? AND tenant_id=?'+locked(db),(message['ticket_id'],tid))
    lock_tenant(db,tid)
    occurrence=one(db,'SELECT * FROM followup_occurrences WHERE id=? AND tenant_id=? AND message_id=?',
                   (job['followup_ref'],tid,message['id']))
    if not occurrence or payload.get('followup_id')!=occurrence['id'] or occurrence['state'] not in ('queued','retry'):
        raise HTTPException(409,'STALE_OCCURRENCE')
    run=one(db,'SELECT * FROM followup_runs WHERE id=? AND tenant_id=?'+locked(db),(occurrence['run_id'],tid))
    if (run['state']!='active' or run['fence']!=payload.get('fence') or run['fence']!=occurrence['fence']
            or run['step']!=occurrence['step'] or run['due_at']>clock or run['ticket_id']!=message['ticket_id']
            or run['account_id']!=message['account_id']):
        raise HTTPException(409,'STALE_RUN')
    policy.reserve_slot(db)
    a,t,actor,step,decision=context(db,run,clock,occurrence['id'])
    if not decision['eligible']:
        raise HTTPException(409,decision['reason'])
    if (step['template']!=payload.get('template') or step['language']!=payload.get('language')
            or actor['id']!=message['author_id'] or message['kind']!=payload['kind']
            or (step['text'] and render_variables(db,t,a,step['text'])!=message['body'])):
        raise HTTPException(409,'CONTENT_CHANGED')
    db.execute("UPDATE followup_occurrences SET state='dispatching',updated_at=? WHERE id=? AND tenant_id=?",
               (clock,occurrence['id'],tid))
    return a,t


def mock_direct(account,body):
    zernio.local_only()
    if account['channel'] not in ('whatsapp','messenger','instagram') or not body.get('to',body.get('recipient')):
        raise HTTPException(409,'CAPABILITY_UNKNOWN')
    mid='mock-'+uid()
    return httpx.Response(200,json={'messages':[{'id':mid}]} if account['channel']=='whatsapp' else {'message_id':mid})


def settle(db,tid,mid,state,reason,clock):
    item=one(db,'SELECT * FROM followup_occurrences WHERE tenant_id=? AND message_id=?'+locked(db),(tid,mid))
    if not item or item['state'] in ('delivered','read','accepted','failed','cancelled'):
        return
    run=one(db,'SELECT * FROM followup_runs WHERE tenant_id=? AND id=?'+locked(db),(tid,item['run_id']))
    if state=='blocked' and run['state']=='active' and run['fence']==item['fence']:
        from .followup_facts import fact
        fact(db,tid,item['run_id'],item['step'],'blocked',reason,[item['run_id'],item['step']],clock)
    accepted=state=='accepted'
    db.execute("""UPDATE followup_occurrences SET state=?,reason=?,updated_at=?,accepted_at=COALESCE(?,accepted_at)
               WHERE id=? AND tenant_id=?""",(state,reason,clock,clock if accepted else None,item['id'],tid))
    if (run['state']!='active' or item['fence']!=run['fence'] or run['step']!=item['step'] or state=='retry'):
        return
    if not accepted:
        status='paused' if state in ('unknown','dead') else 'stopped'
        move(db,run,status,reason or state,clock)
        return
    spec=json.loads(domain.version(db,tid,run['sequence_id'],run['account_id'],run['version'])['spec'])
    next_step=run['step']+1
    if next_step>=len(spec['steps']):
        move(db,run,'completed','ACCEPTED',clock)
        return
    following=spec['steps'][next_step]
    due=(clock if following['anchor']=='previous' else run['anchor'])+following['delay']
    due=max(clock+policy.DAY,due)
    if due>=run['expires_at']:
        move(db,run,'expired','EXPIRED',clock)
    else:
        move(db,run,'active','DUE',clock,step=next_step,due=due)


def receipt(db,message,status,clock):
    if status not in ('delivered','read','failed'):
        return
    result=db.execute("""UPDATE followup_occurrences SET state=?,updated_at=?
        WHERE message_id=? AND tenant_id=? AND state IN ('accepted','delivered','failed') RETURNING run_id""",
        (status,clock,message['id'],message['tenant_id'])).fetchone()
    if result and status=='failed':
        domain.stop(db,message['tenant_id'],'DELIVERY_FAILED',run=result['run_id'])


def summary(db,tid,ticket=None):
    args=(tid,ticket) if ticket else (tid,)
    return rows(db,"""SELECT r.id,r.ticket_id,r.state,r.fence,r.reason,r.step,r.version,r.due_at,r.expires_at,
        r.updated_at,o.state AS outcome,o.message_id,v.spec FROM followup_runs r
        JOIN followup_versions v ON v.tenant_id=r.tenant_id AND v.account_id=r.account_id
          AND v.sequence_id=r.sequence_id AND v.revision=r.version
        LEFT JOIN followup_occurrences o ON o.run_id=r.id AND o.tenant_id=r.tenant_id AND o.step=r.step
        WHERE r.tenant_id=?"""+(' AND r.ticket_id=?' if ticket else '')+
        ' ORDER BY r.updated_at DESC,r.id LIMIT 100',args)


def public_summary(db,tid,ticket=None):
    items=summary(db,tid,ticket)
    for item in items:
        item['name']=json.loads(item.pop('spec'))['name']
    return items
