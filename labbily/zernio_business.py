"""Disabled business paths. Mock contracts have no external transport or billing authority."""
import hashlib
import json
import re
import time
from fastapi import Depends, HTTPException
from . import zernio
from .db import audit, one, rows, transaction
from .main import user
from .service_api import get, router
from .service_templates import components, text_parameters
from .zernio_connect import admin, profile

EXAMPLE = {'ar':'مرحبًا {{1}}، طلبك جاهز للاستلام.', 'en':'Hello {{1}}, your order is ready for pickup.'}


def signup(db, actor, mode, observation=None):
    """Create a local Embedded Signup intent only after verifying server-owned evidence."""
    admin(actor)
    p = profile(db,actor)
    evidence = observation or {}
    if mode not in ('cloud','coexistence'):
        raise HTTPException(422,'unknown_mode')
    if (evidence.get('profile') != p['profile_id'] or not evidence.get('waba')
            or evidence.get('owner') != actor['tenant_id'] or evidence.get('eligible') is not True
            or (mode=='coexistence' and evidence.get('business_app_eligible') is not True)):
        raise HTTPException(409,'ownership_or_eligibility_unverified')
    return {'method':'GET','path':'/v1/connect/whatsapp','profileId':p['profile_id'],
            'onboarding':'business_app' if mode=='coexistence' else 'api','external_allowed':False,'number_release':False}


def link(db, actor, aid, permission):
    account=zernio.binding(db,actor,aid)
    if account['channel']!='whatsapp' or zernio.decision(account,permission)!='eligible':
        raise HTTPException(403,'unsupported_operation')
    return account


def catalog(db, actor, aid):
    link(db,actor,aid,'template')
    return rows(db,"""SELECT id,name,language,status,checked_at FROM service_templates
        WHERE tenant_id=? AND account_id=? ORDER BY name,language""",(actor['tenant_id'],aid))


def preview(db,actor,aid,ticket_id,template_id,parameters,*,previous=None):
    """Run the same server checks on preview and confirmation. Never queue a business send."""
    from .campaign_delivery import _preview
    from .service import settings
    account=link(db,actor,aid,'template')
    tid=actor['tenant_id']
    ticket=get(db,'service_tickets',ticket_id,actor)
    identity=get(db,'service_identities',ticket['identity_id'],actor)
    if identity['account_id']!=aid:
        raise HTTPException(404,'record_not_found')
    if one(db,'SELECT 1 FROM channel_sandbox WHERE tenant_id=? AND account_id=?',(tid,aid)):
        raise HTTPException(409,'sandbox_template_locked')
    if (ticket['status'] in ('closed','resolved') or settings(db,tid)['sending_paused'] or
            one(db,'SELECT 1 FROM contact_profiles WHERE contact_id=? AND blocked=1',(identity['customer_id'],))):
        raise HTTPException(409,'reply_blocked')
    clock=int(time.time())
    template=one(db,"""SELECT * FROM service_templates WHERE id=? AND tenant_id=? AND account_id=?
        AND status='APPROVED' AND checked_at>?""",(template_id,tid,aid,clock-86400))
    if not template or not one(db,"""SELECT 1 FROM service_consents WHERE tenant_id=? AND identity_id=?
        AND purpose='template_messages' AND revoked_at IS NULL""",(tid,identity['id'])):
        raise HTTPException(409,'approval_or_consent_required')
    parts=json.loads(template['components'])
    components(db,parts,{'parameters':parameters},ticket)
    result={'account':aid,'language':template['language'],'name':template['name'],'preview':_preview(parts,parameters),
            'window_open':clock-ticket['last_customer_at']<86400,'cost':'unverified','attachment':'unavailable',
            'dispatch':False,'version':ticket['version'],'grant':account['grant_version']}
    result['revision']=hashlib.sha256(json.dumps([ticket_id,template_id,parts,template['checked_at'],result],
                                                 sort_keys=True).encode()).hexdigest()
    if previous is not None and previous!=result['revision']:
        raise HTTPException(409,'preview_changed')
    return result


@router.post('/api/v2/zernio/whatsapp/{aid}/preview')
def inspect_preview(aid:str,data:dict,u=Depends(user)):
    admin(u)
    with transaction() as db:
        bound=link(db,u,aid,'template')
        if 'ticket' in data:
            if (set(data)-{'ticket','template','parameters','revision'}
                    or not all(isinstance(data.get(k),str) for k in ('ticket','template'))
                    or not isinstance(data.get('revision',''),str)):
                raise HTTPException(422,'invalid_preview')
            return preview(db,u,aid,data['ticket'],data.get('template'),data.get('parameters',[]),
                           previous=data.get('revision'))
        # A sample, never populate an approved template row from UI data or sandbox_start.
        language=data.get('language')
        if language not in ('ar','en') or set(data)-{'language','name','revision'}:
            raise HTTPException(422,'invalid_preview')
        text=EXAMPLE[language]
        name=text_parameters(text,[data.get('name')])[0]['text']
        token=hashlib.sha256(json.dumps([aid,bound['grant_version'],bound['revision'],text,name]).encode()).hexdigest()
        if 'revision' in data and token!=data['revision']:
            raise HTTPException(409,'preview_changed')
        return {'language':language,'preview':text.replace('{{1}}',name),'status':'sample',
                'attachment':'unavailable','cost':'unverified','dispatch':False,'revision':token}


def media(db,actor,aid,message_id,media_id,fetch,store):
    """Resolve one local recorded media grant. Never accept a caller-provided URL or storage key."""
    from . import media_policy, service_media
    zernio.local_only()
    account=link(db,actor,aid,'media')
    tid=actor['tenant_id']
    scope=get(db,'service_messages',message_id,actor)
    get(db,'service_tickets',scope['ticket_id'],actor,True)
    item=one(db,"""SELECT m.ticket_id,j.descriptor,j.id FROM service_messages m
        JOIN service_media_jobs j ON m.id=j.message_id AND j.tenant_id=m.tenant_id
        WHERE m.tenant_id=? AND m.account_id=? AND m.id=? AND j.account_id=m.account_id
        AND m.direction='in' AND j.state='pending'""",(tid,aid,message_id))
    if not item or not isinstance(media_id,str) or not re.fullmatch('[0-9]{1,64}',media_id) or json.loads(item['descriptor'])!={'id':media_id,'adapter':'zernio'}:
        raise HTTPException(404,'media_unavailable')
    response=fetch('/v1/whatsapp/media/'+media_id,accountId=account['external_account'],follow_redirects=False)
    if response.status_code!=200:
        raise HTTPException(502,'media_fetch_failed')
    mime=response.headers.get('content-type','').split(';')[0].lower()
    limit=media_policy.limit('whatsapp','reply',mime)
    if not limit:
        raise HTTPException(422,'unsupported_attachment')
    raw=bytearray()
    for part in response.iter_bytes(65536):
        if len(raw)+len(part)>limit:
            raise HTTPException(413,'attachment_too_large')
        raw.extend(part)
    checksum=service_media.check_bytes(bytes(raw),mime)
    key=service_media.released_key(tid,item['id'],'reply')
    store(key,bytes(raw),mime)
    db.execute('INSERT INTO service_media VALUES(?,?,?,?,?,?,?,?,?)',
               (item['id'],tid,item['ticket_id'],key,mime,len(raw),checksum,'attached',int(time.time())))
    db.execute("UPDATE service_media_jobs SET state='complete',media_id=id,descriptor='{}' WHERE id=? AND tenant_id=?",
               (item['id'],tid))
    db.execute("UPDATE service_tickets SET version=version+1 WHERE id=? AND tenant_id=?",(item['ticket_id'],tid))
    db.execute("UPDATE service_messages SET body='[مرفق جاهز للتنزيل الآمن]' WHERE id=? AND tenant_id=?",(message_id,tid))
    audit(db,actor,'zernio.media.validated',item['id'])
    return {'id':item['id'],'state':'attached','bytes':len(raw)}


def preflight(db,actor,aid,campaign_id,unit_minor=None):
    """Snapshot a non-dispatchable ledger for an explicitly selected draft only."""
    from .campaign_delivery import _eligibility, _directory_query, Filters
    admin(actor)
    link(db,actor,aid,'template')
    tid=actor['tenant_id']
    c=get(db,'workspace_campaigns',campaign_id,actor,True)
    if c['run_state']!='draft' or c['channel']!='whatsapp':
        raise HTTPException(409,'draft_required')
    if unit_minor is not None and (type(unit_minor)!=int or unit_minor<0):
        raise HTTPException(422,'invalid_estimate')
    segment=get(db,'contact_segments',c['segment_id'],actor)
    sql,args=_directory_query(Filters(**json.loads(segment['filters'])),tid)
    ledger=[]
    for contact in rows(db,sql+' ORDER BY c.id',args):
        identity=one(db,"""SELECT id FROM service_identities WHERE tenant_id=? AND account_id=?
            AND customer_id=? ORDER BY created_at LIMIT 1""",(tid,aid,contact['id']))
        reason=_eligibility(db,tid,contact['id'],identity and identity['id'])
        ledger.append({'contact':contact['id'],'state':'skipped' if reason else 'preview','reason':reason})
    eligible=sum(row['state']=='preview' for row in ledger)
    return {'ledger':ledger,'eligible':eligible,'estimate_minor':None if unit_minor is None else eligible*unit_minor,
            'dispatch':False}


@router.get('/api/v2/zernio/whatsapp/{aid}/templates')
def list_templates(aid:str,u=Depends(user)):
    admin(u)
    with transaction() as db:
        return catalog(db,u,aid)


@router.post('/api/v2/zernio/whatsapp/{aid}/preflight/{campaign_id}')
def campaign_preview(aid:str,campaign_id:str,data:dict,u=Depends(user)):
    if set(data)-{'unit_minor'}:
        raise HTTPException(422,'invalid_estimate')
    with transaction() as db:
        return preflight(db,u,aid,campaign_id,data.get('unit_minor'))
