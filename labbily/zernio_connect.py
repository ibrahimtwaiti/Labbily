"""Simulated hosted authorization. A client can accept or decline, never select the verified identity."""
import json
import os
import secrets
import time

from fastapi import Depends, HTTPException, Request

from . import zernio as gateway
from . import simulation
from .db import audit, one, rows, transaction, uid
from .main import user
from .saas import lock_tenant
from .security import digest, limit, permit
from .service_api import router

RETURN = '/app/channels'
KIND = 'zernio-local'


def admin(actor):
    permit(actor, 'settings')
    if actor['role'] != 'admin' or actor.get('api_key_id'):
        raise HTTPException(403, 'admin_required')
    gateway.local_only()


def require_source(entry):
    if entry['transfer_stage']!='source':
        raise HTTPException(409,'transfer_in_progress')


def profile(db, actor):
    tid = actor['tenant_id']
    lock_tenant(db, tid)
    gateway.ensure_enabled(db, tid)
    row = one(db, """SELECT p.*,t.name FROM channel_profiles p JOIN tenants t ON t.id=p.tenant_id
                  WHERE p.tenant_id=? AND p.enabled=1 AND t.status!='suspended'""", (tid,))
    if not row:
        raise HTTPException(409, 'provider_paused')
    return row


def directory(db, actor):
    if actor['role'] != 'admin' or not simulation.allowed():
        return None
    tid = actor['tenant_id']
    gateway.ensure_enabled(db, tid)
    info = one(db, """SELECT t.name FROM channel_profiles p JOIN tenants t ON t.id=p.tenant_id
                WHERE t.id=? AND t.status!='suspended' AND p.enabled=1""", (tid,))
    if not info:
        return None
    return {'workspace': info['name'], 'mode':'simulation', 'channels':list(gateway.REGISTRY),
            'teams':rows(db, 'SELECT id,name FROM workspace_teams WHERE tenant_id=? ORDER BY name,id', (tid,)),
            'linked':rows(db, """SELECT a.id,a.channel,a.label,b.status,b.verified_at,a.state,b.transfer_stage,
                    CASE WHEN l.account_id IS NULL THEN NULL WHEN l.grant_version=b.grant_version
                        AND l.health='connected' AND l.checked_at>? THEN 'connected' ELSE 'reverify' END AS phone_health,
                    COALESCE(i.private_count,0) AS private_count, COALESCE(i.public_count,0) AS public_count,
                    COALESCE(i.imports,0) AS imports, i.last_item_at
                FROM channel_bindings b
                JOIN service_accounts a ON a.id=b.account_id AND a.tenant_id=b.tenant_id
                LEFT JOIN channel_phone_links l ON l.account_id=b.account_id AND l.tenant_id=b.tenant_id
                LEFT JOIN (SELECT account_id,tenant_id,MAX(occurred_at) AS last_item_at,
                    SUM(CASE WHEN surface='dm' THEN 1 ELSE 0 END) AS private_count,
                    SUM(CASE WHEN surface='public' THEN 1 ELSE 0 END) AS public_count,
                    SUM(imported) AS imports FROM channel_items WHERE tenant_id=? GROUP BY tenant_id,account_id) i
                ON i.account_id=a.id AND i.tenant_id=a.tenant_id
                WHERE b.tenant_id=? ORDER BY a.id""", (int(time.time())-3600,tid,tid))}


def session_key(request):
    cookie = request.cookies.get('labbily_session') or request.cookies.get('wasla_session')
    if not cookie:
        raise HTTPException(403, 'session_required')
    return digest(cookie)


def team_access(db, tid, team):
    if team and not one(db,'SELECT id FROM workspace_teams WHERE tenant_id=? AND id=?',(tid,team)):
        raise HTTPException(404,'team_not_found')


@router.post('/api/v2/zernio/start')
def start(data: dict, request: Request, u=Depends(user)):
    admin(u)
    replace=data.get('replace')=='confirmed'
    if 'replace' in data and (not replace or data.get('channel')!='tiktok' or not data.get('account')):
        raise HTTPException(422,'replacement_confirmation_required')
    if set(data) - {'channel','team','account','replace','location'} or any(not isinstance(v,str) for v in data.values()):
        raise HTTPException(422, 'invalid_request')
    channel, aid, team = data.get('channel'), data.get('account',''), data.get('team','')
    slot=data.get('location','')
    if 'location' in data and (channel!='googlebusiness' or aid or slot not in ('north','south')):
        raise HTTPException(422,'invalid_location')
    if channel not in gateway.REGISTRY:
        raise HTTPException(422, 'unsupported_channel')
    tid, session, clock = u['tenant_id'], session_key(request), int(time.time())
    with transaction() as db:
        p = profile(db,u)
        limit(db,'zernio-connect:'+tid,30,600)
        team_access(db,tid,team)
        grant = 0
        if aid:
            existing = gateway.binding(db,u,aid)
            require_source(existing)
            if existing['channel'] != channel or team:
                raise HTTPException(409,'account_mismatch')
            grant = existing['grant_version']
        state = secrets.token_urlsafe(32)
        if channel=='googlebusiness':
            from .zernio_reviews import location
            slot=location(db,tid,aid)['slot'] if aid else slot or 'north'
        safe = json.dumps([channel,aid,grant,team,RETURN,replace,slot])
        db.execute("""DELETE FROM meta_data_sessions WHERE kind=? AND tenant_id=?
            AND (expires_at<=? OR (user_id=? AND session_hash=?))""",(KIND,tid,clock,u['id'],session))
        db.execute("""INSERT INTO meta_data_sessions
            (state_hash,tenant_id,user_id,session_hash,kind,app_id,config_id,api_version,expires_at)
            VALUES(?,?,?,?,?,?,?,?,?)""",(digest(state),tid,u['id'],session,KIND,p['profile_id'],safe,
                                      str(p['revision']),clock+300))
        audit(db,u,'zernio.started',aid or tid,channel)
    return {'state':state,'mode':'simulation','return_path':RETURN,'expires_at':clock+300}


def consume(data, request, actor):
    state = data.get('state')
    if set(data) != {'state','decision'} or not isinstance(state,str) or data['decision'] not in ('allow','deny','cancel'):
        raise HTTPException(422,'invalid_request')
    with transaction() as db:
        p = profile(db,actor)
        params = (digest(state),KIND,actor['tenant_id'],actor['id'],session_key(request),
                  p['profile_id'],str(p['revision']),int(time.time()))
        changed = db.execute("""UPDATE meta_data_sessions SET stage='consumed'
            WHERE state_hash=? AND kind=? AND tenant_id=? AND user_id=? AND session_hash=?
            AND app_id=? AND api_version=? AND expires_at>? AND stage='started'""",params)
        if changed.rowcount != 1:
            raise HTTPException(403,'invalid_session')
        row = one(db,'SELECT config_id FROM meta_data_sessions WHERE state_hash=?',(params[0],))
        audit(db,actor,'zernio.consent.'+data['decision'],actor['tenant_id'])
        return p, json.loads(row['config_id'])


def observe(p,channel):
    """Deterministic mock of server-side identity and grant verification."""
    gateway.local_only()
    external = digest(p['workspace_id']+'|'+p['profile_id']+'|'+channel)
    return gateway.Observation(p['workspace_id'],p['profile_id'],external,channel,gateway.REGISTRY[channel])


@router.post('/api/v2/zernio/complete')
def complete(data:dict, request:Request, u=Depends(user)):
    admin(u)
    expected, params = consume(data,request,u)
    channel,aid,grant,team,redirect,*optional=params
    replace=bool(optional and optional[0])
    if data['decision'] != 'allow':
        return {'connected':False,'reason':'oauth_denied' if data['decision']=='deny' else 'cancelled'}
    observed = observe(expected,channel)
    with transaction() as db:
        p = profile(db,u)
        if (redirect != RETURN or p['revision'] != expected['revision'] or observed.channel != channel
                or (p['workspace_id'],p['profile_id']) != (observed.workspace,observed.profile)
                or not observed.permissions or not observed.permissions <= gateway.REGISTRY[channel]):
            raise HTTPException(409,'profile_mismatch')
        if channel=='googlebusiness':
            from . import zernio_reviews
            slot=optional[1] if len(optional)>1 else 'north'
            observed,ref=zernio_reviews.verify(observed,slot)
            if aid and zernio_reviews.location(db,u['tenant_id'],aid)['location_ref']!=ref:
                raise HTTPException(409,'location_mismatch')
            if not aid and one(db,'SELECT 1 FROM channel_locations WHERE location_ref=?',(ref,)):
                raise HTTPException(409,'location_taken')
        if channel=='tiktok':
            from . import zernio_tiktok
            if aid:
                previous=gateway.binding(db,u,aid)
                require_source(previous)
                if previous['channel']!=channel or previous['grant_version']!=grant:
                    raise HTTPException(409,'account_mismatch')
                if not replace:
                    observed=zernio_tiktok.resolve(db,u['tenant_id'],observed,previous['external_account'])
            observed=zernio_tiktok.connect(db,u['tenant_id'],observed,aid,replace)
            if replace:
                zernio_tiktok.evidence(observed.external)
                prior=aid
                audit(db,u,'tiktok.replaced',aid)
                aid=''
        if aid:
            current = gateway.binding(db,u,aid)
            require_source(current)
            if (current['external_account'],current['grant_version'],current['channel']) != (observed.external,grant,channel):
                raise HTTPException(409,'account_mismatch')
            db.execute("""UPDATE channel_bindings SET status='active',grant_version=grant_version+1,
                verified_at=?,permissions=? WHERE tenant_id=? AND account_id=?""",
                (int(time.time()),json.dumps(sorted(observed.permissions)),u['tenant_id'],aid))
            db.execute("UPDATE service_accounts SET state='verified' WHERE tenant_id=? AND id=?",(u['tenant_id'],aid))
            audit(db,u,'zernio.reauthorized',aid)
        else:
            team_access(db,u['tenant_id'],team)
            aid = gateway.bind(db,u,observed)
            if channel=='googlebusiness':
                db.execute('INSERT INTO channel_locations VALUES(?,?,?,?)',(u['tenant_id'],aid,ref,slot))
                db.execute('UPDATE service_accounts SET label=? WHERE id=? AND tenant_id=?',
                           ('Google · '+slot,aid,u['tenant_id']))
            if replace:
                tid=u['tenant_id']
                db.execute('''UPDATE service_accounts SET grants_restricted=(SELECT grants_restricted
                       FROM service_accounts WHERE tenant_id=? AND id=?) WHERE tenant_id=? AND id=?''',(tid,prior,tid,aid))
                for g in rows(db,'SELECT * FROM workspace_channel_grants WHERE tenant_id=? AND account_id=?',(tid,prior)):
                    db.execute('INSERT INTO workspace_channel_grants VALUES(?,?,?,?,?,?)',
                               (uid(),tid,aid,g['subject_type'],g['subject_id'],int(time.time())))
            if team:
                db.execute('UPDATE service_accounts SET grants_restricted=1 WHERE tenant_id=? AND id=?',(u['tenant_id'],aid))
                db.execute("INSERT INTO workspace_channel_grants VALUES(?,?,?,'team',?,?)",
                           (uid(),u['tenant_id'],aid,team,int(time.time())))
        return {'connected':True,'account':aid,'channel':channel,'mode':'simulation',
                **({'location':slot} if channel=='googlebusiness' else {}),
                'verified_at':one(db,'SELECT verified_at FROM channel_bindings WHERE account_id=?',(aid,))['verified_at']}


@router.post('/api/v2/zernio/accounts/{aid}/{operation}')
def lifecycle(aid:str, operation:str, u=Depends(user)):
    admin(u)
    with transaction() as db:
        p = profile(db,u)
        current = gateway.binding(db,u,aid)
        require_source(current)
        if operation == 'health':
            if current['status'] != 'active':
                return {'status':current['status'],'verified_at':current['verified_at']}
            result = observe(p,current['channel'])
            if current['channel']=='googlebusiness':
                from . import zernio_reviews
                loc=zernio_reviews.location(db,u['tenant_id'],aid)
                try:
                    result,ref=zernio_reviews.verify(result,loc['slot'])
                    if ref!=loc['location_ref']:
                        raise HTTPException(409,'location_mismatch')
                except HTTPException:
                    result=gateway.Observation('','','','googlebusiness',frozenset())
            if current['channel']=='tiktok':
                from . import zernio_tiktok
                result=zernio_tiktok.resolve(db,u['tenant_id'],result,current['external_account'])
                zernio_tiktok.evidence(result.external)
            healthy = (result.external == current['external_account'] and result.profile == p['profile_id']
                       and result.workspace == p['workspace_id'] and result.channel == current['channel']
                       and set(json.loads(current['permissions'])) <= result.permissions)
            status = 'active' if healthy else 'expired'
        elif operation == 'disconnect':
            status = 'revoked'
        else:
            raise HTTPException(404,'unknown_operation')
        clock = int(time.time())
        db.execute("""UPDATE channel_bindings SET status=?,verified_at=?,grant_version=grant_version+?
                   WHERE tenant_id=? AND account_id=?""",
                   (status,clock,int(status!=current['status']),u['tenant_id'],aid))
        if status!='active':
            from .followups import stop
            stop(db,u['tenant_id'],'ACCOUNT_DISCONNECTED',account=aid,actor=u)
            db.execute("UPDATE service_accounts SET state='disconnected' WHERE tenant_id=? AND id=?",(u['tenant_id'],aid))
        audit(db,u,'zernio.'+operation,aid,status)
        return {'status':status,'verified_at':clock}


@router.post('/api/v2/zernio/offboard')
def offboard(data:dict, u=Depends(user)):
    """Export a scoped manifest and simulate profile deletion without releasing numbers or deleting history."""
    admin(u)
    if data != {'confirm':'retain_history','number_owner':'customer'}:
        raise HTTPException(422,'confirm_retention_and_ownership')
    tid = u['tenant_id']
    with transaction() as db:
        profile(db,u)
        manifest = directory(db,u)['linked']
        if any(row['status'] != 'revoked' for row in manifest):
            raise HTTPException(409,'disconnect_all_first')
        db.execute('UPDATE channel_profiles SET enabled=0,revision=revision+1 WHERE tenant_id=?',(tid,))
        db.execute('DELETE FROM meta_data_sessions WHERE tenant_id=? AND kind=?',(tid,KIND))
        audit(db,u,'zernio.offboard',tid,'profile_retained')
        return {'export':manifest,'number_owner':'customer','release':False,'delete':False,
                'profile_delete_impact':[item['id'] for item in manifest],'retained':'history_and_claims'}
