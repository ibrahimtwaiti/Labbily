"""Server-side TikTok Business evidence and per-inbound local reply reservations."""
import json
import time
from datetime import datetime,timezone

from fastapi import Depends,HTTPException

from . import zernio
from .db import audit,one,rows,transaction,uid
from .main import user
from .saas import lock_tenant
from .security import digest
from .service_api import router
from .zernio_connect import admin

WINDOW=48*3600
MAX_REPLIES=10
IMAGES={'image/jpeg':5*1024*1024,'image/png':5*1024*1024}
PREFIX='tiktok-local-v1'


def observe(external):
    """No live probe. SA is the sole region attested by this fixture."""
    zernio.local_only()
    return dict(account=external,tiktokAccountType='business',app='business',region='SA',
                advanced=True,verified=False,messaging=True,images=True,moderation=True)


def evidence(external):
    proof=observe(external)
    if (not isinstance(proof,dict) or proof.get('account')!=external or proof.get('tiktokAccountType')!='business'
            or proof.get('app')!='business' or not (proof.get('advanced') is True or proof.get('verified') is True)):
        raise HTTPException(409,'tiktok_business_required')
    if proof.get('region')!='SA':
        raise HTTPException(409,'tiktok_region_unknown')
    if proof.get('messaging') is not True:
        raise HTTPException(409,'tiktok_dm_disabled')
    return proof


def resolve(db,tid,observed,expected):
    # Local provider fixture identities are deterministic, including replacement accounts.
    if observed.external==expected:
        return observed
    prior=rows(db,"""SELECT b.account_id FROM channel_bindings b JOIN service_accounts a
        ON a.id=b.account_id AND a.tenant_id=b.tenant_id WHERE b.tenant_id=? AND a.channel='tiktok'
        AND b.status IN ('revoked','expired')""",(tid,))
    if any(digest(observed.external+r['account_id'])==expected for r in prior):
        return zernio.Observation(observed.workspace,observed.profile,expected,'tiktok',observed.permissions)
    raise HTTPException(409,'account_mismatch')


def connect(db,tid,observed,aid,replace):
    evidence(observed.external)
    if not zernio.PRIVATE<=observed.permissions:
        raise HTTPException(409,'missing_grant')
    existing=one(db,"""SELECT b.account_id FROM channel_bindings b JOIN service_accounts a
        ON a.tenant_id=b.tenant_id AND a.id=b.account_id WHERE b.tenant_id=? AND a.channel='tiktok'
        AND b.status NOT IN ('revoked','expired')""",(tid,))
    if existing and existing['account_id']!=aid:
        raise HTTPException(409,'tiktok_already_linked')
    if replace:
        if not aid or existing:
            raise HTTPException(409,'disconnect_before_replacement')
        if one(db,"""SELECT 1 FROM service_outbox o JOIN service_messages m
                  ON o.tenant_id=m.tenant_id AND o.message_id=m.id WHERE m.tenant_id=? AND m.account_id=?
                  AND o.state IN ('queued','sending','unknown','retry')""",(tid,aid)):
            raise HTTPException(409,'reconcile_before_retry')
        return zernio.Observation(observed.workspace,observed.profile,digest(observed.external+aid),
                                  'tiktok',observed.permissions)
    if not aid and one(db,"""SELECT 1 FROM channel_bindings b JOIN service_accounts a ON a.id=b.account_id
            AND a.tenant_id=b.tenant_id WHERE b.tenant_id=? AND a.channel='tiktok'""",(tid,)):
        raise HTTPException(409,'explicit_replacement_required')
    return observed


def key(tid,aid,identity,mid):
    return 'tt:'+digest(json.dumps([tid,aid,identity,mid]))+':'


def status(db,b,ticket,at,*,exclude=''):
    tid,aid=b['tenant_id'],b['account_id']
    result=dict(state='inbound_required',remaining=None,deadline=None,image=False,account_eligible=False)
    if (b['channel']!='tiktok' or b['transfer_stage']!='source' or ticket['tenant_id']!=tid
            or any(zernio.decision(b,op)!='eligible' for op in ('dm.read','dm.reply'))):
        return dict(result,state='missing_grant')
    try:
        proof=evidence(b['external_account'])
    except HTTPException as exc:
        return dict(result,state=exc.detail)
    result.update(image=proof.get('images') is True,account_eligible=True)
    entry=one(db,"""SELECT m.provider_id,m.occurred_at,c.status,o.owner,i.provider_user_id,c.author_ref
        FROM service_messages m JOIN service_identities i ON i.id=? AND i.account_id=m.account_id AND i.tenant_id=m.tenant_id
        JOIN channel_items c ON c.platform_id=m.provider_id AND c.tenant_id=m.tenant_id AND c.account_id=m.account_id
        LEFT JOIN channel_control o ON o.tenant_id=m.tenant_id AND o.account_id=m.account_id AND o.thread_id=c.thread_id
        WHERE m.ticket_id=? AND m.tenant_id=? AND m.account_id=? AND m.direction='in'
        AND c.imported=0 AND c.direction='in' AND c.surface='dm' ORDER BY m.occurred_at DESC,m.id DESC LIMIT 1""",
        (ticket['identity_id'],ticket['id'],tid,aid))
    if (not entry or entry['provider_user_id']!=entry['author_ref'] or entry['status']=='standby'
            or entry['owner'] not in (None,'app') or not 0<entry['occurred_at']<=at
            or entry['occurred_at']!=ticket['last_customer_at']):
        return result
    deadline=entry['occurred_at']+WINDOW
    prefix=key(tid,aid,ticket['identity_id'],entry['provider_id'])
    count=one(db,"""SELECT count(*) AS n FROM channel_usage WHERE tenant_id=? AND account_id=?
            AND resource='tiktok_reply' AND operation_id LIKE ? AND operation_id<>? AND state!='released'""",
            (tid,aid,prefix+'%',exclude))['n']
    reason='eligible'
    if at>=deadline:
        reason='tiktok_window_closed'
    elif count>=MAX_REPLIES:
        reason='tiktok_capacity'
    elif one(db,"""SELECT 1 FROM service_consents WHERE tenant_id=? AND identity_id=?
             AND purpose='conversation_automation' AND revoked_at IS NOT NULL""",(tid,ticket['identity_id'])):
        # A human can still reply to a subsequent question. Automation requires renewed consent.
        result['automation_revoked']=True
    return dict(result,state=reason,deadline=deadline,remaining=max(0,MAX_REPLIES-count) if at<deadline else 0)


def track(db,b,resource,operation):
    tid,aid=b['tenant_id'],b['account_id']
    now=int(time.time())
    period=datetime.fromtimestamp(now,timezone.utc).strftime('%Y-%m')
    if one(db,'SELECT 1 FROM channel_cost_limits WHERE tenant_id=? AND period=? AND suspended=1',(tid,period)):
        raise HTTPException(409,'billing_block')
    db.execute("""INSERT INTO channel_usage VALUES(?,?,?,?,?,1,?,0,NULL,'simulation',?,?)
        ON CONFLICT DO NOTHING""",(tid,aid,period,operation,resource,PREFIX,now,now))


def authorize(db,b,ticket,payload,body,target,enqueue):
    tid,aid=b['tenant_id'],b['account_id']
    lock_tenant(db,tid)
    prefix=key(tid,aid,ticket['identity_id'],target['platform_id'])
    op=prefix+uid() if enqueue else payload.get('tiktok_reply','')
    if not op.startswith(prefix) or (not enqueue and not one(db,"""SELECT 1 FROM channel_usage
        WHERE tenant_id=? AND account_id=? AND resource='tiktok_reply' AND operation_id=? AND state='simulation'""",
        (tid,aid,op))):
        raise HTTPException(409,'tiktok_window_changed')
    current=status(db,b,ticket,int(time.time()),exclude=op)
    if current['state']!='eligible':
        raise HTTPException(409,current['state'])
    if current.get('automation_revoked') and payload.get('followup_id'):
        raise HTTPException(409,'OPT_OUT')
    if payload.get('kind')=='image':
        item=one(db,"""SELECT * FROM service_media WHERE tenant_id=? AND ticket_id=? AND id=?
            AND scan_state='attached'""",(tid,ticket['id'],payload.get('attachment_id')))
        from .service_media import sendable
        if (body.strip() or not current['image'] or not item or not sendable(item)
                or not 0<item['size_bytes']<=IMAGES.get(item['mime_type'],0)):
            raise HTTPException(409,'tiktok_image_unavailable')
    track(db,b,'tiktok_reply',op)
    payload['tiktok_reply']=op


@router.post('/api/v2/zernio/tiktok/{aid}/moderate')
def moderate(aid:str,data:dict,u=Depends(user)):
    """Only hide/unhide an eligible synthetic comment on this account's own content."""
    admin(u)
    if (set(data)!={'thread','parent','hide','grant','confirmed'} or data['confirmed'] is not True
            or type(data['hide'])!=bool or type(data['grant'])!=int):
        raise HTTPException(422,'confirm_target')
    from .zernio_social import segment,granted
    tid=u['tenant_id']
    with transaction() as db:
        lock_tenant(db,tid)
        b=zernio.binding(db,u,aid)
        granted(b,'public',True)
        if (b['channel']!='tiktok' or b['grant_version']!=data['grant']
                or evidence(b['external_account']).get('moderation') is not True):
            raise HTTPException(409,'moderation_unavailable')
        state='hidden' if data['hide'] else 'received'
        if not db.execute("""UPDATE channel_items SET status=? WHERE tenant_id=? AND account_id=?
            AND thread_id=? AND platform_id=? AND direction='in' AND imported=0 AND surface='public' AND status=?
            AND EXISTS(SELECT 1 FROM channel_public_grants g WHERE g.tenant_id=channel_items.tenant_id
                AND g.account_id=channel_items.account_id AND g.thread_id=channel_items.thread_id
                AND g.parent_ref=channel_items.platform_id AND g.author_ref=channel_items.author_ref
                AND g.grant_version=? AND g.expires_at>?)""",
            (state,tid,aid,segment(data['thread']),segment(data['parent']),'received' if data['hide'] else 'hidden',
             b['grant_version'],int(time.time()))).rowcount:
            raise HTTPException(409,'public_target_unavailable')
        track(db,b,'tiktok_moderation','moderate:'+uid())
        audit(db,u,'tiktok.'+state,aid)
        return dict(state=state)
