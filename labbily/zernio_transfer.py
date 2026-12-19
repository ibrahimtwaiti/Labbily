"""Local cutover rehearsal. The direct destination cannot acquire a real credential or send."""
import json
import time
from typing import Literal

from fastapi import Depends, HTTPException, Query, Response

from . import zernio, zernio_connect as connect
from .db import audit, one, postgres, rows, transaction
from .security import permit
from .service_api import router, user

META = {'whatsapp','instagram','messenger'}
STEPS = {('source','pause'):'paused', ('paused','cancel'):'source',
         ('paused','switch'):'mock_meta', ('mock_meta','rollback'):'restoring',
         ('restoring','resume'):'source'}


def preflight(profile, entry):
    """Observe only the original synthetic identity. No actual PIN, phone or template inputs."""
    fixture = connect.observe(profile,entry['channel'])
    matches = (fixture.workspace,fixture.external,fixture.profile)==(
        entry['workspace_id'],entry['external_account'],entry['profile_id'])
    return (matches and zernio.PRIVATE <= fixture.permissions and entry['state']=='verified'
            and zernio.PRIVATE <= set(json.loads(entry['permissions'])))


def mock_destination(entry):
    # Fixed local fixture only. A real provider must establish every applicable field independently.
    zernio.local_only()
    return dict(owner=entry['tenant_id'],asset=entry['external_account'],phone=True,pin=True,
                templates=True,subscription=True,outage_window=True)


def destination_ready(entry):
    if entry['channel'] not in META:
        return False
    proof=mock_destination(entry)
    checks=['subscription','outage_window']
    if entry['channel']=='whatsapp':
        checks.extend(['phone','pin','templates'])
    return (proof.get('owner')==entry['tenant_id'] and proof.get('asset')==entry['external_account']
            and all(proof.get(key) is True for key in checks))


def impact(db,actor,aid,profile):
    entry = zernio.binding(db,actor,aid)
    tid = actor['tenant_id']
    jobs = one(db,"""SELECT COUNT(CASE WHEN o.state IN ('sending','unknown') THEN 1 END) AS unresolved,
        COUNT(CASE WHEN o.state IN ('queued','retry') THEN 1 END) AS queued
        FROM service_outbox o JOIN service_messages m ON o.tenant_id=m.tenant_id AND o.message_id=m.id
        WHERE m.account_id=? AND m.tenant_id=? AND m.direction='out'""",(aid,tid))
    jobs['unresolved'] += one(db,"""SELECT COUNT(*) AS n FROM channel_items WHERE tenant_id=? AND account_id=?
            AND direction='out' AND status IN ('unknown','replying')""",(tid,aid))['n']
    stage = entry['transfer_stage']
    ready = preflight(profile,entry) and entry['status']==('active' if stage=='source' else 'paused')
    return dict(stage=stage,ready=ready,account=aid,count=1,version=entry['grant_version'],revision=profile['revision'],
                destination_ready=destination_ready(entry),destination='mock_meta' if entry['channel'] in META else None,source='zernio',
                verified_at=entry['verified_at'],**jobs)


@router.get('/api/v2/zernio/transfer/{aid}')
def inspect(aid:str,u=Depends(user)):
    connect.admin(u)
    with transaction() as db:
        return impact(db,u,aid,connect.profile(db,u))


@router.post('/api/v2/zernio/transfer/{aid}')
def transition(aid:str,data:dict,u=Depends(user)):
    connect.admin(u)
    if (set(data)!={'action','version','revision','confirm'} or data['confirm']!='mock_only'
            or not isinstance(data['action'],str) or any(type(data[k])!=int for k in ('version','revision'))):
        raise HTTPException(422,'confirm_mock_only')
    tid,action = u['tenant_id'],data['action']
    with transaction() as db:
        profile = connect.profile(db,u)
        # Account writers, including inbound processing, must finish before checking this grant.
        if postgres():
            db.execute('SELECT id FROM service_accounts WHERE id=? AND tenant_id=? FOR NO KEY UPDATE',(aid,tid))
        info = impact(db,u,aid,profile)
        target = STEPS.get((info['stage'],action))
        if not target or any(info[k]!=data[k] for k in ('version','revision')):
            raise HTTPException(409,'stale_transfer')
        if target=='mock_meta' and not info['destination']:
            raise HTTPException(409,'unsupported_destination')
        if target=='mock_meta' and not info['destination_ready']:
            raise HTTPException(409,'destination_unverified')
        if target in ('mock_meta','source'):
            if info['unresolved']:
                raise HTTPException(409,'reconcile_before_retry')
            if not info['ready']:
                raise HTTPException(409,'source_unverified')
        elif action=='pause' and not info['ready']:
            raise HTTPException(409,'source_unverified')
        # The mapping never points a Zernio id at the direct transport. A paused gate is
        # retained for every mock destination, even while the UI reports the simulated switch.
        changed = db.execute("""UPDATE channel_bindings SET transfer_stage=?,status=?,grant_version=grant_version+1,
                   verified_at=? WHERE tenant_id=? AND account_id=? AND grant_version=? AND transfer_stage=?""",
                   (target,'active' if target=='source' else 'paused',int(time.time()),tid,aid,
                    info['version'],info['stage']))
        if changed.rowcount!=1:
            raise HTTPException(409,'stale_transfer')
        if action=='pause':
            from .followups import stop
            stop(db,tid,'ACCOUNT_DISCONNECTED',account=aid,actor=u)
        audit(db,u,'zernio.transfer.'+action,aid,target)
        return impact(db,u,aid,profile)


@router.get('/api/v2/zernio/portable/{aid}')
def portable(aid:str,response:Response,dataset:Literal['messages','items','contacts']='messages',
             after:str=Query('',max_length=600),u=Depends(user)):
    """Stable entity keys for a paused local export. No free text, raw payloads or transport configuration."""
    connect.admin(u)
    permit(u,'export')
    response.headers['Cache-Control']='private, no-store'
    tid = u['tenant_id']
    with transaction() as db:
        entry = zernio.binding(db,u,aid)
        if dataset=='messages':
            query="""SELECT m.id AS cursor,m.id,m.ticket_id AS conversation,t.identity_id AS contact,
                m.provider_id,m.direction,m.kind,m.status,m.occurred_at,c.external_id,c.thread_id
                FROM service_messages m JOIN service_tickets t ON m.ticket_id=t.id AND t.tenant_id=m.tenant_id
                LEFT JOIN channel_items c ON c.tenant_id=m.tenant_id AND c.account_id=m.account_id
                   AND c.surface='dm' AND c.platform_id=m.provider_id
                WHERE m.tenant_id=? AND m.account_id=? AND m.direction IN ('in','out') AND m.id>?"""
        elif dataset=='items':
            query="""SELECT c.surface||'/'||c.platform_id AS cursor,c.platform_id,c.external_id,c.thread_id,
                t.external_thread,c.surface,c.parent_id,c.direction,c.status,c.imported,c.occurred_at
                FROM channel_items c JOIN channel_threads t ON c.thread_id=t.id AND c.account_id=t.account_id
                  AND t.tenant_id=c.tenant_id
                WHERE c.tenant_id=? AND c.account_id=? AND (c.surface||'/'||c.platform_id)>?"""
        else:
            query="""SELECT id AS cursor,id AS contact,customer_id,provider_user_id
                FROM service_identities WHERE tenant_id=? AND account_id=? AND id>?"""
        records=rows(db,query+' ORDER BY 1 LIMIT 201',(tid,aid,after))
        audit(db,u,'zernio.export.'+dataset,aid)
        return dict(schema_version=1,account=aid,channel=entry['channel'],provider='zernio',dataset=dataset,
                    provider_account=entry['external_account'],records=records[:200],
                    next=records[199]['cursor'] if len(records)>200 else None)
