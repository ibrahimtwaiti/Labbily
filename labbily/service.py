"""V2 service domain. Provider I/O is separate from durable queue transactions."""
import hashlib
import hmac
import json
import math
import os
import random
import re
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import httpx
from fastapi import HTTPException
from .ticket_signals import wake
from . import simulation
from .provider_resilience import Deferred, ProviderCircuit, retry_after
from .db import transaction, one, rows, uid, now, postgres, tenant_zone, message_id as new_message_id

send_circuit = ProviderCircuit()

CHANNELS = {'whatsapp', 'instagram', 'tiktok', 'snapchat', 'messenger', 'webchat'}
STATES = {'new', 'in_progress', 'waiting_customer', 'waiting_internal', 'resolved', 'closed'}
RANK = {'queued': 0, 'accepted': 1, 'sent': 2, 'failed': 2, 'delivered': 3, 'read': 4}
DEFAULT_SETTINGS = {'timezone': 'Asia/Riyadh', 'workdays': [0,1,2,3,6], 'start_hour': 9, 'end_hour': 17,
                    'holidays': [], 'sla_minutes': 30, 'max_active': 20, 'available_agents': [], 'sending_paused': False}

def settings(db, tid):
    r = one(db, 'SELECT settings FROM service_settings WHERE tenant_id=?', (tid,))
    # Business hours, SLA and automation windows use the organization's timezone; stored settings never choose one.
    return {**DEFAULT_SETTINGS, **(json.loads(r['settings']) if r else {}), 'timezone': tenant_zone(db, tid)}

def capabilities(channel):
    return {'channel': channel, 'messaging': channel in {'whatsapp','instagram','messenger','webchat'},
            # R12.2: media kinds follow the verified provider table in media_policy (Messenger and Webchat: text only).
            'types': ['text','template','image','document','audio','video','interactive'] if channel=='whatsapp' else ['text','image','document','audio','video'] if channel=='instagram' else ['text'] if channel in {'messenger','webchat'} else [],
            'reply_window_hours': 24 if channel in {'whatsapp','instagram','messenger'} else 48 if channel=='tiktok' else None,
            'delivery_events': channel in {'whatsapp','messenger'}, 'media_download': channel in {'whatsapp','instagram'},
            'reason': 'requires_business_messaging_approval_and_provider_contract' if channel=='tiktok' else
            'public_profile_or_referral_only_not_customer_dm' if channel=='snapchat' else 'requires_verified_account'}

def valid_signature(raw, header, secret):
    expected = 'sha256='+hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return bool(secret) and hmac.compare_digest(expected.encode(), header.encode('utf-8'))

def token(account):
    if (account.get('provider_id') or '').startswith('z:'):
        return ''
    if account.get('state') in {'disconnected','reauthorize'}: return ''
    # Account mapping is provisioned by an operator, never an arbitrary env name from a tenant.
    if account.get('token_ref','').startswith('vault:'):
        from .service_oauth import read_token
        return read_token(account)
    return os.getenv('LABBILY_CHANNEL_'+account['id'].upper()+'_TOKEN', '')

def provider_request(account, method, suffix='', payload=None):
    if (account.get('provider_id') or '').startswith('z:'):
        from . import zernio
        return zernio.request(account, method, suffix, payload)
    if account['channel'] not in {'whatsapp','instagram','messenger'}:
        raise HTTPException(409, 'unsupported_channel')
    if os.getenv('LABBILY_LOCAL_ONLY') == '1' or simulation.preview():
        raise HTTPException(503, 'provider_disabled_locally')
    credential = token(account)
    if not credential: raise HTTPException(409, 'channel_credentials_missing')
    host = 'graph.facebook.com' if account['channel'] in {'whatsapp','messenger'} else 'graph.instagram.com'
    url = f"https://{host}/{account['api_version']}/{account['provider_id']}{suffix}"
    from .entitlements import consume_api
    with transaction() as db:consume_api(db,account['tenant_id'])
    start=time.monotonic();status=0;error=''
    try:
        response=httpx.request(method, url, headers={'Authorization': 'Bearer '+credential}, json=payload,
                         timeout=httpx.Timeout(15, connect=5), follow_redirects=False)
        status=response.status_code
        if status>=300:error='http_'+str(status)
        return response
    except httpx.HTTPError:
        error='transport_error'
        raise
    finally:
        with transaction() as db:
            if one(db,'SELECT id FROM tenants WHERE id=?',(account['tenant_id'],)):db.execute('INSERT INTO meta_api_usage VALUES(?,?,?,?,?,?,?)',(uid(),account['tenant_id'],account['channel']+':'+method+(':messages' if suffix=='/messages' else ':asset'),status,error,int((time.monotonic()-start)*1000),int(time.time())))

def normalize(channel, payload):
    """Yield (asset id, semantic key, normalized event); never trust a supplied tenant."""
    if channel=='whatsapp':
        if payload.get('object')!='whatsapp_business_account': raise ValueError('wrong_object')
        for entry in payload['entry']:
            for change in entry.get('changes', []):
                value=change.get('value', {}); asset=str(value.get('metadata', {}).get('phone_number_id',''))
                names={str(c.get('wa_id','')):str((c.get('profile') or {}).get('name') or '').strip()[:200] for c in value.get('contacts', []) if isinstance(c, dict)}
                for msg in value.get('messages', []):
                    mid=str(msg['id']); stamp=int(msg['timestamp']); kind=msg.get('type','unsupported')
                    # P10.8: a tap on a reply button, list row or template quick reply arrives as the text it showed.
                    chosen=(msg.get('interactive') or {}).get(str((msg.get('interactive') or {}).get('type')),{}) if kind=='interactive' else msg.get('button') if kind=='button' else None
                    if isinstance(chosen,dict) and isinstance(chosen.get('title') or chosen.get('text'),str):
                        msg={**msg,'text':{'body':str(chosen.get('title') or chosen.get('text'))[:4000]}}; kind='text'
                    yield asset, 'message:'+mid, {'type':'message','id':mid,'user':str(msg['from']),
                        'at':stamp,'kind':kind,'body':msg.get('text',{}).get('body','') if kind=='text' else '[مرفق أو نوع غير مدعوم؛ لم يُنزّل الملف]', 'direction':'in', 'media':({'id':str(msg[kind].get('id','')), 'mime_type':msg[kind].get('mime_type',''), 'sha256':msg[kind].get('sha256','')} if kind in {'image','document'} else None), 'name':names.get(str(msg['from'])) or None,
                        'reply':str((msg.get('context') or {}).get('id',''))[:300]}
                for status in value.get('statuses', []):
                    yield asset, f"status:{status['id']}:{status['status']}:{status['timestamp']}", {
                        'type':'status','id':str(status['id']),'status':status['status'],'at':int(status['timestamp'])}
    elif channel in {'instagram','messenger'}:
        if payload.get('object')!=('page' if channel=='messenger' else 'instagram'): raise ValueError('wrong_object')
        for entry in payload['entry']:
            asset=str(entry['id'])
            for item in entry.get('messaging', []):
                if channel=='messenger':
                    for mid in item.get('delivery',{}).get('mids',[]):
                        stamp=int(item.get('timestamp',0))//1000
                        yield asset,'delivered:'+str(mid),{'type':'status','id':str(mid),'status':'delivered','at':stamp}
                if channel=='messenger' and 'read' in item:
                    watermark=int(item['read']['watermark']);peer=str(item['sender']['id'])
                    if watermark<0 or watermark>int(time.time()*1000)+300000 or not peer.isdigit():raise ValueError('invalid_read_receipt')
                    key='read:'+peer+':'+str(watermark)
                    yield asset,key,{'type':'read','id':key,'user':peer,'watermark':watermark}
                msg=item.get('message')
                if not msg: continue
                mid=str(msg['mid']); echo=bool(msg.get('is_echo'))
                yield asset, 'message:'+mid, {'type':'message','id':mid,'user':str(item['recipient' if echo else 'sender']['id']),
                    'at':int(item['timestamp'])//1000,'kind':'text' if 'text' in msg else 'unsupported',
                    'body':msg.get('text','[مرفق أو نوع غير مدعوم؛ لم يُنزّل الملف]'),'direction':'out' if echo else 'in', 'media':next(({'url':x.get('payload',{}).get('url','')} for x in msg.get('attachments',[]) if channel=='instagram' and x.get('type')=='image'),None)}
    elif channel=='webchat':
        # CH-08: built by labbily.webchat from an authenticated visitor session; the widget key is the asset.
        mid=str(payload['id'])
        yield str(payload['widget']), 'message:'+mid, {'type':'message','id':mid,'user':str(payload['visitor']),'at':int(payload['at']),
            'kind':'text','body':str(payload['text'])[:4000],'direction':'in','media':None,'name':'Website visitor '+str(payload['visitor'])[:6]}
    else: raise ValueError('unsupported_channel')

# OAuth completion binds the asset before the optional live messaging check.
INBOUND_ASSET = """(a.state='verified' OR (a.state='unverified' AND EXISTS
    (SELECT 1 FROM meta_grants g WHERE g.account_id=a.id AND g.health='valid')))
    AND (a.expires_at IS NULL OR a.expires_at=0 OR a.expires_at>?)"""

def persist_events(channel, payload):
    events=list(normalize(channel,payload))
    if len(events)>500: raise HTTPException(413,'too_many_events')
    with transaction() as db:
        for asset,key,event in events:
            account=one(db,"SELECT a.* FROM service_accounts a JOIN tenants t ON t.id=a.tenant_id WHERE a.channel=? AND a.provider_id=? AND t.status!='suspended' AND "+INBOUND_ASSET,(channel,asset,int(time.time())))
            if not account or asset.startswith('z:'): raise HTTPException(403,'unknown_or_disconnected_account')
            if not event['id'] or len(event['id'])>300: raise HTTPException(400,'invalid_message_id')
            db.execute('INSERT INTO service_events(id,account_id,event_key,payload,received_at) VALUES(?,?,?,?,?) ON CONFLICT(account_id,event_key) DO NOTHING',
                       (uid(),account['id'],key,json.dumps(event),int(time.time())))
    return len(events)

def choose_agent(db, tid, config, account_id=None, team=None):
    from .access_policy import can_use_account, route_to_team, team_for
    routing=team_for(db,tid,team) if team else None
    if routing and routing['routing']!='none':
        # A routing team owns assignment; no eligible member means unassigned.
        return route_to_team(db,tid,routing,account_id,config['max_active'])
    available=config['available_agents']
    if not available: return None
    # R11: members who stopped accepting conversations are skipped; a member's own limit caps their load.
    agents=rows(db,"SELECT u.id,u.role,u.conversation_limit,COUNT(t.id) load FROM users u LEFT JOIN service_tickets t ON t.assignee_id=u.id AND t.status NOT IN ('closed','resolved') WHERE u.tenant_id=? AND u.active=1 AND u.accepting=1 AND u.role IN ('sales','admin','supervisor') GROUP BY u.id,u.role,u.conversation_limit ORDER BY load,u.id",(tid,))
    for a in agents:
        if a['id'] not in available:continue
        if account_id and not can_use_account(db,a['id'],a['role'],account_id):continue
        if postgres():db.execute('SELECT id FROM users WHERE id=? FOR UPDATE',(a['id'],))
        load=db.execute("SELECT count(*) FROM service_tickets WHERE assignee_id=? AND status NOT IN ('closed','resolved')",(a['id'],)).fetchone()[0]
        from .access_policy import member_limit
        if load<member_limit(a,config['max_active']):return a['id']
    return None

def apply_status(db, aid, pid, status, stamp):
    if status not in RANK: return
    db.execute('INSERT INTO service_status_history VALUES(?,?,?,?,?) ON CONFLICT(account_id,provider_id,status,occurred_at) DO NOTHING',(uid(),aid,pid,status,stamp))
    message=one(db,'SELECT * FROM service_messages WHERE account_id=? AND provider_id=? AND direction=\'out\'',(aid,pid))
    if message and RANK.get(message['status'],-1)<RANK[status]:
        db.execute('UPDATE service_messages SET status=? WHERE id=?',(status,message['id']))
        from .followup_dispatch import receipt
        receipt(db,message,status,stamp)
        from .developer import emit
        emit(db,message['tenant_id'],'message.status_changed',message['id'],{'message_id':message['id'],'conversation_id':message['ticket_id'],'status':status,'sequence':RANK[status]})

def finish_event(db,clock,eid,event):
    db.execute("""UPDATE service_events SET state='processed',processed_at=?,error='',
        payload=CASE WHEN ?=1 THEN '{}' ELSE payload END WHERE id=?""",
        (clock,int(event.get('adapter')=='zernio'),eid))


def process_event():
    eid=None; attempts=0; ticket_id=None
    try:
        with transaction() as db:
            event=one(db,"""SELECT e.* FROM service_events e
                JOIN service_accounts a ON a.id=e.account_id
                LEFT JOIN channel_queue_turns q ON q.tenant_id=a.tenant_id
                WHERE e.state='pending' AND e.next_attempt<=?
                ORDER BY COALESCE(q.last_turn,0),e.received_at,e.id LIMIT 1"""+
                (' FOR NO KEY UPDATE OF a,e SKIP LOCKED' if postgres() else ''),(int(time.time()),))
            if not event: return False
            eid=event['id']; attempts=event['attempts']; e=json.loads(event['payload'])
            # Serialize account writers while allowing webhook FK checks (KEY SHARE) to commit.
            a=one(db,"SELECT a.* FROM service_accounts a JOIN tenants t ON t.id=a.tenant_id WHERE a.id=? AND t.status!='suspended' AND "+INBOUND_ASSET+(' FOR NO KEY UPDATE OF a' if postgres() else ''),(event['account_id'],int(time.time())))
            if not a: raise ValueError('account_unavailable')
            aid=a['id']; tid=a['tenant_id']; clock=int(time.time())
            db.execute('''INSERT INTO channel_queue_turns VALUES(?,?) ON CONFLICT(tenant_id)
                DO UPDATE SET last_turn=excluded.last_turn''',(tid,time.time_ns()))
            if e.get('adapter')=='zernio':
                from .zernio_events import project
                if not project(db,a,e):
                    finish_event(db,clock,eid,e)
                    return True
            if e['type']=='status': apply_status(db,aid,e['id'],e['status'],e['at'])
            elif e['type']=='read':
                from .messenger_metrics import apply_watermark
                apply_watermark(db,aid,e['user'],e['watermark'])
            elif e['direction']=='out':
                # Echoes confirm an existing send only; never create a customer or a ticket.
                apply_status(db,aid,e['id'],'sent',e['at'])
            elif not one(db,'SELECT id FROM service_messages WHERE account_id=? AND provider_id=?',(aid,e['id'])):
                identity=one(db,'SELECT * FROM service_identities WHERE account_id=? AND provider_user_id=?',(aid,e['user']))
                if not identity:
                    ident=uid(); db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)',(ident,tid,aid,e['user'],(e.get('name') or e['user'])[:200],now()))
                else:
                    ident=identity['id']
                    # A profile name replaces only the phone-number placeholder, never a name someone chose.
                    if e.get('name') and identity['name']==e['user']: db.execute('UPDATE service_identities SET name=? WHERE id=?',(e['name'][:200],ident))
                ticket=one(db,'SELECT * FROM service_tickets WHERE identity_id=? ORDER BY created_at DESC LIMIT 1'+(' FOR UPDATE' if postgres() else ''),(ident,))
                stamp=max(0,min(e['at'],clock)); config=settings(db,tid)
                if not ticket:
                    ticket_id=uid(); category='complaint' if 'شكوى' in e['body'] else 'booking' if any(w in e['body'] for w in ('موعد','حجز')) else 'general'
                    team='supervisors' if category=='complaint' else 'booking' if category=='booking' else 'support'
                    db.execute('INSERT INTO service_tickets(id,tenant_id,identity_id,category,team,source,assignee_id,last_customer_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
                        (ticket_id,tid,ident,category,team,a['channel'],choose_agent(db,tid,config,aid,team),stamp,stamp,clock))
                else:
                    ticket_id=ticket['id']
                    db.execute('DELETE FROM service_redactions WHERE ticket_id=?',(ticket_id,))
                    new_state='new' if ticket['status'] in {'closed','resolved'} and stamp>ticket['last_customer_at'] else ticket['status']
                    db.execute('UPDATE service_tickets SET last_customer_at=?,status=?,version=version+1,updated_at=?,resolved_at=? WHERE id=?',
                        (max(ticket['last_customer_at'],stamp),new_state,clock,None if new_state=='new' else ticket['resolved_at'],ticket_id))
                blocked=one(db,"""SELECT p.contact_id FROM service_identities i JOIN contact_profiles p ON p.contact_id=i.customer_id
                                 WHERE i.id=? AND p.blocked=1""",(ident,)) is not None
                if ticket and ticket.get('archived_at') and not blocked:
                    db.execute('UPDATE service_tickets SET archived_at=NULL WHERE id=?',(ticket_id,))
                if not ticket or (ticket['status'] in {'resolved','closed'} and new_state=='new'):
                    from .report_facts import ticket_event
                    ticket_event(db, tid, ticket_id, ticket, actor_type='contact', stamp=stamp)
                message_id=new_message_id()
                db.execute('INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,provider_id,direction,kind,body,status,occurred_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                           (message_id,tid,ticket_id,aid,e['id'],'in',e['kind'],str(e['body'])[:4000],'received',stamp,clock))
                if e.get('reply'):
                    db.execute('''UPDATE service_messages SET reply_to_id=(SELECT m.id FROM service_messages m
                        JOIN service_tickets t ON m.ticket_id=t.id AND t.tenant_id=m.tenant_id
                        WHERE m.tenant_id=? AND m.account_id=? AND m.provider_id=? AND m.direction='out'
                        AND t.identity_id=? AND m.occurred_at<=?) WHERE id=? AND tenant_id=?''',
                        (tid,aid,e['reply'],ident,stamp,message_id,tid))
                if e.get('media'):
                    db.execute('INSERT INTO service_media_jobs(id,tenant_id,message_id,account_id,descriptor) VALUES(?,?,?,?,?)',(uid(),tid,message_id,aid,json.dumps(e['media'])))
                    db.execute("UPDATE service_messages SET body='[مرفق قيد الجلب والفحص]' WHERE id=?",(message_id,))
                from .developer import emit
                emit(db,tid,'message.received',message_id,{'conversation_id':ticket_id,'message_id':message_id,'channel_id':aid,'kind':e['kind'],'occurred_at':stamp},content=str(e['body'])[:4000])
                from .agent_engine import handle_inbound
                from .flow_runtime import on_inbound, requests_human
                body=str(e['body'])[:4000]
                from .campaign_delivery import on_reply as campaign_reply
                campaign_reply(db,tid,ident)
                from .followups import signal
                signal(db,tid,ticket_id,'inbound',message_id,stamp)
                if blocked:
                    # A blocked contact's message is kept for the record only: no AI, workflow or notification.
                    db.execute('UPDATE service_accounts SET last_inbound_at=? WHERE id=?',(now(),aid))
                    finish_event(db,clock,eid,e)
                    return True
                if e.get('adapter')=='zernio':
                    from .zernio_automation import access, scrub
                    current=one(db,'SELECT * FROM service_tickets WHERE tenant_id=? AND id=?',(tid,ticket_id))
                    reason=access(db,current)
                    e['suppress']=e.get('suppress') or reason!='local' or e['kind']!='text'
                    body=scrub(body)
                    if reason=='local' and requests_human(body):
                        from .flow_runtime import stop_ticket_runs
                        stop_ticket_runs(db,ticket_id,'human_requested')
                        db.execute("UPDATE service_tickets SET automation_paused=1,status='waiting_internal',version=version+1 WHERE id=?",(ticket_id,))
                        e['suppress']=True
                text_event=e['kind']=='text' and not e.get('media') and not e.get('suppress')
                human=text_event and requests_human(body)
                if human:
                    handle_inbound(db,a,ticket_id,message_id,body,stamp)
                claimed=False
                if not e.get('suppress') and (not ticket or stamp>=ticket['last_customer_at']):
                    opened=not ticket or (ticket['status'] in ('closed','resolved') and new_state=='new')
                    claimed=on_inbound(db,tid,ticket_id,message_id,body,opened)
                if text_event and not human and not claimed:
                    handle_inbound(db,a,ticket_id,message_id,body,stamp)
                db.execute('UPDATE service_accounts SET last_inbound_at=? WHERE id=?',(now(),aid))
            finish_event(db,clock,eid,e)
    except Exception:
        if eid:
            with transaction() as db:
                db.execute("UPDATE service_events SET attempts=attempts+1,state=?,next_attempt=?,error='processing_failed' WHERE id=? AND state='pending'",('dead' if attempts>=4 else 'pending',int(time.time())+min(3600,15*2**attempts),eid))
        return False
    if ticket_id:
        wake(tid, ticket_id)
    return True

def policy(db,a,ticket,payload,*,clock=None):
    clock=int(time.time()) if clock is None else clock
    social=(a.get('provider_id') or '').startswith('z:') and a['channel']!='whatsapp'
    if (a.get('provider_id') or '').startswith('z:') and any(k in payload for k in ('agent_id','flow_run_id','graph_run_id')):
        raise HTTPException(409,'human_text_only')
    if social:
        from .zernio_social import TEXT_LIMIT, WINDOW
        allowed_image=a['channel']=='tiktok' and payload.get('kind')=='image'
        if a['channel'] not in TEXT_LIMIT or (payload.get('kind')!='text' and not allowed_image) or 'agent_id' in payload or 'flow_run_id' in payload:
            raise HTTPException(409,'human_text_only')
    if a['channel']=='messenger' and not social:
        from .runtime_configuration import value
        binding=one(db,'SELECT subscription_state FROM meta_page_connections WHERE account_id=?',(a['id'],))
        if not binding or binding['subscription_state']!='subscribed':raise HTTPException(409,'page_subscription_required')
        if value('META_SIGNUP_MODE')!='test' or a['tenant_id'] not in value('META_TEST_TENANTS').split(','):raise HTTPException(409,'meta_test_workspace_required')
    binding=one(db,'SELECT * FROM meta_connections WHERE account_id=? AND tenant_id=?',(a['id'],a['tenant_id']))
    if binding and (binding['subscription_state']!='subscribed' or binding['registration_state']!='registered'):
        raise HTTPException(409,'meta_onboarding_incomplete')
    if not social and not capabilities(a['channel'])['messaging']: raise HTTPException(409,'channel_not_supported_for_customer_messaging')
    if a['state']!='verified': raise HTTPException(409,'channel_requires_connection_check')
    if a['channel']!='webchat' and not a['provider_id'].startswith('z:') and not token(a): raise HTTPException(409,'channel_credentials_missing')
    if a['expires_at'] and a['expires_at']<=clock: raise HTTPException(409,'token_expired_reauthorize')
    if settings(db,a['tenant_id'])['sending_paused']: raise HTTPException(409,'sending_paused')
    if one(db,"""SELECT p.contact_id FROM service_identities i JOIN contacts c ON c.id=i.customer_id AND c.tenant_id=i.tenant_id
                 JOIN contact_profiles p ON p.contact_id=c.id WHERE i.id=? AND i.tenant_id=? AND p.blocked=1""",(ticket['identity_id'],a['tenant_id'])):
        raise HTTPException(409,'contact_messages_blocked')

    if ticket['status'] in {'closed','resolved'}: raise HTTPException(409,'reopen_ticket_before_reply')
    kind=payload.get('kind','text')
    if not social and kind not in capabilities(a['channel'])['types']: raise HTTPException(422,'unsupported_message_type')
    if kind in {'text','interactive'}:
        # The website visitor reads replies whenever they return; there is no provider messaging window.
        window=WINDOW.get(a['channel']) if social else (86400 if a['channel']!='webchat' else None)
        if window and clock-ticket['last_customer_at']>=window: raise HTTPException(409,'reply_window_expired_template_required')
    elif kind=='template':
        template=one(db,"SELECT * FROM service_templates WHERE account_id=? AND name=? AND language=? AND status='APPROVED' AND checked_at>?",(a['id'],payload.get('template'),payload.get('language'),clock-86400))
        if not template: raise HTTPException(409,'approved_recent_template_required')
        from .service_templates import components
        components(db,json.loads(template['components']),payload,ticket)
        if not one(db,'SELECT id FROM service_consents WHERE identity_id=? AND purpose=? AND revoked_at IS NULL',(ticket['identity_id'],'template_messages')):
            raise HTTPException(409,'template_consent_required')
    if kind in {'image','document','audio','video'}:
        if clock-ticket['last_customer_at']>=(172800 if social and a['channel']=='tiktok' else 86400):
            raise HTTPException(409,'reply_window_expired_template_required')
        media=one(db,"SELECT * FROM service_media WHERE id=? AND tenant_id=? AND ticket_id=? AND scan_state IN ('attached','clean')",(payload.get('attachment_id'),a['tenant_id'],ticket['id']))
        if not media: raise HTTPException(422,'clean_attachment_required')
        from .media_policy import kind_of,limit
        from .service_media import sendable
        if kind_of(media['mime_type'])!=kind:raise HTTPException(422,'attachment_kind_mismatch')
        # R12.2: only a file released for replies, of a type and size this channel carries, reaches the provider.
        if not sendable(media):raise HTTPException(422,'internal_attachment_not_sendable')
        if social and a['channel']=='tiktok':
            from .zernio_tiktok import IMAGES
            ceiling=IMAGES.get(media['mime_type'])
        else:
            ceiling=limit(a['channel'],'reply',media['mime_type'])
        if ceiling is None:raise HTTPException(422,'unsupported_format_for_channel')
        if media['size_bytes']>ceiling:raise HTTPException(422,'attachment_too_large')

class _Stored(Exception):
    pass

def recover_outbox(db, clock):
    # The remote effect may already have happened. Never replay expired sends.
    lock = ' FOR UPDATE SKIP LOCKED' if postgres() else ''
    # Materialize once. PostgreSQL may otherwise rescan a locking subquery
    # as each update removes a row from the eligible set, defeating LIMIT.
    expired = rows(db, """WITH batch AS MATERIALIZED (
            SELECT id FROM service_outbox WHERE state='sending' AND claimed_at<?
            ORDER BY claimed_at,id LIMIT 50""" + lock + """)
        UPDATE service_outbox SET state='unknown',error='dispatch_outcome_unknown'
        WHERE id IN (SELECT id FROM batch) AND state='sending'
        RETURNING tenant_id,message_id""", (clock-120,))
    if expired:
        from .followup_dispatch import settle
        for record in expired:
            settle(db,record['tenant_id'],record['message_id'],'unknown','dispatch_outcome_unknown',clock)
        values = ','.join('(?,?)' for _ in expired)
        db.execute("UPDATE service_messages SET status='unknown' WHERE status IN ('queued','retry') "
                   f"AND (tenant_id,id) IN (VALUES {values})",
                   tuple(value for row in expired for value in (row['tenant_id'], row['message_id'])))


def next_outbound(db, clock):
    # Rotate across due tenants only. Keep FIFO within each tenant and let
    # overlapping workers skip locked jobs. No tenant IDs persist in the cursor.
    lock = ' FOR UPDATE OF o SKIP LOCKED' if postgres() else ''
    job = one(db, """WITH active AS (
            SELECT tenant_id,row_number() OVER (ORDER BY tenant_id) AS slot,count(*) OVER () AS total
            FROM service_outbox WHERE state IN ('queued','retry') AND next_attempt<=? GROUP BY tenant_id
        )
        SELECT o.*,(SELECT f.id FROM followup_occurrences f
            WHERE f.tenant_id=o.tenant_id AND f.message_id=o.message_id) AS followup_ref
        FROM service_outbox o JOIN active a ON a.tenant_id=o.tenant_id
        WHERE o.state IN ('queued','retry') AND o.next_attempt<=?
        ORDER BY CASE WHEN a.slot=1+COALESCE((SELECT position FROM worker_cursors
                 WHERE name='outbound_turn'),0)%a.total THEN 0 ELSE 1 END,o.created_at,o.id LIMIT 1""" + lock,
        (clock, clock))
    if job:
        db.execute("INSERT INTO worker_cursors VALUES('outbound_turn',1) ON CONFLICT(name) "
                   "DO UPDATE SET position=worker_cursors.position+1")
    return job


def send_outbox(clock=None):
    from . import followup_dispatch as follow
    supplied=clock
    clock=int(time.time()) if clock is None else clock
    with transaction() as db:
        recover_outbox(db, clock)
        o = next_outbound(db, clock)
        if not o: return False
        m=one(db,'SELECT * FROM service_messages WHERE id=?',(o['message_id'],))
        a=one(db,"SELECT a.* FROM service_accounts a JOIN tenants t ON a.tenant_id=t.id WHERE a.id=? AND t.status!='suspended'",(m['account_id'],))
        t=one(db,'SELECT * FROM service_tickets WHERE id=?',(m['ticket_id'],)); p=json.loads(o['payload'])
        from .report_facts import dispatch
        dispatch(db, m, p)
        try:
            if not a: raise HTTPException(409,'tenant_suspended')
            if o['followup_ref'] or 'followup_id' in p:
                a,t=follow.prepare(db,o,m,p,clock)
            else:
                policy(db,a,t,p,clock=clock if a['channel']=='tiktok' else None)
            simulated = a['provider_id'].startswith('z:')
            if simulated:
                # Serialize the last authorization and sending claim with profile/transfer changes.
                from .saas import lock_tenant
                lock_tenant(db,a['tenant_id'])
                if a['channel']=='whatsapp':
                    from . import zernio_sandbox as adapter
                    path, request_body = adapter.dispatch(db,a,t,p,m['body'])
                else:
                    from . import zernio_social as adapter
                    path, request_body = adapter.authorize(db,a,t,p,m['body'],operation=o['id'])
            actor=one(db,"SELECT * FROM users WHERE id=? AND tenant_id=? AND active=1 AND role IN ('admin','supervisor','sales')",(m['author_id'],m['tenant_id']))
            if 'agent_id' in p:
                from .agent_engine import dispatch_allowed
                if not dispatch_allowed(db,t,a,p): raise HTTPException(409,'agent_ownership_changed')
            elif 'flow_run_id' in p:
                from .flow_runtime import dispatch_allowed
                if not dispatch_allowed(db,t,p):raise HTTPException(409,'workflow_control_changed')
            else:
                from .access_policy import require_ticket
                if not actor or (actor['role']=='sales' and t['assignee_id']!=actor['id']):
                    raise HTTPException(403,'sender_permission_changed')
                require_ticket(db, actor, t['id'])
        except HTTPException as e:
            if o['followup_ref']:
                follow.settle(db,o['tenant_id'],m['id'],'blocked',str(e.detail),clock)
            db.execute("UPDATE service_outbox SET state='blocked',error=? WHERE id=?",(str(e.detail),o['id']))
            db.execute("UPDATE service_messages SET status='blocked' WHERE id=?",(m['id'],)); return True
        identity=one(db,'SELECT provider_user_id FROM service_identities WHERE id=?',(t['identity_id'],))
        if a['channel']=='whatsapp':
            body={'messaging_product':'whatsapp','to':identity['provider_user_id'],'type':p['kind']}
            if p['kind']=='text': body['text']={'body':m['body']}
            elif p['kind']=='interactive':
                from .service_templates import interactive_body
                body['interactive']=interactive_body(p['interactive'])
            elif p['kind']=='template':
                body['template']={'name':p['template'],'language':{'code':p['language']}}
                from .service_templates import components
                template=one(db,'SELECT components FROM service_templates WHERE account_id=? AND name=? AND language=?',(a['id'],p['template'],p['language']))
                try:
                    parts=components(db,json.loads(template['components']),p,t,True)
                    if parts:body['template']['components']=parts
                except HTTPException as exc:
                    db.execute("UPDATE service_outbox SET state='blocked',error=? WHERE id=?",(str(exc.detail),o['id']))
                    db.execute("UPDATE service_messages SET status='blocked' WHERE id=?",(m['id'],))
                    return True
            else:
                from .service_media import media_url
                media=one(db,'SELECT * FROM service_media WHERE id=?',(p['attachment_id'],))
                # Captions go with image, video and document; an attachment-only message has none.
                try:body[p['kind']]={'link':media_url(media),**({'caption':m['body']} if m['body'] and p['kind']!='audio' else {})}
                except HTTPException as exc:
                    db.execute("UPDATE service_outbox SET state='blocked',error=? WHERE id=?",(str(exc.detail),o['id']))
                    db.execute("UPDATE service_messages SET status='blocked' WHERE id=?",(m['id'],))
                    return True

        elif a['channel']=='instagram' and p['kind'] in {'image','document','audio','video'}:
            # Instagram sends an attachment by URL without a caption; the composer sends any text as its own message.
            from .service_media import media_url
            media=one(db,'SELECT * FROM service_media WHERE id=?',(p['attachment_id'],))
            try:body={'recipient':{'id':identity['provider_user_id']},'message':{'attachment':{'type':{'document':'file'}.get(p['kind'],p['kind']),'payload':{'url':media_url(media)}}}}
            except HTTPException as exc:
                db.execute("UPDATE service_outbox SET state='blocked',error=? WHERE id=?",(str(exc.detail),o['id']))
                db.execute("UPDATE service_messages SET status='blocked' WHERE id=?",(m['id'],))
                return True
        else: body={'recipient':{'id':identity['provider_user_id']},'message':{'text':m['body']}}
        if a['channel']=='whatsapp' and m.get('reply_to_id'):
            # IN-08: WhatsApp quotes the customer-visible message when the provider knows its id.
            quoted=one(db,'SELECT provider_id FROM service_messages WHERE id=? AND ticket_id=?',(m['reply_to_id'],m['ticket_id']))
            if quoted and quoted['provider_id']: body['context']={'message_id':quoted['provider_id']}
        if p.get('flow_question'):
            db.execute('UPDATE workspace_flow_runs SET early_answer_id=NULL WHERE id=?',(p['flow_run_id'],))
        db.execute('UPDATE service_messages SET occurred_at=? WHERE id=?',(clock,m['id']))
        db.execute("UPDATE service_outbox SET state='sending',claimed_at=?,attempts=attempts+1 WHERE id=?",(clock,o['id']))
    state='unknown'; error='dispatch_outcome_unknown'; pid=None; retry=0; reauth=False
    try:
        if a['channel']=='messenger':body['messaging_type']='RESPONSE'
        if a['channel']=='webchat':
            # CH-08: stored for the visitor's session; there is no provider to call.
            raise _Stored()
        if simulated:
            response = send_circuit.call(a, lambda: adapter.mock_api('POST',path,request_body))
        elif o['followup_ref']:
            response = send_circuit.call(a, lambda: follow.mock_direct(a,body))
        else:
            response = send_circuit.call(a, lambda: provider_request(a, 'POST', '/messages', body))
        if simulated and a['channel']=='tiktok' and response.status_code in (400,403,422):
            state,error,reauth='blocked','tiktok_platform_limitation',True
        elif response.status_code==429:
            state='retry' if o['attempts']<4 else 'dead'; error='rate_limited'
            retry = retry_after(response.headers.get('Retry-After'))
        elif response.status_code in (401,403): state='blocked'; error='authorization_revoked'; reauth=True
        elif simulated and response.status_code==402:
            state,error='blocked','billing_required'
        elif 400<=response.status_code<500:
            # CH-14: permanent policy/recipient errors fail; only transient rate limits retry.
            from .meta_errors import classify
            try: category,transient,code=classify(response.json())
            except ValueError: category,transient,code='provider_rejected',False,None
            error='provider_rejected' if category=='provider_rejected' else 'meta_'+category
            if code: error+=':'+str(code)
            if transient and o['attempts']<4: state='retry'; retry=min(3600,30*2**o['attempts'])
            else: state='failed' if not transient else 'dead'
        elif response.status_code<300:
            result=response.json()
            if isinstance(result, dict):
                items = result.get('messages')
                if simulated:
                    if result.get('success') is True and isinstance(result.get('data'),dict):
                        pid = result['data'].get('messageId')
                elif a['channel'] == 'whatsapp':
                    if isinstance(items, list) and items and isinstance(items[0], dict):
                        pid = items[0].get('id')
                else:
                    pid = result.get('message_id')
            if isinstance(pid, str) and pid.strip():
                state, error = 'accepted', ''
            else:
                pid = None
        # 5xx/timeouts are ambiguous and require reconciliation, not blind retries.
    except _Stored:
        state='accepted'; error=''; pid='webchat:'+m['id']
    except Deferred as deferred:
        with transaction() as db:
            changed=db.execute("UPDATE service_outbox SET state='retry',error='provider_temporarily_unavailable',"
                       "attempts=attempts-1,next_attempt=? WHERE id=? AND tenant_id=? AND state='sending' "
                       "AND claimed_at=? AND attempts=?",
                       (clock + deferred.seconds + random.randint(0, 5),
                        o['id'], o['tenant_id'], clock, o['attempts']+1))
            if changed.rowcount and o['followup_ref']:
                follow.settle(db,o['tenant_id'],m['id'],'retry','circuit_open',clock)
        return True
    except httpx.ConnectError:
        state='retry' if o['attempts']<4 else 'dead'; error='connection_failed'; retry=min(3600,15*2**o['attempts'])
    except HTTPException as exc:
        if exc.detail in {'provider_disabled_locally', 'plan_limit_api_requests', 'subscription_paused',
                          'workspace_unavailable', 'channel_credentials_missing'}:
            state, error = 'blocked', exc.detail
    except (httpx.HTTPError, ValueError):
        # A malformed success or timeout is not evidence that a send failed.
        state, error = 'unknown', 'dispatch_outcome_unknown'
    finished=int(time.time()) if supplied is None else clock
    with transaction() as db:
        # A late result must not overwrite reconciliation or a successor's claim.
        completed = db.execute("UPDATE service_outbox SET state=?,error=?,next_attempt=? "
                               "WHERE id=? AND tenant_id=? AND state='sending' AND claimed_at=? AND attempts=?",
                               (state, error, finished+retry+random.randint(0,5),
                                o['id'], o['tenant_id'], clock, o['attempts']+1))
        if not completed.rowcount:
            return True
        db.execute('UPDATE service_messages SET status=?,provider_id=? WHERE id=?',(state,pid,m['id']))
        if o['followup_ref']:
            follow.settle(db,o['tenant_id'],m['id'],state,error,finished)
        if reauth and db.execute("UPDATE service_accounts SET state='reauthorize' WHERE id=? AND state NOT IN ('disconnected','reauthorize')",(a['id'],)).rowcount:
            from .access_policy import alert_channel_reauthorization
            alert_channel_reauthorization(db,a['id'])
        if pid:
            db.execute('UPDATE service_accounts SET last_outbound_at=? WHERE id=?',(now(),a['id']))
            db.execute('UPDATE report_dispatch SET accepted_at=? WHERE tenant_id=? AND message_id=?',
                       (finished,m['tenant_id'],m['id']))
            if 'flow_run_id' in p:
                db.execute("""UPDATE workspace_flow_runs SET state=CASE WHEN ?=1 AND early_answer_id IS NULL THEN 'answer' ELSE 'queued' END,
                              inbound_id=COALESCE(early_answer_id,inbound_id),early_answer_id=NULL,due_at=0 WHERE id=? AND state='dispatch'""",
                           (int(p['flow_question']),p['flow_run_id']))
            if not o['followup_ref']:
                from .followups import signal
                signal(db,m['tenant_id'],t['id'],'no_response',m['id'],finished)
            if 'agent_id' not in p and 'flow_run_id' not in p and not o['followup_ref']: db.execute('UPDATE service_tickets SET first_human_at=COALESCE(first_human_at,?) WHERE id=?',(int(time.time()),t['id']))
            for event in rows(db,'SELECT * FROM service_status_history WHERE account_id=? AND provider_id=? ORDER BY occurred_at',(a['id'],pid)):
                apply_status(db,a['id'],pid,event['status'],event['occurred_at'])
            if a['channel']=='messenger':
                stamp=one(db,'SELECT watermark_ms FROM meta_read_watermarks WHERE account_id=? AND peer_id=?',(a['id'],identity['provider_user_id']))
                if stamp:
                    from .messenger_metrics import apply_watermark
                    apply_watermark(db,a['id'],identity['provider_user_id'],stamp['watermark_ms'])
    wake(m['tenant_id'], m['ticket_id'])
    return True

def drain(max_events=20, max_seconds=18):
    result={'inbound':0,'outbound':0,'media':0}; end=time.monotonic()+max_seconds
    for _ in range(max_events):
        if time.monotonic()>=end: break
        worked=process_event()
        if worked: result['inbound']+=1
        if time.monotonic()<end:
            sent=send_outbox()
            if sent: result['outbound']+=1
        else: sent=False
        from .service_media import process_media
        media=process_media() if time.monotonic()<end else False
        if media: result['media']+=1
        if not worked and not sent and not media: break
    return result

def business_seconds(start,end,config):
    if end<=start: return 0
    zone=ZoneInfo(config['timezone']); first=datetime.fromtimestamp(start,zone); last=datetime.fromtimestamp(end,zone)
    day=first.date(); total=0
    while day<=last.date():
        if day.weekday() in config['workdays'] and day.isoformat() not in config['holidays']:
            lo=datetime.combine(day,datetime.min.time(),zone)+timedelta(hours=config['start_hour'])
            hi=datetime.combine(day,datetime.min.time(),zone)+timedelta(hours=config['end_hour'])
            total+=max(0,min(end,hi.timestamp())-max(start,lo.timestamp()))
        day+=timedelta(days=1)
    return int(total)

def percentile(values,p):
    return sorted(values)[max(0,math.ceil(len(values)*p)-1)] if values else None
