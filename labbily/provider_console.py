"""Provider-only administration of integrations, scoped explicitly to a customer workspace."""
import json
import os
import re
import time
from decimal import Decimal
from urllib.parse import urlparse
from fastapi import Depends, HTTPException, Request
from .db import transaction, one, rows, audit, now
from . import simulation
from .main import user, provider, text, team, team_update
from .service_api import router, get
from . import service_api as api, service as s
from .service_oauth import cipher
from .runtime_configuration import value
from .zernio import RUNTIME_REF

FIELDS={
 RUNTIME_REF:('Zernio scoped runtime key','secret'),
 'LABBILY_ZERNIO_WEBHOOK_SECRET':('Zernio simulation signing secret','secret'),
 **{k:(label,kind) for k,label,kind in [("LABBILY_EMAIL_MODE","Email transport: disabled, smtp or local (development)","text"),("LABBILY_EMAIL_ORIGIN","Email verification HTTPS origin","url"),("LABBILY_SMTP_HOST","SMTP hostname","text"),("LABBILY_SMTP_PORT","SMTP port","text"),("LABBILY_SMTP_FROM","Sender address","text"),("LABBILY_SMTP_USER","SMTP user","text"),("LABBILY_SMTP_PASSWORD","SMTP password","secret")]},
 'LABBILY_SELF_SIGNUP_MODE':('Self signup: disabled, test or enabled after owner review','text'),
 'LABBILY_SIGNUP_APPROVAL_REFERENCE':('Owner launch approval reference','text'),
 'LABBILY_SIGNUP_TERMS_VERSION':('Approved signup terms version','text'),
 'META_APPROVAL_REFERENCE':('Recorded Meta review/owner launch evidence reference','text'),
 'META_APPROVED_SERVICES':('Approved services, comma separated','text'),
 **{k:(k,'text') for k in ['META_CATALOG_CONFIG_ID','META_LEADS_CONFIG_ID','META_MARKETING_CONFIG_ID']},
 'META_MARKETING_API_VERSION':('Marketing API version (independent lifecycle)','text'),
 'META_FACEBOOK_CONFIG_ID':('Facebook Login for Business configuration ID','text'),
 'META_APP_ID':('Meta app ID','text'),
 'META_SIGNUP_CONFIG_ID':('Embedded Signup configuration ID','text'),
 'META_GRAPH_VERSION':('Supported Graph API version','text'),
 'META_SIGNUP_MODE':('Signup mode: disabled, test or enabled after review','text'),
 'META_TEST_TENANTS':('Test workspace IDs, comma separated','text'),
 'META_SYSTEM_USER_TOKEN':('System user token for token inspection','secret'),
 'LABBILY_EMBEDDING_MODEL':('Approved OpenAI embeddings model','text'),
 'LABBILY_OPENAI_INPUT_USD':('Responses input USD per million tokens','text'),
 'LABBILY_OPENAI_OUTPUT_USD':('Responses output USD per million tokens','text'),
 'LABBILY_EMBEDDING_INPUT_USD':('Embedding USD per million tokens','text'),
 'LABBILY_OPENAI_KEY':('OpenAI API key for approved workspaces','secret'),
 'LABBILY_OPENAI_MODEL':('Approved OpenAI Responses model ID','text'),
 'META_APP_SECRET':('WhatsApp app secret','secret'),
 'META_VERIFY_TOKEN':('Webhook verification token','secret'),
 'INSTAGRAM_APP_ID':('Instagram app ID','text'),
 'INSTAGRAM_APP_SECRET':('Instagram app secret','secret'),
 'GOOGLE_CALENDAR_CLIENT_ID':('Google Calendar OAuth client ID','text'),
 'GOOGLE_CALENDAR_CLIENT_SECRET':('Google Calendar OAuth client secret','secret'),
 'LABBILY_OAUTH_ORIGIN':('OAuth callback origin','url'),
 'LABBILY_MEDIA_ENDPOINT':('Private R2 endpoint','url'),
 'LABBILY_MEDIA_BUCKET':('Private media bucket','text'),
 'LABBILY_MEDIA_ACCESS_KEY_ID':('Media access key','secret'),
 'LABBILY_MEDIA_SECRET_ACCESS_KEY':('Media secret key','secret'),
 'LABBILY_MEDIA_UPLOAD_ORIGINS':('Browser origins allowed to upload, comma separated (default: LABBILY_ORIGIN)','text'),
}

MODEL_KEYS={'LABBILY_OPENAI_MODEL','LABBILY_EMBEDDING_MODEL'}
PRICE_KEYS={'LABBILY_OPENAI_INPUT_USD','LABBILY_OPENAI_OUTPUT_USD','LABBILY_EMBEDDING_INPUT_USD'}


def scoped_provider(tenant_id,u):
    provider(u)
    with transaction() as db:t=one(db,'SELECT * FROM tenants WHERE id=?',(tenant_id,))
    if not t:raise HTTPException(404,'workspace_not_found')
    # Explicit provider delegation only; never accept role/user/tenant objects from request JSON.
    return {**u,'role':'admin','tenant_id':tenant_id,'provider_delegated':True}

@router.get('/api/admin/integrations')
def overview(u=Depends(user)):
    provider(u)
    try:cipher();vault=True
    except HTTPException:vault=False
    with transaction() as db:
        accounts=rows(db,"SELECT a.*,t.name workspace_name,t.status workspace_status FROM service_accounts a JOIN tenants t ON t.id=a.tenant_id WHERE a.provider_id NOT LIKE 'z:%' ORDER BY a.created_at DESC")
        local=simulation.allowed()
        simulations=([r['tenant_id'] for r in rows(db,'SELECT tenant_id FROM channel_profiles WHERE enabled=1')]
                     if local else None)
        events=rows(db,"SELECT action,entity_id,detail,created_at FROM audit WHERE action LIKE 'provider.integration.%' ORDER BY created_at DESC LIMIT 50")
    for a in accounts:
        a['capabilities']=s.capabilities(a['channel'])
        try:a['credentials_configured']=bool(s.token(a))
        except HTTPException:a['credentials_configured']=False
        a.pop('token_ref',None)
    configs=[]
    for k,(label,kind) in FIELDS.items():
        try:setting=value(k)
        except HTTPException:setting=''
        configs.append({'key':k,'label':label,'type':kind,'configured':bool(setting),'value':setting if kind!='secret' else ''})
    return {'accounts':accounts,'configuration':configs,'vault_ready':vault,'audit':events,
            **({'simulations':simulations} if local else {})}

@router.put('/api/admin/integrations/configuration')
def configure(data:dict,u=Depends(user)):
    provider(u);fields=data.get('values')
    if not isinstance(fields,dict) or set(fields)-set(FIELDS):raise HTTPException(422,'invalid_configuration_fields')
    clear=data.get('clear_prices',[])
    if not isinstance(clear,list) or any(not isinstance(k,str) or k not in PRICE_KEYS or fields.get(k) for k in clear):
        raise HTTPException(422,'invalid_price_clear')
    if not fields and not clear:raise HTTPException(422,'invalid_configuration_fields')
    encrypted={};crypt=cipher()
    for k,v in fields.items():
        if not isinstance(v,str) or len(v)>8192:raise HTTPException(422,'invalid_configuration_value')
        if not v:continue # Empty fields preserve current values.
        if k in MODEL_KEYS and not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:-]{0,179}',v):
            raise HTTPException(422,'invalid_openai_model')
        if k in PRICE_KEYS and (not re.fullmatch(r'[0-9]{1,9}(\.[0-9]{1,8})?',v) or Decimal(v)>1000000):
            raise HTTPException(422,'invalid_openai_price')
        if k=='LABBILY_EMAIL_MODE' and v not in {'disabled','smtp','local'}:raise HTTPException(422,'invalid_email_mode')
        if k=='LABBILY_SMTP_PORT' and (not re.fullmatch(r'[0-9]{1,5}',v) or not 1<=int(v)<=65535):raise HTTPException(422,'invalid_smtp_port')
        if k in {'META_SIGNUP_MODE','LABBILY_SELF_SIGNUP_MODE'} and v not in {'disabled','test','enabled'}:raise HTTPException(422,'invalid_signup_mode')
        if k=='META_APPROVED_SERVICES':
            from .launch import META_SERVICES
            if {x.strip() for x in v.split(',')}-META_SERVICES:raise HTTPException(422,'invalid_approved_service')
        if k=='LABBILY_MEDIA_UPLOAD_ORIGINS' and not upload_origins(v):raise HTTPException(422,'origin_only_required')
        if k=='LABBILY_SIGNUP_TERMS_VERSION' and not re.fullmatch(r'[A-Za-z0-9._-]{1,80}',v):raise HTTPException(422,'invalid_terms_version')
        if k=='META_MARKETING_API_VERSION' and v!='v25.0':raise HTTPException(422,'marketing_version_review_required')
        if k=='META_GRAPH_VERSION' and v not in {'v25.0','v26.0'}:raise HTTPException(422,'review_supported_graph_version')
        if k in {'META_APP_ID','META_SIGNUP_CONFIG_ID','META_FACEBOOK_CONFIG_ID','META_CATALOG_CONFIG_ID','META_LEADS_CONFIG_ID','META_MARKETING_CONFIG_ID'} and not re.fullmatch(r'[0-9]{1,40}',v):raise HTTPException(422,'numeric_meta_id_required')
        if FIELDS[k][1]=='url':
            try:
                parsed=urlparse(v)
                _ = parsed.port  # Validate the port before storing the URL.
            except ValueError:
                raise HTTPException(422,'https_url_required') from None
            if parsed.scheme!='https' or not parsed.hostname or parsed.username or parsed.password or parsed.fragment:raise HTTPException(422,'https_url_required')
            if k=='LABBILY_OAUTH_ORIGIN' and (parsed.path not in ('','/') or parsed.query):raise HTTPException(422,'origin_only_required')
            if k=='LABBILY_MEDIA_ENDPOINT' and not parsed.hostname.endswith('.r2.cloudflarestorage.com'):raise HTTPException(422,'r2_endpoint_required')
        encrypted[k]=crypt.encrypt(v.encode()).decode()
    for k in clear:encrypted[k]=crypt.encrypt(b'').decode()
    with transaction() as db:
        for k,v in encrypted.items():db.execute('INSERT INTO provider_configuration VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET ciphertext=excluded.ciphertext,updated_at=excluded.updated_at',(k,v,now()))
        audit(db,u,'provider.integration.configuration_saved','platform',','.join(sorted(encrypted)))
    return {'ok':True,'updated':list(encrypted)}

@router.get('/api/admin/workspaces/{tenant_id}/members')
def workspace_members(tenant_id:str,u=Depends(user)):
    return team(scoped_provider(tenant_id,u))


@router.post('/api/admin/workspaces/{tenant_id}/members',status_code=201)
def add_workspace_member(tenant_id:str,data:dict,u=Depends(user)):
    """The provider adds a member by invitation, like a workspace admin; no password is set for anyone."""
    from pydantic import ValidationError
    from .workspace_members import Invite, invite
    try:request=Invite(email=str(data.get('email','')),role=data.get('role'))
    except ValidationError:raise HTTPException(422,'invalid_invitation') from None
    return invite(request,scoped_provider(tenant_id,u))


@router.patch('/api/admin/workspaces/{tenant_id}/members/{ident}')
def update_workspace_member(tenant_id:str,ident:str,data:dict,u=Depends(user)):
    if type(data.get('active')) is not bool:
        provider(u)
        raise HTTPException(422,'member_active_required')
    return team_update(ident,data,scoped_provider(tenant_id,u))


@router.get('/api/admin/workspaces/{tenant_id}/billing')
def workspace_billing(tenant_id:str,u=Depends(user)):
    from .saas import billing
    return billing(scoped_provider(tenant_id,u))


@router.get('/api/admin/workspaces/{tenant_id}/agent-costs')
def workspace_agent_costs(tenant_id:str,u=Depends(user)):
    from .agent_retrieval import costs
    return costs(scoped_provider(tenant_id,u))


@router.post('/api/admin/workspaces/{tenant_id}/integrations',status_code=201)
def create(tenant_id:str,data:dict,u=Depends(user)):
    delegate=scoped_provider(tenant_id,u);r=api.create_account(data,delegate)
    with transaction() as db:audit(db,u,'provider.integration.created',r['id'],tenant_id)
    return {'id':r['id']}

@router.patch('/api/admin/workspaces/{tenant_id}/integrations/{ident}')
def edit(tenant_id:str,ident:str,data:dict,u=Depends(user)):
    delegate=scoped_provider(tenant_id,u)
    label=text(data,'label',1,120);version=text(data,'api_version',1,20)
    if not re.fullmatch(r'v\d+\.\d+',version):raise HTTPException(422,'invalid_api_version')
    credential=text(data,'access_token',0,8192)
    encrypted=cipher().encrypt(credential.encode()).decode() if credential else None
    with transaction() as db:
        from .entitlements import capacity
        from .saas import lock_tenant
        lock_tenant(db,tenant_id)
        a=get(db,'service_accounts',ident,delegate,True)
        if a['state']=='disconnected' and (encrypted or version!=a['api_version']):capacity(db,tenant_id,'channel',a['channel'])
        db.execute('UPDATE service_accounts SET label=?,api_version=? WHERE id=?',(label,version,ident))
        if 'ai_paused' in data:
            paused=data['ai_paused']
            if type(paused) is not bool:raise HTTPException(422,'invalid_channel_ai_policy')
            if int(paused)!=a['ai_paused']:
                db.execute('UPDATE service_accounts SET ai_paused=? WHERE id=?',(int(paused),ident))
                if paused:
                    # Invalidate outstanding model tasks and automatic replies, including after re-enabling.
                    db.execute("""UPDATE service_tickets SET version=version+1 WHERE tenant_id=? AND identity_id IN
                               (SELECT id FROM service_identities WHERE account_id=? AND tenant_id=?)""",(tenant_id,ident,tenant_id))
                audit(db,u,'provider.integration.channel_ai',ident,'paused' if paused else 'enabled')
        if encrypted:
            db.execute('INSERT INTO service_secrets VALUES(?,?,?) ON CONFLICT(account_id) DO UPDATE SET ciphertext=excluded.ciphertext,issued_at=excluded.issued_at',(ident,encrypted,int(time.time())))
            db.execute("UPDATE service_accounts SET token_ref=?,state='unverified',checked_at=NULL,expires_at=NULL WHERE id=?",('vault:'+ident,ident))
        elif version!=a['api_version']:db.execute("UPDATE service_accounts SET state='unverified',checked_at=NULL WHERE id=?",(ident,))
        audit(db,u,'provider.integration.updated',ident,'credential_rotated' if encrypted else 'metadata')
    return {'ok':True,'requires_check':bool(encrypted or version!=a['api_version'])}

@router.post('/api/admin/workspaces/{tenant_id}/integrations/{ident}/{action}')
def action(tenant_id:str,ident:str,action:str,data:dict,request:Request,u=Depends(user)):
    delegate=scoped_provider(tenant_id,u)
    with transaction() as db:get(db,'service_accounts',ident,delegate)
    if action=='check':result=api.check_account(ident,delegate)
    elif action=='disconnect':result=api.disconnect(ident,delegate)
    elif action=='templates':result=api.sync_templates(ident,data,delegate)
    elif action=='authorize':
        from .service_oauth import start
        result=start(ident,request,delegate)
    elif action=='refresh':
        from .service_oauth import refresh
        result=refresh(ident,delegate)
    elif action=='approval':
        from .service_channels import approval
        result=approval(ident,data,delegate)
    elif action=='snap-sync':
        from .service_channels import snap_sync
        result=snap_sync(ident,delegate)
    else:raise HTTPException(404,'unsupported_integration_action')
    with transaction() as db:audit(db,u,'provider.integration.'+action,ident,tenant_id)
    return result

@router.get('/api/admin/workspaces/{tenant_id}/integration-operations')
def operations(tenant_id:str,u=Depends(user)):
    delegate=scoped_provider(tenant_id,u)
    from .service_health import queue_health
    return {**api.operations(delegate),'health':queue_health(tenant_id)}

@router.get('/api/admin/workspaces/{tenant_id}/integration-readiness')
def workspace_readiness(tenant_id:str,u=Depends(user)):
    from .service_channels import readiness
    return readiness(scoped_provider(tenant_id,u))

@router.get('/api/admin/workspaces/{tenant_id}/integration-agents')
def workspace_agents(tenant_id:str,u=Depends(user)):
    scoped_provider(tenant_id,u)
    with transaction() as db:
        return rows(db,"SELECT id,name,role FROM users WHERE tenant_id=? AND active=1 AND role IN ('admin','supervisor','sales') ORDER BY name",(tenant_id,))

@router.post('/api/admin/workspaces/{tenant_id}/integration-operations/{kind}/{ident}')
def recover_operation(tenant_id:str,kind:str,ident:str,data:dict,u=Depends(user)):
    delegate=scoped_provider(tenant_id,u)
    if kind=='event-retry':result=api.retry(ident,delegate)
    elif kind=='media-retry':
        from .service_media import retry_media
        result=retry_media(ident,delegate)
    elif kind=='reconcile':result=api.reconcile(ident,data,delegate)
    else:raise HTTPException(404,'unsupported_recovery_action')
    with transaction() as db:audit(db,u,'provider.integration.'+kind,ident,tenant_id)
    return result

@router.get('/api/admin/workspaces/{tenant_id}/integration-settings')
def workspace_settings(tenant_id:str,u=Depends(user)):
    return api.get_settings(scoped_provider(tenant_id,u))

@router.put('/api/admin/workspaces/{tenant_id}/integration-settings')
def save_workspace_settings(tenant_id:str,data:dict,u=Depends(user)):
    result=api.put_settings(data,scoped_provider(tenant_id,u))
    with transaction() as db:audit(db,u,'provider.integration.workspace_settings',tenant_id)
    return result

@router.get('/api/admin/workspaces/{tenant_id}/retention')
def workspace_retention(tenant_id:str,u=Depends(user)):
    from .service_lifecycle import retention_preview
    return retention_preview(scoped_provider(tenant_id,u))

@router.put('/api/admin/workspaces/{tenant_id}/retention')
def save_workspace_retention(tenant_id:str,data:dict,u=Depends(user)):
    from .service_lifecycle import retention_policy
    result=retention_policy(data,scoped_provider(tenant_id,u))
    with transaction() as db:audit(db,u,'provider.integration.retention_policy',tenant_id)
    return result


# R12.2 media infrastructure: one provider-only place to verify the private bucket and the file validation of THIS
# environment. Owner decision 2026-12-12: no external malware scanner; validation is reported as validation only.
# Configuration stays in the encrypted provider_configuration table (per environment database) or in the environment;
# nothing here returns a stored secret, and every check reports a short code, never an exception text.
ORIGIN_RE=re.compile(r'https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]{1,5})?')
UPLOAD_HEADERS=['content-type','x-amz-checksum-sha256']

def upload_origins(raw=None):
    """Exact https origins allowed to PUT into the bucket; [] when any entry is not a bare origin (no wildcards)."""
    import os
    raw=value('LABBILY_MEDIA_UPLOAD_ORIGINS') if raw is None else raw
    items=[x.strip().rstrip('/') for x in (raw or os.getenv('LABBILY_ORIGIN','')).split(',') if x.strip()]
    if not items or len(items)>10 or any(not ORIGIN_RE.fullmatch(x) for x in items):return []
    return sorted(set(items))

def _code(error):
    from botocore.exceptions import ClientError
    if isinstance(error,HTTPException):return str(error.detail)
    if isinstance(error,ClientError):return str(error.response.get('Error',{}).get('Code') or 'storage_error')
    return 'unreachable'

def _cors_status(storage,bucket,origins):
    from botocore.exceptions import ClientError
    try:rules=storage.get_bucket_cors(Bucket=bucket).get('CORSRules',[])
    except ClientError as e:
        if e.response.get('Error',{}).get('Code')=='NoSuchCORSConfiguration':rules=[]
        else:return {'status':'unreadable','code':_code(e),'missing':origins}
    def allows(origin):
        return any(origin in r.get('AllowedOrigins',[]) and 'PUT' in r.get('AllowedMethods',[]) and
                   {h.lower() for h in r.get('AllowedHeaders',[])}>=set(UPLOAD_HEADERS) for r in rules)
    wildcard=any('*' in o for r in rules for o in r.get('AllowedOrigins',[]))
    missing=[o for o in origins if not allows(o)]
    return {'status':'ok' if not missing and not wildcard else ('wildcard' if wildcard else 'missing'),'missing':missing}

def _validation_selftest():
    """Run the server's file validation on fixed samples. This proves the checks are active; it is not a malware scan."""
    import io
    from . import media_policy as policy
    png=b'\x89PNG\r\n\x1a\n'+b'\0'*16
    active_pdf=b'%PDF-1.7\n1 0 obj <</OpenAction <</S /JavaScript /JS (app.alert(1))>> >>\nendobj\n'
    return {'valid_image_accepted':policy.signature_ok(png,'image/png'),
            'executable_rejected':not policy.signature_ok(b'MZ\x90\x00'+b'\0'*60,'text/plain') and not policy.signature_ok(b'\x7fELF\x02\x01','application/pdf'),
            'script_rejected':not policy.signature_ok(b'<script>alert(1)</script>','text/plain'),
            'active_pdf_rejected':policy.content_problem(io.BytesIO(active_pdf),'application/pdf')=='attachment_active_content_rejected',
            'malware_scan':'not_performed'}

@router.post('/api/admin/integrations/media/verify')
def verify_media(data:dict,u=Depends(user)):
    provider(u)
    from . import service_media as media, media_policy as policy
    from .db import uid
    origins=upload_origins()
    storage={'configured':False,'bucket':'','endpoint_host':'','reachable':False,'write_probe':'not_run','cors':{'status':'not_run','missing':origins}}
    try:
        client=media.client();bucket=media.bucket()
        storage.update(configured=True,bucket=bucket,endpoint_host=urlparse(media.endpoint()).hostname)
        client.head_bucket(Bucket=bucket);storage['reachable']=True
        key='quarantine/_health/'+uid()
        client.put_object(Bucket=bucket,Key=key,Body=b'labbily-media-health',ContentType='text/plain')
        client.delete_object(Bucket=bucket,Key=key);storage['write_probe']='ok'
        storage['cors']=_cors_status(client,bucket,origins)
    except Exception as e:storage['error']=_code(e)
    validation=_validation_selftest()
    ready=(storage['write_probe']=='ok' and storage['cors']['status']=='ok'
           and all(v is True for k,v in validation.items() if k!='malware_scan'))
    limits={'ceiling':policy.CEILING,'channels':{c:policy.rules(c,'reply') for c in policy.CHANNEL_MEDIA},'internal_notes':policy.INTERNAL_MEDIA}
    with transaction() as db:
        audit(db,u,'provider.integration.media_verified','platform','ready' if ready else 'blocked')
    return {'ready':ready,'storage':storage,'validation':validation,'upload_origins':origins,'limits':limits}

@router.post('/api/admin/integrations/media/cors')
def apply_media_cors(data:dict,u=Depends(user)):
    """Writes one narrow rule (exact origins, PUT only, two headers) and keeps any other rule on the bucket."""
    provider(u)
    from . import service_media as media
    from botocore.exceptions import ClientError
    origins=upload_origins()
    if not origins:raise HTTPException(422,'upload_origins_required')
    client=media.client();bucket=media.bucket()
    try:existing=client.get_bucket_cors(Bucket=bucket).get('CORSRules',[])
    except ClientError as e:
        if e.response.get('Error',{}).get('Code')!='NoSuchCORSConfiguration':raise HTTPException(502,'cors_'+_code(e))
        existing=[]
    ours=lambda r:r.get('AllowedMethods')==['PUT'] and sorted(h.lower() for h in r.get('AllowedHeaders',[]))==UPLOAD_HEADERS
    rules=[r for r in existing if not ours(r)]+[{'AllowedOrigins':origins,'AllowedMethods':['PUT'],'AllowedHeaders':UPLOAD_HEADERS,'MaxAgeSeconds':3600}]
    try:client.put_bucket_cors(Bucket=bucket,CORSConfiguration={'CORSRules':rules})
    except ClientError as e:raise HTTPException(502,'cors_'+_code(e))
    with transaction() as db:audit(db,u,'provider.integration.media_cors_applied','platform',','.join(origins))
    return {'ok':True,'upload_origins':origins}


@router.get('/api/admin/channel-visibility')
def channel_visibility(u=Depends(user)):
    from .channel_visibility import settings
    provider(u)
    with transaction() as db:
        return settings(db)


@router.put('/api/admin/channel-visibility')
def update_channel_visibility(data: dict, u=Depends(user)):
    from .channel_visibility import save, settings
    provider(u)
    with transaction() as db:
        save(db, u, data)
    with transaction() as db:
        return settings(db)


@router.put('/api/admin/workspaces/{tenant_id}/zernio')
def zernio_settings(tenant_id: str, data: dict, u=Depends(user)):
    from .zernio import configure
    actor = scoped_provider(tenant_id, u)
    if set(data) != {'enabled'}:
        raise HTTPException(422, 'invalid_configuration_fields')
    with transaction() as db:
        return configure(db, actor, data['enabled'])


@router.post('/api/admin/workspaces/{tenant_id}/zernio/reconcile')
def reconcile_zernio(tenant_id:str,data:dict,u=Depends(user)):
    """Compare an explicitly supplied synthetic subtotal. Never create invoices or move funds."""
    from .zernio_usage import bounds, reconcile
    from .zernio import local_only
    scoped_provider(tenant_id,u)
    local_only()
    if set(data)!={'month','fixture_total_micros'}:
        raise HTTPException(422,'invalid_reconciliation')
    bounds(data['month'])
    with transaction() as db:
        return reconcile(db,tenant_id,data['month'],data['fixture_total_micros'])
