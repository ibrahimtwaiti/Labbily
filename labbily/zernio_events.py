"""Authenticated fixture ingress. Use the existing service queue for retries and atomic projection."""
from collections import OrderedDict, deque
from datetime import datetime
from threading import Lock
import hashlib
import hmac
import json
import re
import time

from fastapi import Depends, HTTPException, Request
from . import zernio
from .db import one, transaction, uid
from .runtime_configuration import value
from .service_api import router, user

MAX_BYTES = 262144
SECRET_REF = 'LABBILY_ZERNIO_WEBHOOK_SECRET'
WORKSPACE = 'simulation'
RECEIPTS = {'message.delivered', 'message.read', 'message.failed'}


def required(text, limit=256):
    if not isinstance(text,str) or not text.strip() or len(text)>limit or '\x00' in text:
        raise ValueError('invalid_field')
    return text


def timestamp(text):
    stamp = datetime.fromisoformat(required(text,48))
    if not stamp.tzinfo or stamp.timestamp()<0:
        raise ValueError('invalid_timestamp')
    return int(stamp.timestamp())


def normalize(data):
    kind, account = data['event'], data['account']
    external = required(account['accountId'] if kind=='account.disconnected' else account['id'])
    if account.get('accountId',external)!=external or account.get('id',external)!=external or data.get('truncated'):
        raise ValueError('account_mismatch')
    base = dict(external=external, platform=required(account['platform']), profile=account.get('profileId'),
                type=kind, at=timestamp(data['timestamp']), surface='dm')
    if kind=='account.disconnected':
        return base
    if kind in ('review.new','review.updated'):
        from .zernio_reviews import normalize
        return dict(base,**normalize(data['review'],base['at'],base['platform']),surface='review')
    if kind=='conversation.control_changed':
        owner=data['control']['owner']
        if owner not in ('app','ai_agent','other'):
            raise ValueError('invalid_control')
        return dict(base,thread=required(data['conversation']['id']),owner=owner,at=timestamp(data['changedAt']))
    if kind=='comment.received':
        if data['comment'].get('parentCommentId') is not None:
            required(data['comment']['parentCommentId'])
        item=data['comment']
        if item['platform']!=base['platform'] or data['post']['id']!=item['postId']:
            raise ValueError('wrong_post')
        return dict(base,surface='public',thread=required(item['postId']),id=required(item['id']),
                    provider_id=item['id'],user=required(item['author']['id']),at=timestamp(item['createdAt']),
                    direction='out' if item['author'].get('isOwnAccount') else 'in',
                    parent=item.get('parentCommentId'),body=required(item['text'],4000))
    if kind not in RECEIPTS | {'message.received','message.sent'}:
        raise ValueError('unsupported_event')
    m=data['message']
    if m['platform']!=base['platform'] or m['conversationId']!=data['conversation']['id']:
        raise ValueError('wrong_thread')
    base.update(id=required(m['platformMessageId']),provider_id=required(m['id']),thread=required(m['conversationId']))
    if kind in RECEIPTS:
        supported={'whatsapp':RECEIPTS,'facebook':{'message.delivered','message.read'},
                   'instagram':{'message.read'}}
        if m['direction']!='outgoing' or kind not in supported.get(base['platform'],()):
            raise ValueError('unsupported_receipt')
        return dict(base,type='status',status=kind.split('.')[1],at=timestamp(data['statusAt']))
    incoming = kind=='message.received'
    if m['direction']!=('incoming' if incoming else 'outgoing'):
        raise ValueError('invalid_direction')
    if base['platform']=='whatsapp' and (data['conversation'].get('isGroup') or
            data['conversation'].get('type') in ('group','call') or m.get('type') in ('group','call') or
            (incoming and m.get('source') in ('cloud_api','whatsapp_business_app','meta_business_agent'))):
        raise ValueError('unsupported_phone_event')
    body=m.get('text')
    attachment = None
    parts = m.get('attachments') or []
    if parts and incoming and base['platform']=='whatsapp':
        # Reduce the signed fixture to an opaque ID. Never persist or follow a remote URL.
        part = parts[0] if isinstance(parts,list) and len(parts)==1 else {}
        match = re.fullmatch(r'https://zernio\.com/api/v1/whatsapp/media/([0-9]{1,64})(?:\?accountId=([^&?#]+))?',
                             part.get('url',''))
        if (match and match[2] in (None,external) and not part.get('unavailableReason')
                and part.get('type') in {'image','audio','video','document','file'}):
            attachment = {'id':match[1],'adapter':'zernio'}
        else:
            body = body or '[مرفق غير مدعوم / Unsupported attachment]'
    if base['platform']=='tiktok' and incoming and not body:
        media_type=m.get('tiktokMessageType')
        if not media_type and not parts:
            raise ValueError('empty_message')
        body='[صورة / Image]' if media_type=='image' else '[محتوى غير مدعوم / Unsupported content]'
    sender=required(m['sender']['id'])
    # A Telegram bot conversation is identified by its chat, never by a group member's handle.
    return dict(base,type='message',direction='in' if incoming else 'out',at=timestamp(m['sentAt']),
                user=base['thread'] if base['platform']=='telegram' else sender,author=sender,
                name=sender if base['platform']=='telegram' else None,body=required(body,4000) if body else '',
                kind='attachment' if parts else 'text',media=attachment,source=m.get('source',''),standby=bool((data.get('metadata') or {}).get('standby')))


def mapping(db, event):
    bound = one(db, """SELECT b.*,a.channel,p.enabled,a.state FROM channel_bindings b
        JOIN channel_profiles p ON b.tenant_id=p.tenant_id
        JOIN service_accounts a ON a.tenant_id=b.tenant_id AND a.id=b.account_id
        JOIN tenants t ON b.tenant_id=t.id WHERE b.workspace_id=? AND b.external_account=?
        AND t.status!='suspended'""",(WORKSPACE,event['external']))
    if (not bound or (event['profile'] is not None and event['profile']!=bound['profile_id'])
            or zernio.PLATFORMS.get(bound['channel'],bound['channel'])!=event['platform']
            or not bound['enabled'] or bound['status']!='active' or bound['state']!='verified'):
        return None
    if event['type']!='account.disconnected' and zernio.decision(bound,event['surface']+'.read')!='eligible':
        return None
    if event['surface']=='review' and not one(db,'''SELECT 1 FROM channel_locations WHERE tenant_id=?
            AND account_id=? AND location_ref=?''',(bound['tenant_id'],bound['account_id'],event['location'])):
        return None
    return bound


def enqueue(db,bound,event,key,clock,imported=False):
    job=uid()
    payload=dict(event,adapter='zernio',grant=bound['grant_version'],imported=imported)
    for k in ('external','profile','platform'):
        payload.pop(k,None)
    db.execute("""INSERT INTO service_events(id,account_id,event_key,payload,received_at)
        VALUES(?,?,?,?,?) ON CONFLICT(account_id,event_key) DO NOTHING""",
        (job,bound['account_id'],key,json.dumps(payload),clock))
    return job


def accept(raw, signature, header, secret):
    started = time.perf_counter()
    bound = None
    if len(raw)>MAX_BYTES:
        raise HTTPException(413,'event_too_large')
    if not secret:
        raise HTTPException(503,'secret_unavailable')
    if not re.fullmatch('[a-f0-9]{64}',signature) or not hmac.compare_digest(
            hmac.new(secret.encode(),raw,hashlib.sha256).hexdigest(),signature):
        raise HTTPException(401,'invalid_signature')
    try:
        data=json.loads(raw)
        event_id=required(data['id'])
        if header and header!=event_id:
            raise ValueError('event_id_conflict')
        event=normalize(data)
    except (KeyError,ValueError,AttributeError,TypeError,OverflowError,RecursionError):
        raise HTTPException(400,'invalid_payload') from None
    clock, fingerprint = int(time.time()),hashlib.sha256(raw).hexdigest()
    with transaction() as db:
        keys=(WORKSPACE,event_id)
        inserted=db.execute("""INSERT INTO channel_receipts(workspace_id,event_id,fingerprint,outcome,received_at)
            VALUES(?,?,?,'quarantine',?) ON CONFLICT(workspace_id,event_id) DO NOTHING""",(*keys,fingerprint,clock))
        if not inserted.rowcount:
            prior=one(db,'SELECT fingerprint FROM channel_receipts WHERE workspace_id=? AND event_id=?',keys)
            if prior['fingerprint']!=fingerprint:
                raise HTTPException(409,'event_id_conflict')
        else:
            bound=mapping(db,event)
            if bound:
                job=enqueue(db,bound,event,'z:'+event_id,clock)
                db.execute("UPDATE channel_receipts SET outcome='queued',job_id=? WHERE workspace_id=? AND event_id=?",
                           (job,*keys))
    if bound:
        elapsed = (time.perf_counter()-started)*1000
        with _lock:
            key = (bound['tenant_id'],bound['account_id'])
            _acks.setdefault(key,deque(maxlen=256)).append(elapsed)
            _acks.move_to_end(key)
            if len(_acks)>512:
                _acks.popitem(last=False)
    return {'received':True}


@router.post('/api/webhooks/zernio')
async def receive(request:Request):
    zernio.local_only()
    buf=bytearray()
    async for chunk in request.stream():
        if len(buf)+len(chunk)>MAX_BYTES:
            raise HTTPException(413,'event_too_large')
        buf.extend(chunk)
    return accept(bytes(buf),request.headers.get('X-Zernio-Signature',''),
                  request.headers.get('X-Zernio-Event-Id',''),value(SECRET_REF))


def sync_page(db,actor,aid,surface,grant,cursor,next_cursor,records):
    """Apply a bounded mock page. Cursor and queue insertions share one commit."""
    zernio.local_only()
    if actor['role']!='admin' or surface not in ('dm','public') or len(records)>100:
        raise HTTPException(403,'sync_denied')
    bound=zernio.binding(db,actor,aid)
    if bound['channel']=='whatsapp':
        from . import zernio_phone
        phone=zernio_phone.lookup(db,actor['tenant_id'],aid)
        if (not zernio_phone.active(phone,grant,int(time.time())) or phone['history']!='requested'
                or surface!='dm' or phone['mode']!='coexistence'):
            raise HTTPException(409,'history_unavailable')
    if bound['channel']=='telegram':
        raise HTTPException(409,'bot_history_unavailable')
    if bound['grant_version']!=grant or zernio.decision(bound,surface+'.read')!='eligible':
        raise HTTPException(409,'invalid_grant')
    args=(actor['tenant_id'],aid,surface,grant)
    clock=int(time.time())
    db.execute('INSERT INTO channel_sync VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',(*args,'',clock))
    changed=db.execute("""UPDATE channel_sync SET cursor_value=?,updated_at=? WHERE tenant_id=? AND account_id=?
        AND surface=? AND grant_version=? AND cursor_value=?""",(next_cursor,clock,*args,cursor))
    if changed.rowcount!=1:
        raise HTTPException(409,'stale_cursor')
    for data in records:
        event=normalize(data)
        owner=mapping(db,event)
        if not owner or owner['account_id']!=aid or event['surface']!=surface or event['type'] not in ('message','comment.received'):
            raise HTTPException(403,'wrong_account')
        enqueue(db,bound,event,'import:'+surface+':'+event['id'],clock,True)
    return {'cursor':next_cursor,'partial':bound['channel']=='x','count':len(records)}


def project(db,account,event):
    """Return true only for a new private inbound that needs the standard ticket pipeline."""
    from .service import apply_status
    aid,tid = account['id'],account['tenant_id']
    bound = one(db, """SELECT b.grant_version,b.status,p.enabled FROM channel_bindings b
        JOIN channel_profiles p ON p.tenant_id=b.tenant_id WHERE b.tenant_id=? AND b.account_id=?""",(tid,aid))
    if not bound or bound['grant_version']!=event['grant'] or bound['status']!='active' or not bound['enabled']:
        raise ValueError('stale_grant')
    if event['type']=='account.disconnected':
        from .followups import stop
        stop(db,tid,'ACCOUNT_DISCONNECTED',account=aid)
        db.execute("UPDATE channel_bindings SET status='revoked',grant_version=grant_version+1 WHERE account_id=? AND tenant_id=?",(aid,tid))
        db.execute("UPDATE service_accounts SET state='disconnected' WHERE id=? AND tenant_id=?",(aid,tid))
        return False
    if event['type'] in ('review.new','review.updated'):
        from .zernio_reviews import project
        project(db,account,event)
        return False
    if event['type']=='status':
        apply_status(db,aid,event['id'],event['status'],event['at'])
        update_status(db,tid,aid,event['id'])
        return False
    phone=None
    if account['channel']=='whatsapp':
        from . import zernio_phone
        phone=zernio_phone.lookup(db,tid,aid)
        if phone and event['imported'] and phone['history'] not in ('requested','partial'):
            return False
        if phone and event['type']=='message' and not event['imported'] and event['at']>int(time.time())+60:
            raise ValueError('future_phone_message')
        if phone and not zernio_phone.active(phone,event['grant'],int(time.time())):
            event['standby']=True
    thread=(tid,aid,event['surface'],event['thread'])
    db.execute('INSERT INTO channel_threads VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING',(*thread,uid()))
    thread_id=one(db,"""SELECT id FROM channel_threads WHERE tenant_id=? AND account_id=?
        AND surface=? AND external_thread=?""",thread)['id']
    if event['type']=='conversation.control_changed':
        if phone and event['owner']=='app':
            return False  # Only explicit authorized resumption clears the external owner.
        applied=db.execute("""INSERT INTO channel_control VALUES(?,?,?,?,?)
            ON CONFLICT(tenant_id,account_id,thread_id) DO UPDATE SET owner=excluded.owner,changed_at=excluded.changed_at
            WHERE excluded.changed_at>channel_control.changed_at""",(tid,aid,thread_id,event['owner'],event['at']))
        if applied.rowcount:
            from .zernio_automation import control_changed
            control_changed(db,tid,aid,thread_id,event['owner'])
        return False
    public = event['surface']=='public'
    echo = event['direction']=='out'
    historical = event['imported']
    stored = db.execute("""INSERT INTO channel_items(tenant_id,account_id,surface,thread_id,platform_id,
        external_id,direction,occurred_at,imported,preview_text,parent_id,status,author_ref)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING""",
        (tid,aid,event['surface'],thread_id,event['id'],event['provider_id'],event['direction'],event['at'],
         int(historical),event['body'] if public or historical or echo else None,event.get('parent'),
         'sent' if echo else 'standby' if event.get('standby') else 'received',event.get('author',event['user'])))
    if (not stored.rowcount and phone and not historical and
            int(time.time())-86400<event['at']<=int(time.time())):
        # Imported/live overlap: prefer the verified live envelope once.
        stored=db.execute("""UPDATE channel_items SET imported=0,occurred_at=?,status=?,preview_text=?
                 WHERE tenant_id=? AND account_id=? AND surface='dm' AND platform_id=? AND external_id=?
                 AND thread_id=? AND direction=? AND imported=1""",
                 (event['at'],'sent' if echo else 'standby' if event.get('standby') else 'received',
                  event['body'] if echo else None,tid,aid,event['id'],event['provider_id'],thread_id,event['direction']))
    if stored.rowcount and echo and phone:
        zernio_phone.source(db,account,event,thread_id)
    if not stored.rowcount or public or historical:
        return False
    if echo:
        apply_status(db,aid,event['id'],'sent',event['at'])
        update_status(db,tid,aid,event['id'])
        return False
    if account['channel']=='whatsapp':
        from .zernio_sandbox import activate
        activate(db,account,event)
    control=one(db,"SELECT owner FROM channel_control WHERE tenant_id=? AND account_id=? AND thread_id=?",
                (tid,aid,thread_id))
    event['suppress']=account['channel'] in {'x','telegram'} or event.get('standby') or (control and control['owner']!='app')
    return True


def update_status(db,tid,aid,ident):
    # Positive delivery evidence outranks failures. An older sent echo cannot undo a failure.
    history=db.execute('SELECT status FROM service_status_history WHERE account_id=? AND provider_id=?',(aid,ident))
    statuses={row['status'] for row in history.fetchall()}
    state=next((s for s in ('read','delivered','failed','sent') if s in statuses),None)
    if state:
        db.execute("""UPDATE channel_items SET status=? WHERE tenant_id=? AND account_id=?
                   AND surface='dm' AND platform_id=? AND direction='out'""",(state,tid,aid,ident))

# Per-process sample of newly committed mapped deliveries. Never store request data.
_lock = Lock()
_acks = OrderedDict()


def sync_state(db,tid,aid):
    info = one(db,"""SELECT b.status,p.enabled,s.updated_at,
        EXISTS(SELECT 1 FROM service_events e WHERE e.account_id=b.account_id
               AND e.state IN ('pending','dead') AND e.received_at<=?) AS delayed
        FROM channel_bindings b JOIN channel_profiles p ON p.tenant_id=b.tenant_id
        LEFT JOIN channel_sync s ON s.account_id=b.account_id AND s.tenant_id=b.tenant_id
              AND s.grant_version=b.grant_version AND s.surface='dm'
        WHERE b.tenant_id=? AND b.account_id=?""",(int(time.time())-5,tid,aid))
    if not info:
        return dict(delayed=True,last_sync=None)
    return dict(delayed=bool(info['delayed'] or not info['enabled'] or info['status']!='active'),
                last_sync=info['updated_at'])


@router.get('/api/v2/zernio/health/{aid}')
def metrics(aid:str,u=Depends(user)):
    from .zernio_connect import admin
    admin(u)
    tid = u['tenant_id']
    with transaction() as db:
        bound = zernio.binding(db,u,aid)
        state = sync_state(db,tid,aid)
        queue = one(db,"""SELECT COUNT(*) AS backlog,
            COUNT(CASE WHEN state='dead' THEN 1 END) AS dead, MIN(received_at) AS oldest
            FROM service_events WHERE account_id=? AND state IN ('pending','dead')""",(aid,))
        oldest = queue.pop('oldest')
        queue['age_s'] = max(0,int(time.time())-oldest) if oldest is not None else 0
        dispatch = one(db,"""SELECT COUNT(*) AS total,
            COUNT(CASE WHEN o.state='sending' THEN 1 END) AS sending,
            COUNT(CASE WHEN o.state='unknown' THEN 1 END) AS uncertain,
            COUNT(CASE WHEN o.error='rate_limited' THEN 1 END) AS limited,
            COUNT(CASE WHEN o.state='retry' THEN 1 END) AS retrying
            FROM service_outbox o JOIN service_messages m ON m.id=o.message_id AND m.tenant_id=o.tenant_id
            WHERE m.account_id=? AND o.tenant_id=? AND m.direction='out'""",(aid,tid))
        receipts = one(db,"""SELECT COUNT(*) AS updates,
            COUNT(DISTINCT CASE WHEN status IN ('delivered','read') THEN provider_id END) AS delivered
            FROM service_status_history WHERE account_id=?""",(aid,))
        with _lock:
            values = sorted(_acks.get((tid,aid),()))
        return dict(**state,active=bool(bound['enabled'] and bound['status']=='active' and bound['state']=='verified'),
                    queue=queue,dispatch=dispatch,receipts=receipts,
                    process_ack=dict(samples=len(values),p95_ms=round(values[(95*len(values)-1)//100],2) if values else None))
