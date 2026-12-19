"""Durable workflow execution shared by HTTP and standalone workers."""
import json
import time
from datetime import datetime
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from .agent_engine import HUMAN, normalized
from .db import now, one, rows, postgres, transaction, uid, message_id
from . import service, agent_engine, graph_runtime


TERMINAL = {'assign','close','agent'}
SAMPLE_VARIABLES = {
    'customer.first_name':'Sam', 'customer.phone':'+15550100000', 'company.name':'Example',
    'conversation.channel':'whatsapp', 'assigned_agent.name':'Alex',
    'company.business_hours':'09:00–17:00 UTC', 'current_datetime':'2026-01-01T09:00:00Z'
}


def evaluate(group, context):
    rules = group.get('conditions', [])
    if group.get('field'):
        rules = [group, *rules]
    checks = [{'field':r['field'], 'expected':r['value'], 'actual':str(context.get(r['field'],''))}
              for r in rules]
    values = [item['actual'] == item['expected'] for item in checks]
    matched = not checks or (any(values) if group.get('match') == 'any' else all(values))
    return matched, checks


def advance(step, pos, context):
    if step['action']=='condition' and not evaluate(step,context)[0]:
        target=step['otherwise']-1
        if not pos<target<=12:raise HTTPException(409,'invalid_branch_destination')
        return target
    return pos+1


def ticket_context(t, channel, cfg, clock):
    local=datetime.fromtimestamp(clock,ZoneInfo(cfg['timezone']))
    working=(local.weekday() in cfg['workdays'] and cfg['start_hour']<=local.hour<cfg['end_hour']
             and local.date().isoformat() not in cfg['holidays'])
    return {**t,'channel':channel,'office_hours':'yes' if working else 'no'}


def update_contact_step(db, contact, kind, value):
    cid=contact['id']
    profile=one(db,'SELECT stage FROM contact_profiles WHERE contact_id=?',(cid,)) or {'stage':'new'}
    stage=value if kind=='stage' else profile['stage']
    if kind=='tag':
        from .tags import canonical
        joined=canonical(db,contact['tenant_id'],contact['tags']+', '+value)
        if len(joined)>400:raise HTTPException(409,'tag_limit')
        db.execute('UPDATE contacts SET tags=? WHERE id=?',(joined,cid))
    elif stage!=profile['stage']:
        from .report_facts import stage_change
        stage_change(db, contact['tenant_id'], cid, profile['stage'], stage)
    db.execute("""INSERT INTO contact_profiles(contact_id,stage,email,revision) VALUES(?,?,'',1) ON CONFLICT(contact_id)
                  DO UPDATE SET stage=excluded.stage,revision=contact_profiles.revision+1""",(cid,stage))


def on_contact_created(db, tenant, ident, source):
    from .report_facts import contact_event
    contact_event(db, tenant, ident, 'created', 'new', source=source, event_id='created:' + ident)
    from .developer import emit
    emit(db, tenant, 'contact.created', ident, {'contact_id': ident, 'source': source})
    flow=one(db,"SELECT id,published,published_revision,published_gate FROM workspace_flows WHERE tenant_id=? AND active_trigger='contact_created'",(tenant,))
    if flow and graph_runtime.is_graph(flow['published']):
        graph_runtime.start(db,tenant,flow,'contact_created',ident,contact_id=ident,context={'source':source})
        return
    if not flow or not evaluate(json.loads(flow['published_gate']),{'source':source})[0]:return
    if one(db,'SELECT contact_id FROM contact_creation_runs WHERE flow_id=? AND contact_id=?',(flow['id'],ident)):return
    steps=json.loads(flow['published'])
    pos=count=0
    trace=[]
    state,detail='done',''
    db.execute('SAVEPOINT contact_steps')
    try:
        while pos<len(steps):
            step=steps[pos]
            if step['action']!='condition':
                contact=one(db,'SELECT id,tenant_id,tags FROM contacts WHERE tenant_id=? AND id=?',(tenant,ident))
                update_contact_step(db,contact,step['action'],step['value'])
            target=advance(step,pos,{'source':source})
            trace.append({'step':pos+1,'action':step['action'],'next':target+1 if target<len(steps) else None,'state':'done','detail':''})
            pos=target
            count+=1
    except HTTPException as exc:
        db.execute('ROLLBACK TO SAVEPOINT contact_steps')
        state,detail,count='failed',str(exc.detail),0
        for entry in trace:entry['state']='rolled_back'
        trace.append({'step':pos+1,'action':steps[pos]['action'],'state':'failed','detail':detail})
    finally:
        db.execute('RELEASE SAVEPOINT contact_steps')
    db.execute('INSERT INTO contact_creation_runs(flow_id,contact_id,revision,position,state,detail,created_at,trace) VALUES(?,?,?,?,?,?,?,?)',
               (flow['id'],ident,flow['published_revision'],count,state,detail,int(time.time()),json.dumps(trace)))


def trigger(db, tid, ticket_id, kind, event_id, flow_id=None):
    if kind=='stage_changed':
        from .followups import signal
        stage=one(db,'''SELECT p.stage FROM service_tickets t JOIN service_identities i
            ON t.identity_id=i.id AND t.tenant_id=i.tenant_id JOIN contact_profiles p ON p.contact_id=i.customer_id
            WHERE t.tenant_id=? AND t.id=?''',(tid,ticket_id))
        signal(db,tid,ticket_id,kind,event_id,int(time.time()),goal=stage and stage['stage'])
    sql='SELECT * FROM workspace_flows WHERE tenant_id=? AND active_trigger=?'
    flow=one(db,sql+' AND id=?',(tid,kind,flow_id)) if flow_id else one(db,sql,(tid,kind))
    if not flow:return None
    if graph_runtime.is_graph(flow['published']):
        return graph_runtime.start(db,tid,flow,kind,event_id,ticket_id=ticket_id,context={'event_id':event_id})
    previous=one(db,'SELECT id FROM workspace_flow_runs WHERE flow_id=? AND event_id=? AND ticket_id=?',(flow['id'],event_id,ticket_id))
    if previous:return previous['id']
    gate=json.loads(flow['published_gate'])
    if gate:
        ticket=one(db,"""SELECT t.*,a.channel FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id
                   JOIN service_accounts a ON a.id=i.account_id WHERE t.tenant_id=? AND t.id=?""",(tid,ticket_id))
        if not ticket or not evaluate(gate,ticket_context(ticket,ticket['channel'],service.settings(db,tid),time.time()))[0]:
            if kind=='manual':raise HTTPException(409,'trigger_conditions_unmatched')
            return None
    owns=kind=='opened' and any(step['action']=='agent' for step in json.loads(flow['published']))
    inbound_id=event_id if kind=='opened' else None
    if not inbound_id and any(step['action']=='agent' for step in json.loads(flow['published'])):
        last=one(db,"""SELECT id,direction FROM service_messages WHERE tenant_id=? AND ticket_id=? AND direction IN ('in','out')
                      ORDER BY occurred_at DESC,created_at DESC,CASE WHEN direction='out' THEN 0 ELSE 1 END,id DESC LIMIT 1""",(tid,ticket_id))
        if last and last['direction']=='in':inbound_id=last['id']
    db.execute("""INSERT INTO workspace_flow_runs(id,tenant_id,flow_id,ticket_id,event_id,revision,steps,state,created_at,owns_reply,inbound_id)
                  VALUES(?,?,?,?,?,?,?,'pending',?,?,?) ON CONFLICT(flow_id,event_id,ticket_id) DO NOTHING""",
               (uid(),tid,flow['id'],ticket_id,event_id,flow['published_revision'],flow['published'],int(time.time()),int(owns),
                inbound_id))
    run=one(db,'SELECT id FROM workspace_flow_runs WHERE flow_id=? AND event_id=? AND ticket_id=?',(flow['id'],event_id,ticket_id))
    return run['id']


def stop_ticket_runs(db,ticket_id,reason):
    db.execute("UPDATE workspace_flow_runs SET state='stopped',detail=? WHERE ticket_id=? AND state IN ('pending','queued','answer','dispatch')",(reason,ticket_id))
    graph_runtime.stop_ticket(db,ticket_id,reason)
    from .followups import stop
    ticket=one(db,'SELECT tenant_id,status FROM service_tickets WHERE id=?',(ticket_id,))
    if ticket:
        closed=ticket['status'] in ('closed','resolved')
        stop(db,ticket['tenant_id'],'CLOSED' if closed else 'HUMAN_CONTROL',ticket=ticket_id,pause=not closed)


_HANDOVER_TERMS=tuple(normalized(word) for word in HUMAN)


def requests_human(body):
    query=normalized(body)
    return any(word in query for word in _HANDOVER_TERMS)


def on_inbound(db,tid,ticket_id,message_id,body,opened):
    if not one(db,'SELECT id FROM workspace_flows WHERE tenant_id=? AND active_trigger IS NOT NULL LIMIT 1',(tid,)):
        return
    bound=one(db,"""SELECT a.id FROM service_accounts a JOIN service_identities i ON i.account_id=a.id
        JOIN service_tickets t ON t.identity_id=i.id AND t.tenant_id=i.tenant_id
        WHERE t.tenant_id=? AND t.id=? AND a.provider_id LIKE 'z:%'""",(tid,ticket_id))
    if requests_human(body):
        stop_ticket_runs(db,ticket_id,'human_requested')
    elif graph_runtime.on_reply(db,tid,ticket_id,message_id,body):
        # A graph run waiting for this conversation's reply owns the message.
        return True
    else:
        flow=one(db,"SELECT * FROM workspace_flows WHERE tenant_id=? AND active_trigger='message'",(tid,))
        if flow and graph_runtime.is_graph(flow['published']):
            graph_runtime.start(db,tid,flow,'message',message_id,ticket_id=ticket_id,context={'message_id':message_id,'text':body[:4000]})
            if bound:
                return True
    if requests_human(body):
        db.execute("UPDATE service_tickets SET automation_paused=1,status='waiting_internal',version=version+1 WHERE id=? AND automation_paused=0",(ticket_id,))
        stop_ticket_runs(db,ticket_id,'human_requested')
        return
    resumed=db.execute("UPDATE workspace_flow_runs SET state='queued',due_at=0,inbound_id=? WHERE ticket_id=? AND state='answer'",(message_id,ticket_id)).rowcount
    if not resumed:
        dispatch=one(db,"SELECT id,position,steps FROM workspace_flow_runs WHERE tenant_id=? AND ticket_id=? AND state='dispatch'",(tid,ticket_id))
        if dispatch and json.loads(dispatch['steps'])[dispatch['position']-1]['action']=='question':
            key=dispatch['id']+'-'+str(dispatch['position']-1)
            sending=one(db,"SELECT id FROM service_outbox WHERE tenant_id=? AND request_key=? AND state='sending'",(tid,key))
            if sending:
                db.execute('UPDATE workspace_flow_runs SET early_answer_id=? WHERE id=?',(message_id,dispatch['id']))
    if opened and not resumed:trigger(db,tid,ticket_id,'opened',message_id)
    claimed=db.execute("""UPDATE workspace_flow_runs SET inbound_id=? WHERE tenant_id=? AND ticket_id=?
                       AND owns_reply=1 AND state IN ('pending','queued','answer','dispatch')""",(message_id,tid,ticket_id))
    if bound and opened and one(db,"SELECT id FROM workspace_flows WHERE tenant_id=? AND active_trigger='opened'",(tid,)):
        return True
    return bool(claimed.rowcount)


def dispatch_allowed(db,t,p):
    run=one(db,"""SELECT r.state,r.revision,r.owns_reply,f.published_revision,f.active_trigger FROM workspace_flow_runs r
                  JOIN workspace_flows f ON f.id=r.flow_id WHERE r.id=? AND r.ticket_id=? AND f.tenant_id=?""",
            (p['flow_run_id'],t['id'],t['tenant_id']))
    return bool(run and run['state']=='dispatch' and run['active_trigger'] and run['revision']==run['published_revision']
                and (run['owns_reply'] or not one(db,'SELECT agent_id FROM agent_deployments d JOIN service_identities i ON i.account_id=d.account_id WHERE i.id=?',(t['identity_id'],)))
                and not t['assignee_id'] and not t['automation_paused'] and t['snoozed_until']<=int(time.time()))


def perform(db,run,t,step,clock,event):
    from .saas import consume_message
    pos=run['position'];kind=step['action'];value=step['value']
    identity=one(db,'SELECT * FROM service_identities WHERE id=? AND tenant_id=?',(t['identity_id'],t['tenant_id']))
    account=one(db,'SELECT * FROM service_accounts WHERE id=? AND tenant_id=?',(identity['account_id'],t['tenant_id']))
    if account['provider_id'].startswith('z:'):
        from .zernio_automation import access
        if access(db,t)!='local':
            raise HTTPException(409,'manual_control')
    cfg=service.settings(db,t['tenant_id'])
    metadata_after_close = t['status'] in ('closed','resolved') and kind in ('condition','tag','stage','wait')
    if cfg['sending_paused'] or (not metadata_after_close and (t['assignee_id'] or t['automation_paused'] or t['snoozed_until']>clock)):
        raise HTTPException(409,'manual_control')
    if t['status'] in ('closed','resolved') and kind not in ('condition','tag','stage','wait'):
        raise HTTPException(409,'ticket_closed')
    if kind=='condition':
        context=ticket_context(t,account['channel'],cfg,clock)
        if any(rule.get('field')=='inbound_text' for rule in [step,*step.get('conditions',[])]):
            message=one(db,"SELECT body FROM service_messages WHERE tenant_id=? AND ticket_id=? AND id=? AND kind='text' AND direction='in'",(t['tenant_id'],t['id'],run['inbound_id']))
            context['inbound_text']=(message or {}).get('body','')
        event['matched']=evaluate(step,context)[0]
        return advance(step,pos,context),'queued',clock
    if kind=='wait':return pos+1,'queued',clock+int(value)*60
    if kind in ('message','question'):
        if not run['owns_reply'] and one(db,'SELECT agent_id FROM agent_deployments WHERE account_id=?',(account['id'],)):
            raise HTTPException(409,'agent_controls_channel')
        value=agent_engine.render_variables(db,t,account,value)
        if value is None:raise HTTPException(409,'variable_unavailable')
        payload={'kind':'text','flow_run_id':run['id'],'flow_question':kind=='question'}
        service.policy(db,account,t,payload);consume_message(db,t['tenant_id'])
        mid=message_id();key=run['id']+'-'+str(pos)
        db.execute("""INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,kind,body,status,occurred_at,created_at)
                      VALUES(?,?,?,?,'out','text',?,'queued',?,?)""",(mid,t['tenant_id'],t['id'],account['id'],value,clock,clock))
        db.execute("""INSERT INTO service_outbox(id,tenant_id,message_id,request_key,payload_hash,payload,state,created_at)
                      VALUES(?,?,?,?,?,?,'queued',?)""",(uid(),t['tenant_id'],mid,key,key,json.dumps(payload),clock))
        db.execute('UPDATE workspace_flow_runs SET replied_inbound_id=inbound_id WHERE id=?',(run['id'],))
        return pos+1,'dispatch',clock
    if kind=='agent':
        deployed=agent_engine.deployment(db,t['tenant_id'],account['id'])
        if not deployed or deployed['id']!=value or not agent_engine.limits(db,t['tenant_id'])['live_enabled']:
            raise HTTPException(409,'agent_unavailable_on_channel')
        inbound=one(db,"SELECT * FROM service_messages WHERE id=? AND tenant_id=? AND ticket_id=? AND direction='in'",(run['inbound_id'],t['tenant_id'],t['id']))
        if not inbound or inbound['kind']!='text' or inbound['occurred_at']<t['last_customer_at']:
            raise HTTPException(409,'current_text_required')
        if one(db,'SELECT id FROM workspace_flow_runs WHERE ticket_id=? AND replied_inbound_id=?',(t['id'],inbound['id'])):
            raise HTTPException(409,'workflow_already_replied')
        query='SELECT id,agent_id,result FROM agent_runs WHERE tenant_id=? AND ticket_id=? AND inbound_id=?'
        args=(t['tenant_id'],t['id'],inbound['id'])
        invocation=one(db,query,args)
        if not invocation:
            agent_engine.handle_inbound(db,account,t['id'],inbound['id'],inbound['body'],inbound['occurred_at'],expected_agent=value)
            invocation=one(db,query,args)
        if not invocation:raise HTTPException(409,'agent_control_changed')
        if invocation['agent_id']!=value:raise HTTPException(409,'inbound_already_handled')
        event.update(agent_run=invocation['id'],agent_result=invocation['result'])
        return pos+1,'done',clock
    if kind in ('tag','stage'):
        contact=one(db,'SELECT * FROM contacts WHERE id=? AND tenant_id=?'+(' FOR UPDATE' if postgres() else ''),(identity['customer_id'],t['tenant_id']))
        if not contact:raise HTTPException(409,'linked_customer_required')
        update_contact_step(db,contact,kind,value)
    elif kind=='assign':
        assign_ticket(db,t,value,cfg,clock)
        return pos+1,'done',clock
    elif kind=='close':
        db.execute("UPDATE service_tickets SET status='closed',resolution_code=?,resolved_at=?,first_resolved_at=COALESCE(first_resolved_at,?),version=version+1,updated_at=? WHERE id=?",(value,clock,clock,clock,t['id']))
        from .report_facts import ticket_event
        ticket_event(db, t['tenant_id'], t['id'], t, actor_type='workflow')
        return pos+1,'done',clock
    return pos+1,'queued',clock


def assign_ticket(db,t,value,cfg,clock):
    """Hand the conversation to a member, a team or a queue; shared by the linear and graph engines."""
    owner=None
    team=t['team']
    if value.startswith('user:'):
        owner=value[5:]
        member=one(db,"SELECT id,role FROM users WHERE id=? AND tenant_id=? AND active=1 AND role IN ('admin','sales','supervisor')"+
                   (' FOR UPDATE' if postgres() else ''),(owner,t['tenant_id']))
        if not member:raise HTTPException(409,'assignee_unavailable')
        from .access_policy import can_use_account,ticket_account
        if not can_use_account(db,owner,member['role'],ticket_account(db,t['id'])):raise HTTPException(409,'assignee_lacks_channel_access')
        workload=db.execute("SELECT count(*) FROM service_tickets WHERE assignee_id=? AND status NOT IN ('closed','resolved')",(owner,)).fetchone()[0]
        if workload>=cfg['max_active']:raise HTTPException(409,'assignee_at_capacity')
    elif value.startswith('team:'):
        group=one(db,'SELECT name FROM workspace_teams WHERE tenant_id=? AND id=?',(t['tenant_id'],value[5:]))
        if not group:raise HTTPException(409,'team_unavailable')
        team=group['name']
        members={r['user_id'] for r in rows(db,'SELECT user_id FROM workspace_team_members WHERE team_id=?',(value[5:],))}
        from .access_policy import ticket_account
        owner=service.choose_agent(db,t['tenant_id'],{**cfg,'available_agents':[a for a in cfg['available_agents'] if a in members]},ticket_account(db,t['id']),team)
    else:
        team=value
    db.execute("UPDATE service_tickets SET team=?,assignee_id=?,automation_paused=1,status='waiting_internal',version=version+1,updated_at=? WHERE id=?",(team,owner,clock,t['id']))
    from .report_facts import ticket_event
    ticket_event(db, t['tenant_id'], t['id'], t, actor_type='workflow')


def process_flow():
    clock=int(time.time())
    with transaction() as db:
        run=one(db,"""SELECT r.* FROM workspace_flow_runs r WHERE r.due_at<=? AND
                (r.state IN ('queued','dispatch') OR (r.state='pending' AND NOT EXISTS
                (SELECT 1 FROM workspace_flow_runs active WHERE active.ticket_id=r.ticket_id AND active.state IN ('queued','answer','dispatch'))))
                ORDER BY r.due_at,r.created_at,r.id LIMIT 1"""+
                (' FOR UPDATE SKIP LOCKED' if postgres() else ''),(clock,))
        if not run:return False
        t=one(db,'SELECT * FROM service_tickets WHERE id=?'+(' FOR UPDATE SKIP LOCKED' if postgres() else ''),(run['ticket_id'],))
        if not t:return False
        if run['state']=='pending' and one(db,"SELECT id FROM workspace_flow_runs WHERE ticket_id=? AND state IN ('queued','answer','dispatch') LIMIT 1",(t['id'],)):
            return False
        flow=one(db,'SELECT f.*,t.status tenant_status FROM workspace_flows f JOIN tenants t ON t.id=f.tenant_id WHERE f.id=?'+
                 (' FOR SHARE OF f SKIP LOCKED' if postgres() else ''),(run['flow_id'],))
        if not flow:return False
        steps=json.loads(run['steps']);pos=run['position'];due=clock;detail=''
        if flow['tenant_status']=='suspended' or not flow['active_trigger'] or flow['published_revision']!=run['revision']:
            state='stopped'
        elif run['state']=='dispatch':
            out=one(db,'SELECT state,error FROM service_outbox WHERE tenant_id=? AND request_key=?',(t['tenant_id'],run['id']+'-'+str(pos-1)))
            if out and out['state'] in ('queued','retry','sending'):
                state='dispatch';due=clock+15
            elif out and out['state']=='accepted':
                state='answer' if steps[pos-1]['action']=='question' else 'queued'
            else:
                state='blocked';detail=(out or {}).get('error') or 'delivery_unconfirmed'
        elif pos>=len(steps):state='done'
        else:
            event={'step':pos+1,'action':steps[pos]['action'],'at':clock}
            db.execute('SAVEPOINT flow_step')
            try:
                pos,state,due=perform(db,run,t,steps[pos],clock,event)
            except HTTPException as exc:
                db.execute('ROLLBACK TO SAVEPOINT flow_step')
                state='blocked';detail=str(exc.detail)[:150]
            finally:
                db.execute('RELEASE SAVEPOINT flow_step')
            trace=json.loads(run['trace'])
            event.update(next=pos+1 if state=='queued' and pos<len(steps) else None,state=state,detail=detail)
            trace.append(event)
            db.execute('UPDATE workspace_flow_runs SET trace=? WHERE id=?',(json.dumps(trace),run['id']))
        db.execute('UPDATE workspace_flow_runs SET position=?,state=?,due_at=?,detail=? WHERE id=?',(pos,state,due,detail,run['id']))
        return True
