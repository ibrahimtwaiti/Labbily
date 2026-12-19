"""Authenticated V2 service APIs; all IDs are tenant-scoped before use."""
import csv
import hashlib
import io
import json
import os
import re
import time
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool
import asyncio
from .access_policy import ticket_scope, require_identity_access
from .ticket_signals import subscribe, wake
from .service_settings import RoutingSettings, integer, save_routing
from .db import transaction, one, rows, audit, now, uid, postgres, message_id
from .main import user, text, choice, operation, assignee, session_hash, session_identity
from .security import permit
from . import service as s, simulation
from .runtime_configuration import value as configured_value

router=APIRouter()

def get(db,table,ident,u,lock=False):
    r=one(db,f'SELECT * FROM {table} WHERE id=? AND tenant_id=?'+(' FOR UPDATE' if lock and postgres() else ''),(ident,u['tenant_id']))
    if not r: raise HTTPException(404,'record_not_found')
    if table=='service_tickets' and u['role']=='sales' and r['assignee_id']!=u['id']: raise HTTPException(403,'ticket_not_assigned')
    if table=='service_tickets':
        from .access_policy import require_ticket
        require_ticket(db,u,ident)
    return r

def version(data,current):
    if type(data.get('version')) is not int or data['version']!=current['version']:
        raise HTTPException(409,'ticket_changed_reload_before_action')

@router.get('/api/v2/accounts')
def accounts(u=Depends(user)):
    from .zernio_connect import directory
    permit(u,'settings')
    with transaction() as db:
        data=rows(db,"""SELECT a.*,g.health token_health,g.checked_at token_checked_at,
            COALESCE(w.subscription_state,p.subscription_state) webhook_state,w.registration_state
            FROM service_accounts a LEFT JOIN meta_grants g ON g.account_id=a.id AND g.tenant_id=a.tenant_id
            LEFT JOIN meta_connections w ON w.account_id=a.id AND w.tenant_id=a.tenant_id
            LEFT JOIN meta_page_connections p ON p.account_id=a.id AND p.tenant_id=a.tenant_id
            WHERE a.tenant_id=? AND a.provider_id NOT LIKE 'z:%' ORDER BY a.created_at""",(u['tenant_id'],))
        simulation = directory(db,u)
    for a in data:
        a['capabilities']=s.capabilities(a['channel']); a['credentials_configured']=bool(s.token(a))
        a['token_ref']='LABBILY_CHANNEL_'+a['id'].upper()+'_TOKEN'
    from .channel_visibility import meta_visible
    return {'accounts':data,'capabilities':[s.capabilities(c) for c in sorted(s.CHANNELS)],'meta':{'visible':meta_visible(u['tenant_id'])},
            **({'simulation':simulation} if simulation else {})}

@router.post('/api/v2/accounts',status_code=201)
def create_account(data:dict,u=Depends(user)):
    permit(u,'settings'); channel=choice(data,'channel',s.CHANNELS); pid=text(data,'provider_id',1,120)
    api_version=text(data,'api_version',1,20)
    if not re.fullmatch(r'[A-Za-z0-9_-]+',pid) or not re.fullmatch(r'v\d+\.\d+',api_version): raise HTTPException(422,'invalid_provider_id_or_version')
    aid=uid(); label=text(data,'label',1,120)
    with transaction() as db:
        from .entitlements import capacity
        capacity(db,u['tenant_id'],'channel',channel)
        if channel in {'whatsapp','instagram','messenger'} and not u.get('provider_delegated'):
            raise HTTPException(409,'use_official_meta_onboarding')
        if channel=='messenger':
            from .entitlements import page_ownership
            page_ownership(db,u['tenant_id'],pid)
        db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',
            (aid,u['tenant_id'],channel,pid,label,api_version,'awaiting_approval' if channel=='tiktok' else 'referral_only' if channel=='snapchat' else 'unverified',now()))
        audit(db,u,'service.account.created',aid,channel)
    return {'id':aid,'token_ref':'LABBILY_CHANNEL_'+aid.upper()+'_TOKEN'}

@router.post('/api/v2/accounts/{ident}/check')
def check_account(ident:str,u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        a=get(db,'service_accounts',ident,u)
        credential=one(db,'SELECT ciphertext,issued_at FROM service_secrets WHERE account_id=?',(ident,))
    if a['state']=='disconnected':raise HTTPException(409,'meta_reauthorization_required')
    try:
        response = s.provider_request(a, 'GET')
        if response.status_code == 429 or response.status_code >= 500:
            raise HTTPException(502, 'connection_check_failed')
        result = response.json()
        if not isinstance(result, dict):
            raise HTTPException(502, 'connection_check_failed')
    except HTTPException: raise
    except Exception: raise HTTPException(502,'connection_check_failed')
    valid=response.status_code==200 and str(result.get('id'))==a['provider_id']
    with transaction() as db:
        current=get(db,'service_accounts',ident,u,True)
        if current['state']=='disconnected' or current['token_ref']!=a['token_ref'] or current['api_version']!=a['api_version'] or credential!=one(db,'SELECT ciphertext,issued_at FROM service_secrets WHERE account_id=?',(ident,)):
            raise HTTPException(409,'meta_connection_changed_retry')
        db.execute('UPDATE service_accounts SET state=?,checked_at=? WHERE id=?',('verified' if valid else 'reauthorize',now(),ident))
        if not valid and current['state']!='reauthorize':
            from .access_policy import alert_channel_reauthorization
            alert_channel_reauthorization(db,ident)
        audit(db,u,'service.account.checked',ident,'verified_asset' if valid else 'failed')
    if not valid: raise HTTPException(409,'asset_verification_failed')
    return {'asset_verified':True,'live_messaging_verified':bool(a['last_inbound_at'] and a['last_outbound_at'])}

@router.post('/api/v2/accounts/{ident}/disconnect')
def disconnect(ident:str,u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        get(db,'service_accounts',ident,u,True)
        from .meta_lifecycle import disconnect_local
        disconnect_local(db,ident,'owner_disconnect')
        audit(db,u,'service.account.disconnected',ident)
    return {'ok':True}

@router.get('/api/webhooks/v2/{channel}')
def verify(channel:str,request:Request):
    if channel not in {'whatsapp','instagram','messenger'}: raise HTTPException(409,'unsupported_webhook')
    secret=configured_value('META_VERIFY_TOKEN'); q=request.query_params
    import hmac
    if secret and q.get('hub.mode')=='subscribe' and hmac.compare_digest(q.get('hub.verify_token','').encode(),secret.encode()): return PlainTextResponse(q.get('hub.challenge',''))
    raise HTTPException(403,'verification_failed')

@router.post('/api/webhooks/v2/{channel}')
async def receive(channel:str,request:Request):
    if channel not in {'whatsapp','instagram','messenger'}: raise HTTPException(409,'unsupported_webhook')
    secret=configured_value('META_APP_SECRET') if channel in {'whatsapp','messenger'} else configured_value('INSTAGRAM_APP_SECRET')
    if not secret: raise HTTPException(503,'app_secret_missing')
    raw=await request.body()
    if not s.valid_signature(raw,request.headers.get('X-Hub-Signature-256',''),secret): raise HTTPException(401,'invalid_signature')
    try:
        payload=json.loads(raw)
        if channel=='messenger':
            from .meta_data import ingest_leads
            ingest_leads(payload)
        count=s.persist_events(channel,payload)
    except (ValueError,KeyError,TypeError,AttributeError): raise HTTPException(400,'invalid_payload')
    return {'received':True,'events':count}

# IN-02 quick filters. Archived conversations leave every view except 'archived'.
SCOPES=('all','mine','unread','unassigned','human','snoozed','not_replied','ai','archived')

@router.get('/api/v2/tickets')
def tickets(q:str='', status:str='', channel:str='', scope:Literal[SCOPES]='all',
            team:str=Query('',max_length=120), order:Literal['recent','oldest']='recent',
            before:str=Query('',max_length=110), limit:int=Query(200,ge=1,le=200),
            assignee:str=Query('',max_length=120), tag:str=Query('',max_length=80), stage:str=Query('',max_length=64),
            since:int=Query(0,ge=0,le=4102444800), until:int=Query(0,ge=0,le=4102444800),
            campaign:str=Query('',max_length=120), u=Depends(user)):
    permit(u,'inbox')
    sql='''SELECT t.*,i.name,i.provider_user_id,a.channel,a.label account_label,
        (SELECT COUNT(*) FROM service_messages m WHERE m.ticket_id=t.id AND m.direction='in')-COALESCE((SELECT seen_count FROM inbox_seen WHERE ticket_id=t.id AND user_id=?),0) AS unread_count,
        (SELECT m.body FROM service_messages m WHERE m.ticket_id=t.id AND m.direction!='note' ORDER BY m.occurred_at DESC,m.created_at DESC,m.id DESC LIMIT 1) AS last_message,
        (SELECT m.direction FROM service_messages m WHERE m.ticket_id=t.id AND m.direction!='note' ORDER BY m.occurred_at DESC,m.created_at DESC,m.id DESC LIMIT 1) AS last_direction,
        EXISTS(SELECT 1 FROM inbox_drafts d WHERE d.ticket_id=t.id AND d.user_id=? AND d.body<>'') AS has_draft,
        (SELECT COALESCE(p.stage,'new') FROM contacts c LEFT JOIN contact_profiles p ON p.contact_id=c.id WHERE c.id=i.customer_id AND c.tenant_id=t.tenant_id) AS contact_stage,
        ag.name AS agent_name FROM service_tickets t
        JOIN service_identities i ON i.id=t.identity_id JOIN service_accounts a ON a.id=i.account_id LEFT JOIN agent_deployments dep ON dep.account_id=a.id LEFT JOIN ai_agents ag ON ag.id=dep.agent_id AND ag.state='published' WHERE t.tenant_id=?'''; args=[u['id'],u['id'],u['tenant_id']]
    if u['role']=='sales': sql+=' AND t.assignee_id=?'; args.append(u['id'])
    from .access_policy import ticket_scope
    scope_sql,scope_args=ticket_scope(u); sql+=scope_sql; args.extend(scope_args)
    if status: sql+=' AND t.status=?'; args.append(status)
    if channel: sql+=' AND a.channel=?'; args.append(channel)
    if scope=='mine': sql+=' AND t.assignee_id=?'; args.append(u['id'])
    if scope=='unassigned': sql+=' AND t.assignee_id IS NULL'
    if scope=='human': sql+=' AND t.automation_paused=1'
    if scope=='snoozed': sql+=' AND t.snoozed_until>?'; args.append(int(time.time()))
    if scope=='ai': sql+=' AND t.automation_paused=0'
    sql+=' AND t.archived_at IS NOT NULL' if scope=='archived' else ' AND t.archived_at IS NULL'
    if team: sql+=' AND t.team=?'; args.append(team)
    # IN-03 advanced filters combine with AND; the same clauses feed the list and its count.
    if assignee=='none': sql+=' AND t.assignee_id IS NULL'
    elif assignee: sql+=' AND t.assignee_id=?'; args.append(assignee)
    if campaign: sql+=' AND t.campaign=?'; args.append(campaign)
    if since: sql+=' AND t.updated_at>=?'; args.append(since)
    if until: sql+=' AND t.updated_at<?'; args.append(until)
    if tag or stage:
        sql+=' AND EXISTS(SELECT 1 FROM contacts c LEFT JOIN contact_profiles p ON p.contact_id=c.id WHERE c.id=i.customer_id AND c.tenant_id=t.tenant_id'
        if tag:
            sql+=" AND (','||LOWER(REPLACE(c.tags,' ',''))||',') LIKE ? ESCAPE '!'"
            args.append('%,'+tag.strip().lower().replace(' ','').replace('!','!!').replace('%','!%').replace('_','!_')+',%')
        if stage: sql+=" AND COALESCE(p.stage,'new')=?"; args.append(stage)
        sql+=')'
    if q:
        pattern='%'+q[:100].lower().replace('!','!!').replace('%','!%').replace('_','!_')+'%'
        sql+=" AND (LOWER(i.name) LIKE ? ESCAPE '!' OR LOWER(i.provider_user_id) LIKE ? ESCAPE '!')"
        args.extend([pattern,pattern])
    if before:
        stamp, sep, ident=before.partition('|')
        if not sep or not ident or not re.fullmatch(r'[0-9]{1,16}',stamp):
            raise HTTPException(422,'invalid_cursor')
        sql+=' AND (t.updated_at,t.id)'+('>' if order=='oldest' else '<')+'(?,?)'
        args.extend([int(stamp),ident])
    sql='SELECT * FROM ('+sql+') AS matching_tickets'
    if scope=='unread': sql+=' WHERE unread_count>0'
    if scope=='not_replied': sql+=" WHERE last_direction='in'"
    sql+=' ORDER BY updated_at ASC,id ASC' if order=='oldest' else ' ORDER BY updated_at DESC,id DESC'
    sql+=' LIMIT ?'; args.append(limit)
    with transaction() as db: return rows(db,sql,args)

# Limit stream comparisons to the same newest timeline window shown in the client.
TICKET_WINDOW = 1000


def stream_state(version, messages):
    pairs = [(message['id'], message['status']) for message in messages]
    fingerprint = hashlib.sha256(json.dumps(pairs, separators=(',', ':')).encode()).hexdigest()
    return {'version': version, 'messages': fingerprint}


MEDIA_KINDS={'image','document','audio','video'}

@router.get('/api/v2/tickets/{ident}')
def ticket(ident:str,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        t=get(db,'service_tickets',ident,u)
        messages = rows(db, """SELECT m.*,r.result AS agent_result,r.source_title AS agent_source
            FROM service_messages m LEFT JOIN agent_runs r ON r.note_id=m.id AND r.tenant_id=m.tenant_id
            WHERE m.ticket_id=? AND m.tenant_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT ?""",
            (ident, u['tenant_id'], TICKET_WINDOW))
        t['stream_state'] = stream_state(t['version'], messages)
        t['messages'] = list(reversed(messages))
        if u['role']=='admin' and not u.get('api_key_id') and simulation.allowed():
            from .followup_dispatch import public_summary
            runs=public_summary(db,u['tenant_id'],ident)
            if runs:
                t['followups']=runs
        t['identity']=get(db,'service_identities',t['identity_id'],u)
        a=get(db,'service_accounts',t['identity']['account_id'],u)
        if u['role']=='admin' and not u.get('api_key_id') and simulation.allowed():
            from .followup_builder import inbox_option
            option=inbox_option(db,u,t,t['identity'],a)
            if option:
                t['followup_option']=option
        t['account']={k:a[k] for k in ('id','channel','label','state')}
        from .media_policy import public_rules
        t['media_rules']=public_rules(a['channel'])
        if a['provider_id'].startswith('z:') and a['channel']=='whatsapp':
            from . import zernio_sandbox,zernio_phone
            phone=zernio_phone.lookup(db,u['tenant_id'],a['id'])
            if phone:
                bound=zernio_phone.zernio.binding(db,u,a['id'])
                try:
                    zernio_phone.authorize(db,bound,phone,t,{'kind':'text'},True)
                    state='eligible'
                except HTTPException:
                    state='unavailable'
                t['social']=dict(state=state,partial=True,audience='dm',limit=4000)
                t['media_rules']={**t['media_rules'],'reply':{},'caption':[]}
            else:
                t['sandbox']=zernio_sandbox.summary(zernio_sandbox.lookup(db,u['tenant_id'],a['id']))
        if a['provider_id'].startswith('z:'):
            from .zernio_automation import handoff
            t['handoff']=handoff(db,t,a['id'])
            from .zernio_events import sync_state
            t['channel_sync']=sync_state(db,u['tenant_id'],a['id'])
        if 'sandbox' in t:
            t['media_rules']={**t['media_rules'],'reply':{},'caption':[]}
        t['reply_window_open']=int(time.time())-t['last_customer_at']<86400
        if a['provider_id'].startswith('z:') and a['channel']!='whatsapp':
            from . import zernio, zernio_social
            bound=zernio.binding(db,u,a['id'])
            if a['channel']!='tiktok':
                zernio_social.granted(bound,'dm')
            window=zernio_social.WINDOW.get(a['channel'])
            t['reply_window_open']=not window or int(time.time())-t['last_customer_at']<window
            t['media_rules']={**t['media_rules'],'reply':{},'caption':[]}
            t['social']={'state':zernio.decision(bound,'dm.reply'),'partial':True,'audience':'dm',
                         'limit':zernio_social.TEXT_LIMIT[a['channel']]}
            if a['channel']=='tiktok':
                from . import zernio_tiktok
                t['social'].update(zernio_tiktok.status(db,bound,t,int(time.time())))
                if t['social']['image']:
                    t['media_rules']['reply']={'image':zernio_tiktok.IMAGES}
        t['attachments']=rows(db,"SELECT id,mime_type,size_bytes,scan_state FROM service_media WHERE ticket_id=? AND tenant_id=? AND scan_state IN ('attached','clean')",(ident,u['tenant_id']))
        # P10.4: a media message names its validated attachment so the bubble can show and download it.
        media={x['id']:x for x in t['attachments']}
        by_id={m['id']:m for m in messages if m.get('kind') in MEDIA_KINDS}
        sent=list(by_id)
        for start in range(0,len(sent),500):
            part=sent[start:start+500]
            for o in rows(db,f"SELECT message_id,payload FROM service_outbox WHERE tenant_id=? AND message_id IN ({','.join('?'*len(part))})",(u['tenant_id'],*part)):
                try: ref=json.loads(o['payload'] or '{}').get('attachment_id')
                except ValueError: ref=None
                if ref in media:
                    by_id[o['message_id']]['attachment']={k:media[ref][k] for k in ('id','mime_type','size_bytes')}
        t['consents']=rows(db,'SELECT * FROM service_consents WHERE identity_id=? AND tenant_id=?',(t['identity_id'],u['tenant_id']))
        t['contact']=one(db,"SELECT c.id,c.name,c.phone,c.tags,COALESCE(s.name,p.stage,'new') stage,COALESCE(p.stage,'new') stage_id,COALESCE(p.revision,0) revision,COALESCE(p.email,'') email FROM contacts c LEFT JOIN contact_profiles p ON p.contact_id=c.id LEFT JOIN contact_stages s ON s.id=p.stage AND s.tenant_id=c.tenant_id WHERE c.id=? AND c.tenant_id=?",(t['identity'].get('customer_id'),u['tenant_id']))
        t['linked_tasks']=rows(db,'SELECT k.title,k.status,k.due_at FROM agent_runs r JOIN tasks k ON k.id=r.task_id AND k.tenant_id=r.tenant_id WHERE r.ticket_id=? AND r.tenant_id=? ORDER BY k.created_at DESC LIMIT 20',(ident,u['tenant_id']))
        return t

@router.patch('/api/v2/tickets/{ident}')
def update_ticket(ident:str,data:dict,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        t=get(db,'service_tickets',ident,u,True); version(data,t)
        status=choice(data,'status',s.STATES); owner=text(data,'assignee_id',0,120) or None
        if owner:
            assignee(db,owner,u)
            agent=one(db,"SELECT role FROM users WHERE id=?",(owner,))
            if agent['role'] not in {'admin','supervisor','sales'}: raise HTTPException(422,'assignee_requires_inbox_access')
            from .access_policy import can_use_account,ticket_account
            if owner!=t['assignee_id'] and not can_use_account(db,owner,agent['role'],ticket_account(db,ident)): raise HTTPException(422,'assignee_lacks_channel_access')
        if u['role']=='sales' and owner!=t['assignee_id']: raise HTTPException(403,'supervisor_assignment_required')
        config=s.settings(db,u['tenant_id'])
        if owner and owner!=t['assignee_id']:
            if postgres(): db.execute('SELECT id FROM users WHERE id=? FOR UPDATE',(owner,))
            load=db.execute("SELECT count(*) FROM service_tickets WHERE assignee_id=? AND status NOT IN ('closed','resolved')",(owner,)).fetchone()[0]
            if load>=config['max_active']: raise HTTPException(409,'assignee_at_capacity')
        resolution=text(data,'resolution_code',0,120)
        if status in {'resolved','closed'} and not resolution: raise HTTPException(422,'resolution_code_required')
        stamp=int(time.time()); resolved=stamp if status in {'resolved','closed'} else None
        if t['resolved_at'] and resolved: resolved=t['resolved_at']
        db.execute('''UPDATE service_tickets SET status=?,assignee_id=?,priority=?,category=?,team=?,branch=?,language=?,summary=?,resolution_code=?,
            automation_paused=?,resolved_at=?,first_resolved_at=COALESCE(first_resolved_at,?),version=version+1,updated_at=? WHERE id=?''',
            (status,owner,choice(data,'priority',{'low','normal','high','urgent'}),text(data,'category',1,80),text(data,'team',1,80),text(data,'branch',0,80),
             choice(data,'language',{'ar','en'}),text(data,'summary',0,2000),resolution,1 if owner else t['automation_paused'],resolved,resolved,stamp,ident))
        followup=data.get('followup_at',t.get('followup_at'))
        if followup is not None and (type(followup) is not int or not 0<=followup<=4102444800):raise HTTPException(422,'invalid_followup_at')
        db.execute('UPDATE service_tickets SET next_action=?,followup_at=?,campaign=? WHERE id=?',(text({**t,**data},'next_action',0,1000),followup,text({**t,**data},'campaign',0,120),ident))
        from .report_facts import ticket_event
        ticket_event(db, u['tenant_id'], ident, t, u['id'])
        from .flow_runtime import stop_ticket_runs, trigger
        if owner or status in ('closed','resolved'):stop_ticket_runs(db,ident,'ticket_updated')
        closed={'closed','resolved'}
        if (status in closed)!=(t['status'] in closed):
            trigger(db,u['tenant_id'],ident,'closed' if status in closed else 'opened','status-'+str(t['version']+1))
        if owner and owner!=t['assignee_id'] and owner!=u['id']:
            from .access_policy import notify
            notify(db,owner,'محادثة جديدة مسندة إليك / Conversation assigned to you',ident,'assignment','assign:'+ident+':'+str(t['version']+1))
        from .developer import emit
        if status!=t['status']:emit(db,u['tenant_id'],'conversation.status_changed',ident,{'conversation_id':ident,'old_status':t['status'],'new_status':status})
        if owner!=t['assignee_id']:emit(db,u['tenant_id'],'conversation.owner_changed',ident,{'conversation_id':ident,'owner_ref':owner,'epoch':t['version']+1})
        audit(db,u,'service.ticket.updated',ident,status)
    wake(u['tenant_id'], ident)
    return {'ok':True,'version':t['version']+1}

@router.post('/api/v2/tickets/{ident}/messages',status_code=201)
def enqueue(ident:str,data:dict,request:Request,u=Depends(user)):
    # R12.2: a message may be a file alone; its text is then empty (a caption, where the channel supports one).
    permit(u,'inbox'); key=operation(request); direction=choice(data,'direction',{'out','note'}); body=text(data,'body',0 if data.get('attachment_id') else 1,4000)
    if '{{' in body or '}}' in body: raise HTTPException(422,'complete_saved_reply_fields')
    p={'kind':choice({**data,'kind':data.get('kind','text')},'kind',{'text','template','image','document','video','audio','interactive'}),'template':text(data,'template',0,120),'language':text(data,'language',0,20),'attachment_id':text(data,'attachment_id',0,120)}
    # Positional values are a list; named values (Meta parameter_format "named") are an object keyed by name.
    def template_values(value):
        items=value if isinstance(value,list) else list(value.values()) if isinstance(value,dict) else None
        if items is None or len(items)>30 or any(not isinstance(v,str) or not 1<=len(v)<=1000 for v in items):raise HTTPException(422,'invalid_template_parameters')
        if isinstance(value,dict) and any(not isinstance(k,str) or not re.fullmatch(r'[a-z_]{1,64}',k) for k in value):raise HTTPException(422,'invalid_template_parameters')
        return value
    p['parameters']=template_values(data.get('parameters',[]))
    p['header_parameters']=template_values(data.get('header_parameters',[]))
    p['header_attachment_id']=text(data,'header_attachment_id',0,120)
    p['button_parameters']=data.get('button_parameters',{})
    if p['kind']=='interactive':
        # P10.8: an interactive session message; the server validates it and assigns the reply ids.
        if direction!='out':raise HTTPException(422,'interactive_requires_reply')
        from .service_templates import interactive_message
        p['interactive']=interactive_message(data.get('interactive')); body=p['interactive']['body']
    reply_to=text(data,'reply_to_id',0,120) or None
    fingerprint=hashlib.sha256(json.dumps({'ticket':ident,'body':body,'direction':direction,'reply_to':reply_to,**({'mention':text(data,'mention_id',1,120)} if direction=='note' and data.get('mention_id') else {}),**p},sort_keys=True).encode()).hexdigest()
    with transaction() as db:
        t=get(db,'service_tickets',ident,u,True)
        old=one(db,'SELECT * FROM service_outbox WHERE tenant_id=? AND request_key=?',(u['tenant_id'],key))
        if old:
            if old['payload_hash']!=fingerprint: raise HTTPException(409,'idempotency_key_reused')
            return {'id':old['message_id'],'status':old['state']}
        version(data,t)
        identity=get(db,'service_identities',t['identity_id'],u); a=get(db,'service_accounts',identity['account_id'],u)
        if p['attachment_id']:
            # The ticket row is locked: one ready upload is claimed by exactly one message, and its kind comes from the
            # stored file, never from the request. A file uploaded for a note is refused for a reply.
            from .service_media import claim
            from .media_policy import kind_of
            p['kind']=kind_of(claim(db,p['attachment_id'],t,direction)['mime_type'])
        elif p['kind'] in MEDIA_KINDS: raise HTTPException(422,'clean_attachment_required')
        if direction=='out':
            s.policy(db,a,t,p)
            if a['provider_id'].startswith('z:'):
                if a['channel']=='whatsapp':
                    from .zernio_sandbox import authorize
                    authorize(db,a,t,p,enqueue=True)
                else:
                    from .zernio_social import authorize
                    if u.get('api_key_id') or reply_to:
                        raise HTTPException(409,'human_text_only')
                    authorize(db,a,t,p,body,enqueue=True)
            from .saas import consume_message
            consume_message(db,u['tenant_id'])
        # IN-08: a reply quotes a message of the same conversation only.
        if reply_to and not one(db,"SELECT id FROM service_messages WHERE id=? AND ticket_id=? AND tenant_id=? AND direction!='note'",(reply_to,ident,u['tenant_id'])):
            raise HTTPException(422,'reply_target_not_in_conversation')
        mid=message_id(); stamp=int(time.time()); state='queued' if direction=='out' else 'internal'
        db.execute('INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,author_id,occurred_at,created_at,kind,reply_to_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            (mid,u['tenant_id'],ident,a['id'],direction,body,state,u['id'],stamp,stamp,p['kind'],reply_to))
        # IN-05: sending ends this member's draft for the conversation.
        db.execute('DELETE FROM inbox_drafts WHERE ticket_id=? AND user_id=?',(ident,u['id']))
        db.execute('INSERT INTO service_outbox(id,tenant_id,message_id,request_key,payload_hash,payload,state,created_at) VALUES(?,?,?,?,?,?,?,?)',
            (uid(),u['tenant_id'],mid,key,fingerprint,json.dumps(p),'queued' if direction=='out' else 'internal',stamp))
        db.execute('UPDATE service_tickets SET version=version+1,automation_paused=1,updated_at=? WHERE id=?',(stamp,ident))
        from .flow_runtime import stop_ticket_runs
        stop_ticket_runs(db,ident,'human_reply')
        if direction=='note':
            mentioned=data.get('mention_id')
            if mentioned:
                receiver=one(db,"SELECT id,role FROM users WHERE tenant_id=? AND id=? AND active=1 AND role IN ('admin','supervisor','sales')",(u['tenant_id'],mentioned))
                if not receiver or (receiver['role']=='sales' and t['assignee_id']!=receiver['id']):raise HTTPException(422,'mention_requires_ticket_access')
                from .access_policy import notify,require_ticket
                try:require_ticket(db,{**receiver,'tenant_id':u['tenant_id']},ident)
                except HTTPException:raise HTTPException(422,'mention_requires_ticket_access') from None
                pref=one(db,'SELECT mentions FROM inbox_preferences WHERE user_id=?',(receiver['id'],))
                if not pref or pref['mentions']:
                    notify(db,receiver['id'],'إشارة في ملاحظة داخلية / Internal mention',ident,'mention','mention:'+mid)
        audit(db,u,'service.message.'+direction,mid)
    wake(u['tenant_id'], ident)
    # R12.2: the composer's send queue posts files one after another and needs the version this message produced.
    return {'id':mid,'status':state,'version':t['version']+1}

@router.post('/api/v2/identities/{ident}/consents')
def consent(ident:str,data:dict,u=Depends(user)):
    permit(u,'inbox'); purpose=choice(data,'purpose',{'template_messages','marketing','identity_link','conversation_automation','followup_service','followup_marketing'}); source=text(data,'source',3,500)
    with transaction() as db:
        identity = get(db, 'service_identities', ident, u)
        require_identity_access(db, u, identity)
        if purpose.startswith('followup_'):
            if type(data.get('revoke',False)) is not bool:
                raise HTTPException(422,'invalid_consent')
            from .zernio_connect import admin
            admin(u)
        if purpose=='conversation_automation':
            from .zernio_connect import admin
            from .zernio import binding
            from .flow_runtime import stop_ticket_runs
            admin(u)
            binding(db,u,identity['account_id'])
            for item in rows(db,'SELECT id FROM service_tickets WHERE tenant_id=? AND identity_id=?',(u['tenant_id'],ident)):
                db.execute('UPDATE service_tickets SET version=version+1 WHERE id=?',(item['id'],))
                if data.get('revoke') is True:
                    stop_ticket_runs(db,item['id'],'consent_revoked')
        if data.get('revoke') is True:
            if purpose in ('followup_service','followup_marketing','marketing','template_messages'):
                from .followups import stop
                stop(db,u['tenant_id'],'OPT_OUT',identity=ident,actor=u)
            db.execute('UPDATE service_consents SET revoked_at=? WHERE tenant_id=? AND identity_id=? AND purpose=? AND revoked_at IS NULL',(int(time.time()),u['tenant_id'],ident,purpose))
        else: db.execute('INSERT INTO service_consents VALUES(?,?,?,?,?,?,NULL)',(uid(),u['tenant_id'],ident,purpose,source,int(time.time())))
        audit(db,u,'service.consent.revoked' if data.get('revoke') is True else 'service.consent.recorded',ident,purpose)
    return {'ok':True}

@router.post('/api/v2/identity-links')
def identity_link(data:dict,u=Depends(user)):
    permit(u,'settings'); left=text(data,'left_id'); right=text(data,'right_id'); evidence=text(data,'evidence',10,1000)
    if left==right: raise HTTPException(422,'different_identities_required')
    with transaction() as db:
        get(db,'service_identities',left,u); get(db,'service_identities',right,u)
        ident=uid(); db.execute('INSERT INTO service_identity_links VALUES(?,?,?,?,?,?,?,NULL)',(ident,u['tenant_id'],left,right,evidence,u['id'],int(time.time())))
        audit(db,u,'service.identity.linked',ident)
    return {'id':ident}

@router.delete('/api/v2/identity-links/{ident}')
def unlink(ident:str,u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        get(db,'service_identity_links',ident,u); db.execute('UPDATE service_identity_links SET revoked_at=? WHERE id=?',(int(time.time()),ident)); audit(db,u,'service.identity.unlinked',ident)
    return {'ok':True}

@router.get('/api/v2/settings')
def get_settings(u=Depends(user)):
    permit(u,'settings')
    with transaction() as db: return s.settings(db,u['tenant_id'])

@router.put('/api/v2/settings')
def put_settings(data:dict,u=Depends(user)):
    permit(u, 'settings')
    return save_routing(u, RoutingSettings.parse(data))

@router.get('/api/v2/replies')
def replies(u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db: return rows(db,'SELECT * FROM service_replies WHERE tenant_id=? ORDER BY title',(u['tenant_id'],))

@router.post('/api/v2/replies',status_code=201)
def create_reply(data:dict,u=Depends(user)):
    permit(u,'inbox')
    if u['role']=='sales': raise HTTPException(403,'supervisor_required')
    with transaction() as db:
        ident=uid(); db.execute('INSERT INTO service_replies VALUES(?,?,?,?,?)',(ident,u['tenant_id'],text(data,'title',1,120),text(data,'body',1,4000),int(time.time()))); audit(db,u,'service.reply.created',ident)
    return {'id':ident}

@router.get('/api/v2/templates')
def templates(u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db: return rows(db,'SELECT * FROM service_templates WHERE tenant_id=?',(u['tenant_id'],))

@router.post('/api/v2/accounts/{ident}/templates/sync')
def sync_templates(ident:str,data:dict,u=Depends(user)):
    permit(u,'settings'); waba=text(data,'business_account_id',1,120)
    if not waba.isdigit(): raise HTTPException(422,'numeric_business_account_id_required')
    with transaction() as db: a=get(db,'service_accounts',ident,u)
    if a['channel']!='whatsapp': raise HTTPException(409,'whatsapp_only')
    # Prove the business-account relationship before accepting its templates.
    try:
        business={**a,'provider_id':waba}
        from .service_templates import pages
        phones=pages(business,'phone_numbers')
        if not any(str(p.get('id'))==a['provider_id'] for p in phones): raise HTTPException(409,'business_account_relationship_not_verified')
        result={'data':pages(business,'message_templates')}
    except HTTPException: raise
    except Exception: raise HTTPException(502,'template_sync_failed')
    with transaction() as db:
        db.execute("UPDATE service_templates SET status='STALE' WHERE account_id=?",(ident,))
        for t in result.get('data',[]):
            category=t.get('category') if t.get('category') in {'UTILITY','MARKETING','AUTHENTICATION'} else ''
            db.execute('''INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at,category) VALUES(?,?,?,?,?,?,?,?,?)
                ON CONFLICT(account_id,name,language) DO UPDATE SET status=excluded.status,components=excluded.components,checked_at=excluded.checked_at,category=excluded.category''',
                (uid(),u['tenant_id'],ident,t['name'],t['language'],t['status'],json.dumps(t.get('components',[])),int(time.time()),category))
        audit(db,u,'service.templates.synced',ident)
    return {'count':len(result.get('data',[])),'partial':bool(result.get('paging',{}).get('next'))}

@router.get('/api/v2/operations')
def operations(u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        return {'inbound':rows(db,'SELECT e.state,count(*) count FROM service_events e JOIN service_accounts a ON a.id=e.account_id WHERE a.tenant_id=? GROUP BY e.state',(u['tenant_id'],)),
            'outbound':rows(db,'SELECT state,count(*) count FROM service_outbox WHERE tenant_id=? GROUP BY state',(u['tenant_id'],)),
            'review':rows(db,"SELECT id,state,error,attempts,created_at FROM service_outbox WHERE tenant_id=? AND state IN ('unknown','blocked','dead','failed') ORDER BY created_at DESC LIMIT 100",(u['tenant_id'],)),
            'overdue_followups':rows(db,"SELECT id,priority,followup_at FROM service_tickets WHERE tenant_id=? AND status NOT IN ('resolved','closed') AND followup_at<? ORDER BY followup_at LIMIT 100",(u['tenant_id'],int(time.time()))),
            'media_jobs':rows(db,"SELECT id,state,error,attempts FROM service_media_jobs WHERE tenant_id=? AND state!='complete'",(u['tenant_id'],)),
            'dead_events':rows(db,"SELECT e.id,e.error,e.attempts FROM service_events e JOIN service_accounts a ON a.id=e.account_id WHERE a.tenant_id=? AND e.state='dead'",(u['tenant_id'],))}

@router.post('/api/v2/events/{ident}/retry')
def retry(ident:str,u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        changed = db.execute("UPDATE service_events SET state='pending',attempts=0,next_attempt=0 "
                             "WHERE id=? AND state='dead' AND account_id IN "
                             "(SELECT id FROM service_accounts WHERE tenant_id=?)", (ident, u['tenant_id']))
        if not changed.rowcount:
            raise HTTPException(404, 'dead_event_not_found')
        audit(db, u, 'service.event.retried', ident)
    return {'ok':True}

@router.post('/api/v2/outbox/{ident}/reconcile')
def reconcile(ident:str,data:dict,u=Depends(user)):
    permit(u,'settings'); evidence=text(data,'evidence',10,1000); action=choice(data,'action',{'cancel','accepted'})
    with transaction() as db:
        o=get(db,'service_outbox',ident,u,True)
        if o['state'] not in {'unknown','blocked','dead','failed'}: raise HTTPException(409,'not_reconcilable')
        pid=text(data,'provider_id',1,300) if action=='accepted' else None
        db.execute('UPDATE service_outbox SET state=?,error=? WHERE id=?',(action,'manually_reconciled',ident))
        db.execute('UPDATE service_messages SET status=?,provider_id=? WHERE id=?',(action,pid,o['message_id']))
        followup=one(db,'SELECT run_id FROM followup_occurrences WHERE tenant_id=? AND message_id=?',(u['tenant_id'],o['message_id']))
        if followup:
            from .followup_dispatch import settle
            from .followups import stop,admin
            admin(u)
            if o['state']!='unknown' and action=='accepted':
                raise HTTPException(409,'not_reconcilable')
            settle(db,u['tenant_id'],o['message_id'],'accepted' if action=='accepted' else 'cancelled','RECONCILED',int(time.time()))
            stop(db,u['tenant_id'],'RECONCILED',run=followup['run_id'],actor=u)
        audit(db,u,'service.outbox.reconciled',ident,'followup.'+action if followup else evidence)
    return {'ok':True}

@router.post('/api/v2/tickets/{ident}/rating')
def rating(ident:str,data:dict,u=Depends(user)):
    permit(u,'inbox'); score=integer(data,'score',1,5); source=text(data,'source',5,500)
    with transaction() as db:
        get(db,'service_tickets',ident,u)
        db.execute('INSERT INTO service_ratings VALUES(?,?,?,?,?,?)',(uid(),u['tenant_id'],ident,score,source,int(time.time())))
        audit(db,u,'service.rating.recorded',ident)
    return {'ok':True}

@router.get('/api/v2/reports')
def reports(start:int=0,end:int=0,channel:str='',team:str='',branch:str='',agent:str='',category:str='',priority:str='',campaign:str='',u=Depends(user)):
    permit(u,'reports'); end=end or int(time.time()); start=start or end-30*86400
    if start<0 or end<=start or end-start>366*86400: raise HTTPException(422,'report_range_maximum_366_days')
    # Only project fields needed for the metrics. A ticket has at most one rating.
    sql="""SELECT t.id,t.created_at,t.status,t.first_human_at,t.last_customer_at,t.resolved_at,
                  a.channel report_channel,r.score
           FROM service_tickets t
           JOIN service_identities i ON i.id=t.identity_id AND i.tenant_id=t.tenant_id
           JOIN service_accounts a ON a.id=i.account_id AND a.tenant_id=t.tenant_id
           LEFT JOIN service_ratings r ON r.ticket_id=t.id AND r.tenant_id=t.tenant_id
           WHERE t.tenant_id=? AND t.created_at>=? AND t.created_at<=?"""
    args=[u['tenant_id'],start,end]
    for value,column in [(channel,'a.channel'),(team,'t.team'),(branch,'t.branch'),(agent,'t.assignee_id'),(category,'t.category'),(priority,'t.priority'),(campaign,'t.campaign')]:
        if value: sql+=' AND '+column+'=?'; args.append(value)
    # WS-08/WS-07: reports aggregate only the conversations the member may open.
    scope,scope_args=ticket_scope(u); sql+=scope; args+=scope_args
    with transaction() as db:
        data=rows(db,sql,args)
        config=s.settings(db,u['tenant_id'])
        ids=[t['id'] for t in data]
        ratings=[t['score'] for t in data if t['score'] is not None]
        coverage=one(db,'SELECT min(t.created_at) start FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id JOIN service_accounts a ON a.id=i.account_id WHERE t.tenant_id=?'+scope,(u['tenant_id'],*scope_args))['start']
        # RP-01/RP-04: volumes and outcomes of the same cohort; workspace-wide automation figures only for roles that manage it.
        from datetime import datetime, timezone
        iso=lambda v:datetime.fromtimestamp(v,timezone.utc).isoformat()
        volume={'inbound':0,'outbound':0,'notes':0};ai={}
        accepted = delivered = pending = 0
        for offset in range(0, len(ids), 500):
            chunk = ids[offset:offset + 500]
            marks=','.join('?'*len(chunk))
            # Only WhatsApp messages with a provider ID enter this delivery denominator.
            messages = rows(db, f"""SELECT m.direction, COUNT(*) n,
                    CASE WHEN m.direction='out' AND a.channel='whatsapp' AND m.provider_id<>''
                         THEN m.status END AS delivery_status
                FROM service_messages m
                JOIN service_accounts a ON a.id=m.account_id AND a.tenant_id=m.tenant_id
                WHERE m.tenant_id=? AND m.ticket_id IN ({marks}) AND m.created_at>=? AND m.created_at<=?
                GROUP BY m.direction, delivery_status""", (u['tenant_id'], *chunk, start, end))
            for group in messages:
                key = {'in': 'inbound', 'out': 'outbound', 'note': 'notes'}[group['direction']]
                volume[key] += group['n']
                status = group['delivery_status']
                if status is not None:
                    accepted += group['n']
                    if status in {'delivered', 'read'}:
                        delivered += group['n']
                    elif status != 'failed':
                        pending += group['n']
            for r in rows(db,f"SELECT result,COUNT(*) n FROM agent_runs WHERE tenant_id=? AND ticket_id IN ({marks}) AND created_at>=? AND created_at<=? GROUP BY result",(u['tenant_id'],*chunk,iso(start),iso(end))):
                ai[r['result']]=ai.get(r['result'],0)+r['n']
        manages=u['role']=='admin'
        automation=campaigns=None
        if manages:
            automation={}
            for table in ('workflow_runs','workspace_flow_runs'):
                for r in rows(db,f'SELECT state,COUNT(*) n FROM {table} WHERE tenant_id=? AND created_at>=? AND created_at<=? GROUP BY state',(u['tenant_id'],start,end)):
                    automation[r['state']]=automation.get(r['state'],0)+r['n']
            campaigns={r['state']:r['n'] for r in rows(db,'SELECT r.state,COUNT(*) n FROM campaign_recipients r JOIN workspace_campaigns c ON c.id=r.campaign_id WHERE r.tenant_id=? AND c.launched_at>=? AND c.launched_at<=? GROUP BY r.state',(u['tenant_id'],start,end))}
    response=[t['first_human_at']-t['created_at'] for t in data if t['first_human_at'] is not None]
    missed=sum(t['first_human_at'] is None and bool(t['last_customer_at']) and s.business_seconds(t['created_at'],end,config)>config['sla_minutes']*60 for t in data)
    resolved=[t['resolved_at']-t['created_at'] for t in data if t['resolved_at'] is not None]
    business=[s.business_seconds(t['created_at'],t['first_human_at'],config) for t in data if t['first_human_at'] is not None]
    # A conversation the business opened (campaign) has nothing to answer until the customer writes.
    eligible=[t for t in data if t['first_human_at'] is not None or (t['last_customer_at'] and s.business_seconds(t['created_at'],end,config)>config['sla_minutes']*60)]
    within=sum(s.business_seconds(t['created_at'],t['first_human_at'],config)<=config['sla_minutes']*60 for t in eligible if t['first_human_at'] is not None)
    channels={}
    for ticket in data:
        group=channels.setdefault(ticket['report_channel'],{'tickets':0,'backlog':0})
        group['tickets']+=1
        group['backlog']+=int(ticket['status'] not in {'closed','resolved'})
    return {'timezone':config['timezone'],'start':start,'end':end,'updated_at':now(),'coverage_start':coverage,'tickets':len(data),'channels':channels,
        'backlog':sum(t['status'] not in {'closed','resolved'} for t in data),'first_human_median_seconds':s.percentile(response,.5),'first_human_p90_seconds':s.percentile(response,.9),
        'business_response_median_seconds':s.percentile(business,.5),'resolution_median_seconds':s.percentile(resolved,.5),
        'sla_eligible':len(eligible),'sla_percent':round(within/len(eligible)*100,2) if eligible else None,
        'delivery_eligible':accepted,'delivery_percent':round(delivered/accepted*100,2) if accepted else None,
        'pending_delivery':pending,
        'csat_responses':len(ratings),'csat_percent':round(sum(score>=4 for score in ratings)/len(ratings)*100,2) if ratings else None,
        'csat_response_percent':round(len(ratings)/len(data)*100,2) if data else None,
        'booking_conversion_percent':None,
        'messages':volume,'missed':missed,'ai_outcomes':ai,'automation_runs':automation,'campaign_recipients':campaigns,
        'definitions':{'response':'First accepted human reply; automated greetings excluded.', 'resolution':'Final resolution; first resolution retained separately. Reopen same ticket.',
        'cohort':'Tickets created in period; backlog is current state of that cohort, not a historical snapshot.', 'sla':f"Working hours in {config['timezone']}. Unanswered overdue tickets are included.",
        'delivery':'Share of provider-accepted WhatsApp messages in the cohort confirmed delivered or read.', 'csat':'Manual evidenced 1–5 scores, positive >=4; no automated survey is sent.',
        'booking':'Unavailable until a verified booking provider is connected.',
        'messages':'Messages of the cohort created in the period: inbound from customers, outbound queued by people, agents, workflows and campaigns, internal notes.',
        'missed':'Cohort conversations with no human reply whose business-hours wait exceeds the configured first-reply threshold. Different from unread.',
        'ai_outcomes':'Agent runs on cohort conversations by result. A handover is not a failure and an answer is not a resolution.',
        'automation_runs':'Workflow runs started in the period by terminal or current state (admins only). Success rate = succeeded / terminal runs excluding cancelled.',
        'campaign_recipients':'Recipients of campaigns launched in the period by state (admins only); delivery comes from channel receipts in the campaign report.'}}

@router.get('/api/v2/export')
def export(u=Depends(user)):
    permit(u,'export'); output=io.StringIO(); writer=csv.writer(output); writer.writerow(['ticket_id','status','category','priority','created_at','resolved_at'])
    with transaction() as db:
        scope,scope_args=ticket_scope(u)
        for t in rows(db,'SELECT t.* FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id JOIN service_accounts a ON a.id=i.account_id WHERE t.tenant_id=?'+scope+' ORDER BY t.created_at',(u['tenant_id'],*scope_args)):
            writer.writerow([("'"+str(t[k])) if str(t[k]).startswith(('=','+','-','@')) else t[k] for k in ['id','status','category','priority','created_at','resolved_at']])
        audit(db,u,'service.exported',u['tenant_id'])
    return PlainTextResponse('\ufeff'+output.getvalue(),media_type='text/csv',headers={'Content-Disposition':'attachment; filename=labbily-service.csv'})

def current_ticket_state(ident, tenant_id, token_hash):
    # Re-read the session, live role and assignment each time. A background stream
    # does not count as interactive activity for the idle session deadline.
    with transaction() as db:
        current = session_identity(db, token_hash, int(time.time()))
        permit(current, 'inbox')
        if current['tenant_id'] != tenant_id:
            raise HTTPException(403, 'workspace_changed')
        ticket = get(db, 'service_tickets', ident, current)
        messages = rows(db, """SELECT id,status FROM service_messages
            WHERE ticket_id=? AND tenant_id=? ORDER BY created_at DESC,id DESC LIMIT ?""",
            (ident, tenant_id, TICKET_WINDOW))
    return stream_state(ticket['version'], messages)


@router.get('/api/v2/tickets/{ident}/stream')
def ticket_stream(ident:str,request:Request,u=Depends(user)):
    permit(u, 'inbox')
    with transaction() as db:
        get(db, 'service_tickets', ident, u)
    token_hash = session_hash(request)

    async def events():
        previous = None
        deadline = time.monotonic() + 12
        with subscribe(u['tenant_id'], ident) as changed:
            # Five observations when idle. Local commits can wake a stream
            # earlier, without extending its lifetime or holding a DB session.
            for attempt in range(32):
                if attempt:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        return
                    try:
                        await asyncio.wait_for(changed.wait(), min(3, remaining))
                    except TimeoutError:
                        pass  # Scheduled cross-instance reconciliation.
                    else:
                        await asyncio.sleep(0.075)  # Coalesce a burst of commits.
                changed.clear()
                if await request.is_disconnected():
                    return
                try:
                    state = await run_in_threadpool(current_ticket_state, ident, u['tenant_id'], token_hash)
                except HTTPException as error:
                    if error.status_code not in {401, 403, 404}:
                        raise
                    yield 'event: access_revoked\ndata: {}\n\n'
                    return
                if state != previous:
                    yield 'event: update\ndata: ' + json.dumps(state) + '\n\n'
                    previous = state
                else:
                    yield ': heartbeat\n\n'

    return StreamingResponse(events(), media_type='text/event-stream',
                             headers={'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no'})
