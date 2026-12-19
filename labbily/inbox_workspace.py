import json
import time
from typing import Literal
from fastapi import Depends, HTTPException, Query
from pydantic import Field
from .agent_api import Input, Tiny, manager
from .db import audit, one, rows, transaction, uid
from .main import user
from .security import permit
from .service_api import get, router

class Criteria(Input):
    query:str=Field(default='',max_length=100)
    status:str=Field(default='',max_length=30)
    channel:Literal['', 'whatsapp', 'messenger', 'instagram', 'tiktok', 'snapchat', 'x', 'telegram', 'webchat']=''
    order:Literal['recent','oldest']='recent'
    team:str=Field(default='',max_length=120)
    scope:Literal['all','mine','unread','unassigned','human','snoozed','not_replied','ai','archived']='all'
    assignee:str=Field(default='',max_length=120)
    tag:str=Field(default='',max_length=80)
    stage:str=Field(default='',max_length=64)
    campaign:str=Field(default='',max_length=120)

class View(Input):
    name:Tiny
    criteria:Criteria

class Pick(Input):
    id:Tiny
    version:int=Field(ge=1)

class Change(Input):
    tickets:list[Pick]=Field(min_length=1,max_length=100)
    action:Literal['take','resume','snooze','wake','close','archive','unarchive','assign','read','tag_add','tag_remove']
    until:int=0
    resolution:str=Field(default='',max_length=120)
    assignee_id:str=Field(default='',max_length=120)
    tag:str=Field(default='',max_length=80)
    # Default is all-or-nothing (existing contract); partial=True skips refused items and reports them.
    partial:bool=False

class Draft(Input):
    body:str=Field(default='',max_length=4000)
    direction:Literal['out','note']='out'
    reply_to_id:str=Field(default='',max_length=120)

@router.get('/api/v2/inbox-views')
def views(u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        result=rows(db,'SELECT id,name,criteria FROM inbox_views WHERE user_id=? AND tenant_id=? ORDER BY name,id',(u['id'],u['tenant_id']))
        for item in result:item['criteria']=json.loads(item['criteria'])
        return result

@router.post('/api/v2/inbox-views',status_code=201)
def save(data:View,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        if db.execute('SELECT COUNT(*) FROM inbox_views WHERE user_id=?',(u['id'],)).fetchone()[0]>=25:raise HTTPException(409,'inbox_view_limit')
        ident=uid()
        db.execute('INSERT INTO inbox_views VALUES(?,?,?,?,?)',(ident,u['tenant_id'],u['id'],data.name,data.criteria.model_dump_json()))
        return {'id':ident}

@router.delete('/api/v2/inbox-views/{ident}')
def remove(ident:str,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        db.execute('DELETE FROM inbox_views WHERE id=? AND tenant_id=? AND user_id=?',(ident,u['tenant_id'],u['id']))
    return {'ok':True}

@router.post('/api/v2/tickets/{ident}/seen')
def seen(ident:str,data:dict,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        ticket=get(db,'service_tickets',ident,u,True)
        if ticket['version']!=data.get('version'):return {'recorded':False}
        count=db.execute("SELECT count(*) FROM service_messages WHERE ticket_id=? AND direction='in'",(ident,)).fetchone()[0]
        db.execute('INSERT INTO inbox_seen VALUES(?,?,?,?) ON CONFLICT(ticket_id,user_id) DO UPDATE SET seen_count=excluded.seen_count',
                   (u['tenant_id'],ident,u['id'],count))
        return {'recorded':True}

def _bulk_target(db,u,data):
    """Validate an assignee or tag once for the whole selection."""
    if data.action=='assign' and data.assignee_id:
        member=one(db,"SELECT id,role FROM users WHERE id=? AND tenant_id=? AND active=1 AND role IN ('admin','supervisor','sales')",(data.assignee_id,u['tenant_id']))
        if not member:raise HTTPException(422,'assignee_requires_inbox_access')
        return member
    if data.action in ('tag_add','tag_remove') and not data.tag.strip():raise HTTPException(422,'tag_required')
    return None

def _apply(db,u,data,item,t,clock,member):
    """One item of an inbox action; raises HTTPException before writing when the item is refused."""
    if data.action=='take':
        db.execute("UPDATE service_tickets SET assignee_id=?,automation_paused=1,status='in_progress',resolved_at=NULL,snoozed_until=0 WHERE id=?",(u['id'],item.id))
    elif data.action=='resume':
        if one(db,"""SELECT 1 FROM service_identities i JOIN service_accounts a
                ON a.id=i.account_id AND a.tenant_id=i.tenant_id
                WHERE i.id=? AND i.tenant_id=? AND a.channel IN ('x','telegram') AND a.provider_id LIKE 'z:%'""",
               (t['identity_id'],u['tenant_id'])):
            raise HTTPException(409,'human_text_only')
        if t['status'] in ('closed','resolved'):raise HTTPException(409,'reopen_ticket_before_reply')
        db.execute("UPDATE service_tickets SET assignee_id=NULL,automation_paused=0,snoozed_until=0 WHERE id=?",(item.id,))
    elif data.action=='close':
        db.execute("UPDATE service_tickets SET status='closed',resolution_code=?,resolved_at=?,first_resolved_at=COALESCE(first_resolved_at,?),automation_paused=1 WHERE id=?",(data.resolution,clock,clock,item.id))
    elif data.action in ('archive','unarchive'):
        db.execute('UPDATE service_tickets SET archived_at=? WHERE id=?',(clock if data.action=='archive' else None,item.id))
    elif data.action=='assign':
        from .access_policy import can_use_account,ticket_account
        if member and member['id']!=t['assignee_id'] and not can_use_account(db,member['id'],member['role'],ticket_account(db,item.id)):
            raise HTTPException(422,'assignee_lacks_channel_access')
        db.execute('UPDATE service_tickets SET assignee_id=?,automation_paused=? WHERE id=?',(member['id'] if member else None,1 if member else t['automation_paused'],item.id))
        if member and member['id']!=t['assignee_id'] and member['id']!=u['id']:
            from .access_policy import notify
            notify(db,member['id'],'محادثة جديدة مسندة إليك / Conversation assigned to you',item.id,'assignment','assign:'+item.id+':'+str(item.version+1))
    elif data.action=='read':
        count=db.execute("SELECT count(*) FROM service_messages WHERE ticket_id=? AND direction='in'",(item.id,)).fetchone()[0]
        db.execute('INSERT INTO inbox_seen VALUES(?,?,?,?) ON CONFLICT(ticket_id,user_id) DO UPDATE SET seen_count=excluded.seen_count',(u['tenant_id'],item.id,u['id'],count))
        return False
    elif data.action in ('tag_add','tag_remove'):
        contact=one(db,'SELECT c.id,c.tags FROM service_identities i JOIN contacts c ON c.id=i.customer_id AND c.tenant_id=i.tenant_id WHERE i.id=? AND i.tenant_id=?',(t['identity_id'],u['tenant_id']))
        if not contact:raise HTTPException(422,'conversation_has_no_contact')
        from .tags import canonical,split
        key=data.tag.strip().casefold()
        current=[part for part in split(contact['tags']) if part.casefold()!=key]
        value=canonical(db,u['tenant_id'],', '.join(current+([data.tag.strip()] if data.action=='tag_add' else [])))
        db.execute('UPDATE contacts SET tags=? WHERE id=? AND tenant_id=?',(value,contact['id'],u['tenant_id']))
        return False
    else:
        db.execute('UPDATE service_tickets SET snoozed_until=? WHERE id=?',(data.until if data.action=='snooze' else 0,item.id))
    return True

@router.post('/api/v2/inbox-actions')
def update(data:Change,u=Depends(user)):
    """IN-11: bulk and single inbox actions with a per-item report.

    Each item is checked (access, version, state) before anything is written for it. By default
    one refused item cancels the whole request; with ``partial`` it is reported and skipped
    while the others apply in the same transaction.
    """
    permit(u,'inbox')
    if len(data.tickets)>1 or data.action in ('resume','close','assign','archive','unarchive'):manager(u)
    if len({t.id for t in data.tickets})!=len(data.tickets):raise HTTPException(422,'duplicate_ticket')
    clock=int(time.time())
    if data.action=='snooze' and not clock<data.until<=clock+366*86400:raise HTTPException(422,'future_snooze_required')
    if data.action=='close' and not data.resolution.strip():raise HTTPException(422,'resolution_code_required')
    report=[]
    with transaction() as db:
        member=_bulk_target(db,u,data)
        for item in sorted(data.tickets,key=lambda item:item.id):
            try:
                t=get(db,'service_tickets',item.id,u,True)
                if t['version']!=item.version:raise HTTPException(409,'ticket_changed_reload_before_action')
                changed=_apply(db,u,data,item,t,clock,member)
            except HTTPException as exc:
                if not data.partial or len(data.tickets)==1:raise
                report.append({'id':item.id,'result':'refused','reason':str(exc.detail) if exc.status_code!=403 else 'record_not_found'})
                continue
            if changed:db.execute('UPDATE service_tickets SET version=version+1,updated_at=? WHERE id=?',(clock,item.id))
            from .report_facts import ticket_event
            ticket_event(db, u['tenant_id'], item.id, t, u['id'])
            if data.action in ('take','close','snooze','assign'):
                from .flow_runtime import stop_ticket_runs
                stop_ticket_runs(db,item.id,'human_control')
            if data.action=='close' and t['status'] not in ('closed','resolved'):
                from .flow_runtime import trigger
                trigger(db,u['tenant_id'],item.id,'closed','status-'+str(item.version+1))
            fresh=one(db,'SELECT status,assignee_id FROM service_tickets WHERE id=?',(item.id,))
            from .developer import emit
            if fresh['status']!=t['status']:emit(db,u['tenant_id'],'conversation.status_changed',item.id,{'conversation_id':item.id,'old_status':t['status'],'new_status':fresh['status']})
            if fresh['assignee_id']!=t['assignee_id']:emit(db,u['tenant_id'],'conversation.owner_changed',item.id,{'conversation_id':item.id,'owner_ref':fresh['assignee_id'],'epoch':item.version+1})
            audit(db,u,'inbox.'+data.action,item.id,data.tag.strip() if data.action.startswith('tag_') else '')
            report.append({'id':item.id,'result':'updated','version':item.version+(1 if changed else 0)})
    return {'updated':sum(1 for r in report if r['result']=='updated'),'items':report}

@router.get('/api/v2/tickets/{ident}/draft')
def draft(ident:str,u=Depends(user)):
    """IN-05: a draft belongs to one member and one conversation of the active organization."""
    permit(u,'inbox')
    with transaction() as db:
        get(db,'service_tickets',ident,u)
        found=one(db,'SELECT body,direction,reply_to_id,updated_at FROM inbox_drafts WHERE ticket_id=? AND user_id=? AND tenant_id=?',(ident,u['id'],u['tenant_id']))
    return found or {'body':'','direction':'out','reply_to_id':None,'updated_at':0}

@router.put('/api/v2/tickets/{ident}/draft')
def save_draft(ident:str,data:Draft,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        get(db,'service_tickets',ident,u)
        if not data.body.strip():
            db.execute('DELETE FROM inbox_drafts WHERE ticket_id=? AND user_id=?',(ident,u['id']))
            return {'saved':False}
        reply=data.reply_to_id or None
        if reply and not one(db,'SELECT id FROM service_messages WHERE id=? AND ticket_id=? AND tenant_id=?',(reply,ident,u['tenant_id'])):reply=None
        db.execute("""INSERT INTO inbox_drafts(tenant_id,ticket_id,user_id,body,direction,reply_to_id,updated_at) VALUES(?,?,?,?,?,?,?)
                      ON CONFLICT(ticket_id,user_id) DO UPDATE SET body=excluded.body,direction=excluded.direction,reply_to_id=excluded.reply_to_id,updated_at=excluded.updated_at""",
                   (u['tenant_id'],ident,u['id'],data.body,data.direction,reply,int(time.time())))
    return {'saved':True}

@router.get('/api/v2/tickets/{ident}/messages')
def older_messages(ident:str,before:str=Query(...,max_length=140),limit:int=Query(50,ge=1,le=100),u=Depends(user)):
    """IN-04: older timeline page keyed by (created_at,id), stable while new messages arrive."""
    permit(u,'inbox')
    stamp,sep,anchor=before.partition('|')
    if not sep or not anchor or not stamp.isdigit() or len(stamp)>16:raise HTTPException(422,'invalid_cursor')
    with transaction() as db:
        get(db,'service_tickets',ident,u)
        found=rows(db,"""SELECT m.*,r.result AS agent_result,r.source_title AS agent_source FROM service_messages m
            LEFT JOIN agent_runs r ON r.note_id=m.id AND r.tenant_id=m.tenant_id
            WHERE m.ticket_id=? AND m.tenant_id=? AND (m.created_at,m.id)<(?,?) ORDER BY m.created_at DESC,m.id DESC LIMIT ?""",
            (ident,u['tenant_id'],int(stamp),anchor,limit+1))
    more=len(found)>limit
    return {'messages':list(reversed(found[:limit])),'more':more}

@router.get('/api/v2/tickets/{ident}/customer-timeline')
def customer_timeline(ident:str,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        ticket=get(db,'service_tickets',ident,u)
        identity=get(db,'service_identities',ticket['identity_id'],u)
        query='''SELECT m.direction,substr(m.body,1,180) AS excerpt,m.occurred_at,
                        a.channel,t.id AS ticket_id,t.status
                 FROM service_tickets t
                 JOIN service_identities i ON i.id=t.identity_id AND i.tenant_id=t.tenant_id
                 JOIN service_accounts a ON a.id=i.account_id AND a.tenant_id=t.tenant_id
                 JOIN service_messages m ON m.ticket_id=t.id AND m.tenant_id=t.tenant_id
                 WHERE t.tenant_id=? AND (i.id=? OR i.customer_id=?)'''
        args=[u['tenant_id'],identity['id'],identity.get('customer_id') or None]
        from .access_policy import ticket_scope
        scope_sql,scope_args=ticket_scope(u);query+=scope_sql;args+=scope_args
        if u['role']=='sales':
            query+=' AND t.assignee_id=?'
            args.append(u['id'])
        return rows(db,query+' ORDER BY m.occurred_at DESC,m.created_at DESC,m.id DESC LIMIT 40',args)


class NewConversation(Input):
    contact_id: str = Field(min_length=1, max_length=120)
    account_id: str = Field(min_length=1, max_length=120)


@router.post('/api/v2/conversations', status_code=201)
def new_conversation(data: NewConversation, u=Depends(user)):
    """IN-12: start or reopen a conversation with a contact on a connected number. One identity per contact,
    number and provider user; an open conversation is returned instead of a duplicate. The reply window decides
    whether the first message must be an approved template (enforced again at send time)."""
    import re
    from .access_policy import can_use_account
    from .db import now, postgres
    permit(u, 'inbox')
    tid, clock = u['tenant_id'], int(time.time())
    with transaction() as db:
        contact = get(db, 'contacts', data.contact_id, u)
        a = get(db, 'service_accounts', data.account_id, u)
        if not can_use_account(db, u['id'], u['role'], a['id']):
            raise HTTPException(404, 'not_found')
        if a['state'] != 'verified':
            raise HTTPException(409, 'channel_requires_connection_check')
        if a['channel'] != 'whatsapp':
            # Messenger and Instagram only allow replies to conversations the customer started.
            raise HTTPException(409, 'channel_cannot_start_conversations')
        if one(db, 'SELECT contact_id FROM contact_profiles WHERE contact_id=? AND blocked=1', (contact['id'],)):
            raise HTTPException(409, 'contact_messages_blocked')
        identity = one(db, 'SELECT * FROM service_identities WHERE tenant_id=? AND account_id=? AND customer_id=? ORDER BY created_at LIMIT 1', (tid, a['id'], contact['id']))
        if not identity:
            number = re.sub(r'\D', '', contact['phone'] or '')
            if not 8 <= len(number) <= 15:
                raise HTTPException(422, 'contact_phone_required')
            db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,verified_at,created_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(account_id,provider_user_id) DO NOTHING',
                       (uid(), tid, a['id'], number, (contact['name'] or number)[:200], contact['id'], now(), now()))
            identity = one(db, 'SELECT * FROM service_identities WHERE account_id=? AND provider_user_id=?', (a['id'], number))
            if identity['customer_id'] not in (None, contact['id']):
                raise HTTPException(409, 'number_linked_to_another_contact')
            if identity['customer_id'] is None:
                db.execute('UPDATE service_identities SET customer_id=?,verified_at=? WHERE id=?', (contact['id'], now(), identity['id']))
        ticket = one(db, "SELECT * FROM service_tickets WHERE identity_id=? AND tenant_id=? AND status NOT IN ('closed','resolved') ORDER BY created_at DESC LIMIT 1" + (' FOR UPDATE' if postgres() else ''), (identity['id'], tid))
        existing = bool(ticket)
        if not ticket:
            ident = uid()
            db.execute("""INSERT INTO service_tickets(id,tenant_id,identity_id,status,category,team,source,assignee_id,last_customer_at,created_at,updated_at)
                          VALUES(?,?,?,'waiting_customer','general','support',?,?,0,?,?)""", (ident, tid, identity['id'], a['channel'], u['id'] if u['role'] == 'sales' else None, clock, clock))
            ticket = one(db, 'SELECT * FROM service_tickets WHERE id=?', (ident,))
            audit(db, u, 'service.conversation.started', ident)
            from .report_facts import ticket_event
            ticket_event(db, tid, ident, actor=u['id'])
    window = bool(ticket['last_customer_at']) and clock - ticket['last_customer_at'] < 86400
    return {'id': ticket['id'], 'existing': existing, 'window_open': window, 'template_required': not window}


@router.get('/api/v2/conversation-channels')
def conversation_channels(u=Depends(user)):
    """IN-12: the connected numbers this member may start conversations from (channel grants apply)."""
    from .access_policy import can_use_account
    permit(u, 'inbox')
    with transaction() as db:
        found = rows(db, "SELECT id,label,channel FROM service_accounts WHERE tenant_id=? AND state='verified' AND channel='whatsapp' ORDER BY label,id", (u['tenant_id'],))
        return [a for a in found if can_use_account(db, u['id'], u['role'], a['id'])]
