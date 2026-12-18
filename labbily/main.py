import html
import csv
import hashlib
import hmac
import io
import json
import os
import re
import uuid
import secrets
import sqlite3
import psycopg
import time
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode
from fastapi import FastAPI, Request, Response, HTTPException, Depends
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, HTMLResponse, RedirectResponse
from .static_assets import ApplicationAssets
from .operation_metrics import recent
from .db import DB_STATS, REQUEST_ID, DatabaseSchemaError, initialize, transaction, one, rows, audit, now, uid, postgres, tenant_zone
from .security import hash_password, verify_password, digest, permit, limit, ROLES
from .catalog import SERVICES, CONSENT, REQUESTABLE_IDS, LEGACY_REDIRECTS, RETIRED_IDS
from .catalog_en import SERVICES_EN, CONSENT_EN
from .legal import DEFAULT_LEGAL_CONTENT
from . import brand
from . import task_engine

STATIC=Path(__file__).parent/'static'
REQUEST_STATES={'new','review','information','quoted','accepted','rejected','closed'}
STAGES={'new','qualified','meeting','proposal','negotiation','won','lost'}

def hosted_https():
    return os.getenv('LABBILY_ENV') in {'staging', 'production'} or os.getenv('VERCEL_ENV') in {'preview', 'production'}

@asynccontextmanager
async def lifespan(app):
    if hosted_https() and not os.getenv('LABBILY_ORIGIN','').startswith('https://'):
        raise RuntimeError('Hosted deployments require an explicit HTTPS LABBILY_ORIGIN')
    if not hosted_https() and not postgres():
        initialize()
    yield

app=FastAPI(title='Labbily API',version='2.0.0-rc.4',lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)

@app.exception_handler(DatabaseSchemaError)
async def incompatible_database(request, exc):
    return JSONResponse({'detail':'Database unavailable'}, status_code=503,
                        headers={'Cache-Control':'no-store'})


async def validated_response(request, call_next):
    if request.method in {'POST','PATCH','PUT','DELETE'}:
        if len(await request.body())>(8*1024*1024 if request.url.path.startswith('/api/v2/tickets/') and request.url.path.endswith('/attachments') else 2200000 if request.url.path in ('/api/admin/brand','/api/v2/agent-knowledge/import') or (request.url.path.startswith('/api/v2/support/') and request.url.path.endswith('/attachments')) else 1500000 if request.url.path.startswith('/api/v2/campaigns') else 512000 if request.url.path.startswith('/api/v2/agents/') and request.method=='PUT' else 65536):
            return JSONResponse({'detail':'حجم الطلب أكبر من المسموح'},413)
        # The key-authenticated public API carries no cookies, so a browser Origin does not apply; JSON still does.
        # Lead forms also take plain HTML form posts (urlencoded); lead_forms.py checks its own content types and size.
        if request.url.path.startswith('/api/public/') and not request.url.path.startswith('/api/public/lead-forms/') and 'application/json' not in request.headers.get('content-type',''):
            return JSONResponse({'detail':'يجب إرسال JSON'},415)
        if not (request.url.path.startswith('/api/webhooks/') or request.url.path.startswith('/api/public/') or request.url.path == '/api/internal/drain-webhooks'):
            origin=('https://' + request.headers.get('host','') if os.getenv('VERCEL_ENV') in ('preview','production') else os.getenv('LABBILY_ORIGIN','http://localhost:8000'))
            if request.headers.get('origin')!=origin:
                return JSONResponse({'detail':'مصدر الطلب غير مسموح'},403)
            if 'application/json' not in request.headers.get('content-type',''):
                return JSONResponse({'detail':'يجب إرسال JSON'},415)
    return await call_next(request)


@app.middleware('http')
async def protect(request, call_next):
    started = time.perf_counter()
    supplied = request.headers.get('x-request-id', '')
    request_id = supplied if re.fullmatch(r'[A-Za-z0-9-]{8,64}', supplied) else uuid.uuid4().hex
    REQUEST_ID.set(request_id)
    stats = {}
    DB_STATS.set(stats)
    api_request = request.url.path.startswith('/api/')
    try:
        response = await validated_response(request, call_next)
    except Exception:
        if api_request:
            recent.record('api', started, 500, stats)
        raise
    if api_request:
        recent.record('api', started, response.status_code, stats)
    response.headers['X-Request-ID'] = request_id
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Referrer-Policy']='same-origin'
    response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    if request.url.path.split('/')[1] in {'app','provider'} and request.url.path.rstrip('/') != '/provider/login':
        response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self' https://connect.facebook.net; style-src 'self'; img-src 'self' data: https://www.facebook.com; connect-src 'self' https://www.facebook.com https://graph.facebook.com; frame-src https://www.facebook.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        # R12.2: the browser uploads attachments straight to the private bucket, so that endpoint (only) may be reached.
        from .service_media import upload_origin
        if upload_origin():
            response.headers['Content-Security-Policy']=response.headers['Content-Security-Policy'].replace("connect-src 'self'","connect-src 'self' "+upload_origin(),1)
    if api_request:
        # ADR-005: show how many transactions and new database connections the request needed.
        response.headers['Server-Timing'] = (f'app;dur={(time.perf_counter() - started) * 1000:.1f}, '
            f'db;desc="{stats.get("transactions", 0)} transactions, {stats.get("connections", 0)} new connections"')
        public_styles_or_catalog = request.url.path in {'/api/catalog', '/api/brand.css'}
        if not (public_styles_or_catalog and response.status_code in {200, 304}):
            response.headers['Cache-Control']='no-store'
    if hosted_https(): response.headers['Strict-Transport-Security']='max-age=31536000'
    return response

@app.exception_handler(psycopg.IntegrityError)
@app.exception_handler(sqlite3.IntegrityError)
async def integrity_error(request, exc):
    return JSONResponse({'detail':'السجل مكرر أو مرتبط ببيانات غير صالحة'},409)

def text(data, key, minimum=1, maximum=200):
    value=data.get(key,'')
    if not isinstance(value,str) or not minimum<=len(value.strip())<=maximum:
        raise HTTPException(422,f'يرجى التحقق من الحقل: {key}')
    return value.strip()

def choice(data,key,values):
    value=text(data,key)
    if value not in values: raise HTTPException(422,f'قيمة غير صالحة: {key}')
    return value

def phone(value):
    value=value.translate(str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789'))
    value=re.sub(r'[\s()\-]','',value)
    if value.startswith('00'): value='+'+value[2:]
    if not re.fullmatch(r'\+[1-9]\d{7,14}',value): raise HTTPException(422,'أدخل رقمًا دوليًا يبدأ بـ + ورمز الدولة')
    return value

def email(value):
    if value and not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',value): raise HTTPException(422,'البريد الإلكتروني غير صحيح')
    return value.lower()

def operation(request):
    value=request.headers.get('Idempotency-Key','')
    if not re.fullmatch('[a-zA-Z0-9_-]{16,80}',value): raise HTTPException(422,'معرف العملية مطلوب')
    return value

SESSION_IDLE_SECONDS=30*60
SESSION_ABSOLUTE_SECONDS=12*60*60

def session_hash(request):
    token = request.cookies.get('labbily_session', request.cookies.get('wasla_session', ''))
    return digest(token)


def session_identity(db, token_hash, timestamp):
    # The session is bound to one membership row; the password comes from the platform identity (ADR-001).
    record = one(db, """SELECT u.*, i.password_hash AS identity_password, s.csrf, s.expires_at AS session_expires_at, a.issued_at, a.last_seen_at, t.status AS tenant_status
        FROM sessions s JOIN session_activity a ON a.token_hash=s.token_hash
        JOIN users u ON s.user_id=u.id JOIN identities i ON i.id=u.identity_id LEFT JOIN tenants t ON t.id=u.tenant_id
        WHERE s.token_hash=? AND s.expires_at>? AND u.active=1""", (token_hash, timestamp))
    if not record:
        raise HTTPException(401, 'يرجى تسجيل الدخول')
    if (timestamp - record['last_seen_at'] >= SESSION_IDLE_SECONDS
            or timestamp - record['issued_at'] >= SESSION_ABSOLUTE_SECONDS):
        raise HTTPException(401, 'انتهت جلسة الدخول؛ سجّل الدخول مجددًا')
    record['password_hash'] = record.pop('identity_password')
    status = record.pop('tenant_status')
    if record['tenant_id'] and status in {None, 'suspended'}:
        raise HTTPException(403, 'اشتراك الشركة معلق؛ تواصل مع الإدارة')
    return record


def user(request: Request):
    token_hash = session_hash(request)
    timestamp = int(time.time())
    with transaction() as db:
        record = session_identity(db, token_hash, timestamp)
        if request.method not in {'GET','HEAD'} and not hmac.compare_digest(request.headers.get('X-CSRF-Token',''),record['csrf']):
            raise HTTPException(403,'انتهت صلاحية النموذج؛ حدّث الصفحة')
        if timestamp-record['last_seen_at']>=60:
            db.execute('UPDATE session_activity SET last_seen_at=? WHERE token_hash=?',(timestamp,token_hash))
        return record

def provider(u):
    if u['role']!='provider': raise HTTPException(403,'هذه العملية لإدارة مقدم الخدمة')

def scoped(db,table,ident,u):
    # table is always an internal constant, never user input.
    r=one(db,f'SELECT * FROM {table} WHERE id=? AND tenant_id=?',(ident,u['tenant_id']))
    if not r: raise HTTPException(404,'السجل غير موجود')
    return r

def owned(r,u):
    if u['role']=='sales' and r['owner_id']!=u['id']: raise HTTPException(403,'السجل غير مسند إليك')

def legacy_restricted(db,u):
    """WS-08: legacy channels predate channel grants and cannot be granted. Once a workspace
    restricts any channel, non-admin members see only legacy conversations they own."""
    if u['role'] in {'admin','provider'}: return False
    return one(db,'SELECT 1 x FROM service_accounts WHERE tenant_id=? AND grants_restricted=1 LIMIT 1',(u['tenant_id'],)) is not None

def owned_conversation(db,r,u):
    owned(r,u)
    if legacy_restricted(db,u) and r['owner_id']!=u['id']: raise HTTPException(404,'السجل غير موجود')

def assignee(db,ident,u):
    r=one(db,'SELECT id FROM users WHERE id=? AND tenant_id=? AND active=1',(ident,u['tenant_id']))
    if not r: raise HTTPException(422,'المسؤول غير موجود في الشركة')

def valid_date(value):
    try:
        parsed=datetime.fromisoformat(value.replace('Z','+00:00'))
        if parsed.tzinfo is None: raise ValueError()
    except ValueError: raise HTTPException(422,'التاريخ غير صالح')
    return value

@app.get('/api/health/live')
def liveness():
    return {'status':'ok','version':app.version}


@app.get('/api/health')
@app.get('/api/health/ready')
def health():
    try:
        with transaction() as db:
            db.execute('SELECT 1')
    except (DatabaseSchemaError, psycopg.Error, sqlite3.Error):
        return JSONResponse({'status':'unavailable','version':app.version}, status_code=503)
    return liveness()


@app.get('/api/health/deep')
def deep_health(u=Depends(user)):
    provider(u)
    with transaction() as db:
        pending = one(db, "SELECT 1 AS found FROM webhook_events WHERE status='dead' LIMIT 1")
        service = one(db, "SELECT 1 AS found FROM service_events WHERE state='dead' LIMIT 1")
    degraded = bool(pending or service)
    return JSONResponse({'status':'degraded' if degraded else 'ok', 'database':'ready',
                         'dead_letters_present':degraded}, status_code=503 if degraded else 200)

# Both representations are anonymous and identical for signed-in/signed-out readers.
# Revalidate every reuse so provider edits become visible immediately.
def public_representation(request, response):
    tag = '"' + hashlib.sha256(response.body).hexdigest() + '"'
    headers = {'ETag': tag, 'Cache-Control': 'public, no-cache'}
    candidates = [value.strip().removeprefix('W/') for value in request.headers.get('if-none-match', '').split(',')]
    if tag in candidates or '*' in candidates:
        return Response(status_code=304, headers=headers)
    response.headers.update(headers)
    return response


@app.get('/api/catalog', responses={304: {'description': 'Public representation unchanged'}})
def catalog(request: Request, lang: str = "ar"):
    with transaction() as db:
        content={r['key']:r['value'] for r in db.execute("SELECT * FROM content WHERE key != 'brand'")}
        original_content=content.copy()
        for key, fallback in DEFAULT_LEGAL_CONTENT.items():
            if not content.get(key, '').strip(): content[key]=fallback
        identity=brand.read(db)
        ready=bool(one(db,"SELECT id FROM users WHERE role='provider' AND active=1 LIMIT 1"))
    if lang=='en':
        content={**content,'about':content.get('about_en',''),'working_hours':content.get('working_hours_en',''),'privacy':content.get('privacy_en',''),'terms':content.get('terms_en','')}
    return public_representation(request, JSONResponse({'services':SERVICES_EN if lang=='en' else SERVICES,'consent':CONSENT_EN if lang=='en' else CONSENT,'content':content,'content_original':original_content,'brand':identity,'request_ready':ready}))

@app.get('/api/brand.css', responses={304: {'description': 'Public stylesheet unchanged'}})
def brand_styles(request: Request):
    with transaction() as db: identity=brand.read(db)
    return public_representation(request, Response(brand.css(identity), media_type='text/css'))

@app.put('/api/admin/brand')
def brand_update(data:dict,u=Depends(user)):
    provider(u)
    identity=brand.validate(data)
    with transaction() as db:
        db.execute('INSERT INTO content VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',('brand',json.dumps(identity),now()))
        audit(db,u,'brand.updated','brand')
    return {'ok':True,'brand':identity}

@app.post('/api/requests',status_code=201)
def submit_request(data:dict,request:Request):
    key=operation(request)
    normalized={k:text(data,k,1,n) for k,n in [('name',100),('company',160),('country',80),('activity',160),('need',2000)]}
    normalized.update(phone=phone(text(data,'phone')),email=email(text(data,'email',0,200)),
        service=text(data,'service',1,100),source=text(data,'source',0,300))
    if data.get('contact_consent') is not True: raise HTTPException(422,'موافقة التواصل بخصوص الخدمة مطلوبة')
    normalized['marketing_consent']=data.get('marketing_consent') is True
    payload_hash=digest(json.dumps(normalized,sort_keys=True))
    with transaction() as db:
        existing=one(db,'SELECT reference,payload_hash FROM requests WHERE operation_key=?',(key,))
        if existing:
            if existing['payload_hash']!=payload_hash: raise HTTPException(409,'استخدم معرف عملية جديدًا للطلب المعدل')
            return {'reference':existing['reference']}
        if normalized['service'] not in REQUESTABLE_IDS:
            raise HTTPException(422, 'الحل المحدد غير متاح للطلب')
        limit(db,'request:'+digest(request.client.host),5,600)
        owner=one(db,"SELECT id FROM users WHERE role='provider' AND active=1 ORDER BY created_at LIMIT 1")
        if not owner: raise HTTPException(503,'استقبال الطلبات لم يُفعّل بعد؛ يرجى المحاولة لاحقًا')
        ident=uid(); reference='WS-'+secrets.token_hex(5).upper(); stamp=now()
        db.execute('''INSERT INTO requests(id,reference,operation_key,payload_hash,name,company,phone,country,activity,email,service,need,source,contact_consent,marketing_consent,consented_at,owner_id,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',(ident,reference,key,payload_hash,normalized['name'],normalized['company'],normalized['phone'],normalized['country'],normalized['activity'],normalized['email'],normalized['service'],normalized['need'],normalized['source'],CONSENT,int(normalized['marketing_consent']),stamp,owner['id'],stamp,stamp))
        db.execute('INSERT INTO provider_opportunities(id,request_id,owner_id) VALUES(?,?,?)',(uid(),ident,owner['id']))
        db.execute('INSERT INTO notifications(id,user_id,title,entity_id,read,created_at,kind) VALUES(?,?,?,?,0,?,?)',(uid(),owner['id'],'طلب خدمة جديد '+reference,ident,stamp,'request'))
        db.execute('INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at,correlation_id) VALUES(?,NULL,NULL,?,?,?,?,?)',(uid(),'request.created',ident,'consent:v1',stamp,REQUEST_ID.get()))
    return {'reference':reference}

@app.post('/api/auth/setup',status_code=201)
def first_provider(data:dict,request:Request):
    # Capability is random, expires, and is useless as soon as a provider exists.
    with transaction() as db:
        limit(db,'setup:'+digest(request.client.host),10,900)
    expected=os.getenv('LABBILY_SETUP_TOKEN','')
    supplied=data.get('token','')
    try: expires=int(os.getenv('LABBILY_SETUP_EXPIRES','0'))
    except ValueError: expires=0
    if len(expected)<40 or not isinstance(supplied,str) or not hmac.compare_digest(supplied,expected) or time.time()>expires:
        raise HTTPException(403,'رابط التفعيل غير صالح أو انتهت صلاحيته')
    address=email(text(data,'email')); name=text(data,'name',2,100)
    encoded=hash_password(text(data,'password',16,128))
    entity=text(data,'legal_entity',2,160)
    contact=email(text(data,'contact_email'))
    with transaction() as db:
        if postgres(): db.execute("SELECT pg_advisory_xact_lock(hashtext('wasla-first-provider'))")
        if one(db,"SELECT id FROM users WHERE role='provider' LIMIT 1"):
            raise HTTPException(409,'تم تفعيل حساب الإدارة مسبقًا')
        ident=uid()
        from .identity import create_account
        create_account(db,ident,None,address,name,encoded,'provider')
        audit(db,{'id':ident,'tenant_id':None},'provider.initialized',ident)
        for key,value in [('legal_entity',entity),('contact_email',contact)]:
            db.execute('INSERT INTO content VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',(key,value,now()))
    return {'ok':True}

@app.post('/api/auth/login')
def login(data:dict,request:Request,response:Response):
    address=email(text(data,'email')); password=text(data,'password',1,128)
    with transaction() as db:
        limit(db,'login-ip:'+digest(request.client.host),30,900)
        limit(db,'login-email:'+digest(address),10,900)
    with transaction() as db:
        from .identity import identity_by_email,login_membership
        person=identity_by_email(db,address)
        # Run a real password KDF even for unknown identities.
        encoded=person['password_hash'] if person and person['password_hash'] else 'scrypt$invalid-user-salt$'+'0'*128
        ok=verify_password(password,encoded)
        u=login_membership(db,person) if ok and person else None
        if not ok or not u: raise HTTPException(401,'بيانات الدخول غير صحيحة')
        # R11: a member's default availability at login ('keep' leaves the current state as it is).
        if u.get('accept_on_login') in ('on','off') and u.get('role') in ('admin','supervisor','sales'):
            db.execute('UPDATE users SET accepting=? WHERE id=?',(int(u['accept_on_login']=='on'),u['id']))
        token=secrets.token_urlsafe(32); csrf=secrets.token_urlsafe(24)
        timestamp=int(time.time())
        db.execute('DELETE FROM sessions WHERE expires_at<?',(timestamp,))
        db.execute('INSERT INTO sessions VALUES(?,?,?,?)',(digest(token),u['id'],csrf,timestamp+SESSION_ABSOLUTE_SECONDS))
        db.execute('INSERT INTO session_activity(token_hash,issued_at,last_seen_at) VALUES(?,?,?)',(digest(token),timestamp,timestamp))
        audit(db,u,'auth.login',u['id'])
    response.set_cookie('labbily_session',token,max_age=SESSION_ABSOLUTE_SECONDS,httponly=True,secure=hosted_https(),samesite='strict',path='/')
    return {'ok':True}

@app.get('/api/me')
def me(u=Depends(user)):
    body={k:u[k] for k in ['id','tenant_id','name','email','role','csrf']}
    # R11: the account menu shows the member's real availability, and only to roles that receive conversations.
    body['assignable']=u['role'] in {'admin','supervisor','sales'}
    body['accepting']=bool(u.get('accepting',1))
    body['locale']=u.get('locale','')
    # P9-R4: date and time pickers show "today" and wall-clock times in the organization's timezone.
    if u['tenant_id']:
        with transaction() as db:
            body['timezone']=tenant_zone(db,u['tenant_id'])
    return body

@app.post('/api/auth/logout')
def logout(request:Request,response:Response,u=Depends(user)):
    with transaction() as db: db.execute('DELETE FROM sessions WHERE token_hash=?',(digest(request.cookies.get('labbily_session',request.cookies.get('wasla_session',''))),))
    response.delete_cookie('wasla_session',path='/'); response.delete_cookie('labbily_session',path='/'); return {'ok':True}

@app.post('/api/auth/password')
def password(data:dict,u=Depends(user)):
    if not verify_password(text(data,'current_password',1,128),u['password_hash']): raise HTTPException(400,'كلمة المرور الحالية غير صحيحة')
    new_hash=hash_password(text(data,'new_password',16,128))
    with transaction() as db:
        from .identity import set_password
        set_password(db,u['identity_id'],new_hash); audit(db,u,'auth.password',u['id'])
    return {'ok':True}

@app.get('/api/admin/requests')
def requests_list(u=Depends(user)):
    provider(u)
    with transaction() as db:
        return rows(db,'''SELECT r.*,u.name owner_name,(SELECT count(*) FROM requests x WHERE x.phone=r.phone)>1 duplicate_phone
           FROM requests r JOIN users u ON r.owner_id=u.id ORDER BY r.created_at DESC LIMIT 500''')

@app.patch('/api/admin/requests/{ident}')
def request_update(ident:str,data:dict,u=Depends(user)):
    provider(u); status=choice(data,'status',REQUEST_STATES)
    quote=text(data,'quote',0,5000); payment=text(data,'payment_reference',0,200)
    if status in {'quoted','accepted'} and not quote: raise HTTPException(422,'أضف تفاصيل عرض السعر قبل الاعتماد')
    with transaction() as db:
        r=one(db,'SELECT * FROM requests WHERE id=?',(ident,))
        if not r: raise HTTPException(404,'الطلب غير موجود')
        db.execute('UPDATE requests SET status=?,quote=?,payment_reference=?,updated_at=? WHERE id=?',(status,quote,payment,now(),ident))
        db.execute('UPDATE provider_opportunities SET stage=? WHERE request_id=?',({'quoted':'proposal','accepted':'won','rejected':'lost'}.get(status,'qualified'),ident))
        if status=='accepted' and not one(db,'SELECT id FROM projects WHERE request_id=?',(ident,)):
            pid=uid(); db.execute('INSERT INTO projects(id,request_id,name,owner_id,created_at) VALUES(?,?,?,?,?)',(pid,ident,r['company']+' — '+r['service'],u['id'],now()))
            for title in ['جمع المتطلبات','اعتماد النطاق','التنفيذ','الاختبار والتسليم']:
                db.execute('INSERT INTO milestones(id,project_id,title,updated_at) VALUES(?,?,?,?)',(uid(),pid,title,now()))
        audit(db,u,'request.status',ident,status)
    return {'ok':True}

@app.get('/api/admin/tenants')
def tenants(u=Depends(user)):
    provider(u)
    with transaction() as db: return rows(db,'SELECT * FROM tenants ORDER BY created_at DESC')

@app.post('/api/admin/tenants',status_code=201)
def tenant_create(data:dict,u=Depends(user)):
    provider(u); name=text(data,'name'); owner=text(data,'owner'); address=email(text(data,'email'))
    password_hash=hash_password(text(data,'password',12,128)); ident=uid()
    with transaction() as db:
        db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(ident,name,now()))
        from .identity import create_account
        create_account(db,uid(),ident,address,owner,password_hash,'admin')
        audit(db,u,'tenant.created',ident)
    return {'id':ident}

@app.patch('/api/admin/tenants/{ident}')
def tenant_status(ident:str,data:dict,u=Depends(user)):
    provider(u); status=choice(data,'status',{'setup','active','suspended'})
    with transaction() as db:
        if not one(db,'SELECT id FROM tenants WHERE id=?',(ident,)): raise HTTPException(404,'الشركة غير موجودة')
        db.execute('UPDATE tenants SET status=? WHERE id=?',(status,ident)); audit(db,u,'tenant.status',ident,status)
    return {'ok':True}

@app.put('/api/admin/content')
def content_update(data:dict,u=Depends(user)):
    provider(u); key=choice(data,'key',{'about','about_en','contact_email','contact_phone','working_hours','working_hours_en','legal_entity','privacy','privacy_en','terms','terms_en'})
    value=text(data,'value',0,4000)
    if key=='contact_email': value=email(value)
    if key=='contact_phone' and value: value=phone(value)
    with transaction() as db:
        db.execute('INSERT INTO content VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',(key,value,now()))
        audit(db,u,'content.updated',key)
    return {'ok':True}

@app.get('/api/projects')
def project_list(u=Depends(user)):
    if u['role']!='provider': permit(u,'projects')
    with transaction() as db:
        projects=rows(db,'SELECT * FROM projects'+(' WHERE tenant_id=?' if u['tenant_id'] else '')+' ORDER BY created_at DESC', (u['tenant_id'],) if u['tenant_id'] else ())
        for p in projects: p['milestones']=rows(db,'SELECT * FROM milestones WHERE project_id=? ORDER BY updated_at,id',(p['id'],))
        return projects

@app.patch('/api/projects/{ident}')
def project_update(ident:str,data:dict,u=Depends(user)):
    provider(u)
    status=choice(data,'status',{'requirements','setup','testing','ready','active','blocked','complete'})
    tenant=text(data,'tenant_id',0)
    with transaction() as db:
        if not one(db,'SELECT id FROM projects WHERE id=?',(ident,)): raise HTTPException(404,'المشروع غير موجود')
        if tenant and not one(db,'SELECT id FROM tenants WHERE id=?',(tenant,)): raise HTTPException(422,'الشركة غير موجودة')
        db.execute('UPDATE projects SET status=?,tenant_id=? WHERE id=?',(status,tenant or None,ident)); audit(db,u,'project.updated',ident,status)
    return {'ok':True}

@app.patch('/api/milestones/{ident}')
def milestone_update(ident:str,data:dict,u=Depends(user)):
    if u['role']!='provider': permit(u,'projects')
    status=choice(data,'status',{'pending','submitted','approved','revision'})
    deliverable=text(data,'deliverable',0,4000); feedback=text(data,'feedback',0,2000)
    if status in {'submitted','approved'} and not deliverable: raise HTTPException(422,'وصف المخرج مطلوب')
    if status=='revision' and not feedback: raise HTTPException(422,'وضح التعديل المطلوب')
    with transaction() as db:
        r=one(db,'SELECT m.*,p.tenant_id FROM milestones m JOIN projects p ON p.id=m.project_id WHERE m.id=?',(ident,))
        if not r or (u['tenant_id'] and r['tenant_id']!=u['tenant_id']): raise HTTPException(404,'المرحلة غير موجودة')
        if u['role']=='services' and status=='approved': raise HTTPException(403,'اعتماد التسليم لمدير الشركة')
        db.execute('UPDATE milestones SET status=?,deliverable=?,feedback=?,updated_at=? WHERE id=?',(status,deliverable,feedback,now(),ident))
        audit(db,u,'milestone.updated',ident,status)
    return {'ok':True}

@app.get('/api/team')
def team(u=Depends(user)):
    if not u['tenant_id']: raise HTTPException(403,'هذه العملية للشركات')
    with transaction() as db: return rows(db,'SELECT id,name,email,role,active FROM users WHERE tenant_id=?',(u['tenant_id'],))

@app.post('/api/team',status_code=201)
def team_create(data:dict,u=Depends(user)):
    """Retired (owner decision 2026-12-04): members join only through invitations they accept
    with their own password. The same answer for every email, so nothing reveals a registration."""
    permit(u,'team')
    raise HTTPException(410,'member_creation_uses_invitations')

@app.patch('/api/team/{ident}')
def team_update(ident:str,data:dict,u=Depends(user)):
    permit(u,'team'); role=choice(data,'role',ROLES); active=data.get('active') is True
    if ident==u['id']: raise HTTPException(422,'لا يمكنك تعطيل حسابك أو تغيير دورك من هنا')
    with transaction() as db:
        from .entitlements import capacity
        from .saas import lock_tenant
        lock_tenant(db,u['tenant_id'])
        target=scoped(db,'users',ident,u)
        if active and not target['active']:capacity(db,u['tenant_id'],'seat')
        if target['active'] and target['role']=='admin' and (not active or role!='admin'):
            remaining=one(db,"SELECT id FROM users WHERE tenant_id=? AND id<>? AND role='admin' AND active=1 LIMIT 1",(u['tenant_id'],ident))
            if not remaining:raise HTTPException(409,'last_workspace_admin_required')
        successor=None
        if data.get('transfer_to'):
            successor=one(db,"SELECT id,role FROM users WHERE id=? AND tenant_id=? AND active=1 AND id<>? AND role IN ('admin','supervisor','sales')",(str(data['transfer_to']),u['tenant_id'],ident))
            if not successor: raise HTTPException(422,'transfer_member_unavailable')
        db.execute('UPDATE users SET role=?,active=? WHERE id=?',(role,int(active),target['id']))
        moved=release_responsibilities(db,u['tenant_id'],ident,successor) if not active and target['active'] else 0
        db.execute('DELETE FROM sessions WHERE user_id=?',(ident,)); audit(db,u,'user.updated',ident,role+(' moved:'+str(moved) if moved else ''))
    return {'ok':True}

def release_responsibilities(db,tenant_id,ident,successor=None):
    """WS-06: a deactivated member keeps no grants, team seats or open assignments.

    Open conversations go to the successor when they may use the channel, otherwise back
    to the queue; open tasks move to the successor. Returns the number of records moved.
    """
    from .access_policy import can_use_account, notify, ticket_account
    db.execute("DELETE FROM workspace_channel_grants WHERE tenant_id=? AND subject_type='user' AND subject_id=?",(tenant_id,ident))
    db.execute('DELETE FROM workspace_team_members WHERE user_id=? AND team_id IN (SELECT id FROM workspace_teams WHERE tenant_id=?)',(ident,tenant_id))
    db.execute('UPDATE workspace_teams SET manager_id=NULL WHERE tenant_id=? AND manager_id=?',(tenant_id,ident))
    moved=0
    clock=int(time.time())
    for ticket in rows(db,"SELECT id,status,team,assignee_id FROM service_tickets WHERE tenant_id=? AND assignee_id=? AND status NOT IN ('closed','resolved')",(tenant_id,ident)):
        owner=successor['id'] if successor and can_use_account(db,successor['id'],successor['role'],ticket_account(db,ticket['id'])) else None
        db.execute('UPDATE service_tickets SET assignee_id=?,version=version+1,updated_at=? WHERE id=?',(owner,clock,ticket['id']))
        from .report_facts import ticket_event
        ticket_event(db, tenant_id, ticket['id'], ticket)
        if owner: notify(db,owner,'محادثة جديدة مسندة إليك / Conversation assigned to you',ticket['id'],'assignment','handover:'+ticket['id']+':'+ident)
        moved+=1
    if successor:
        # Private tasks imported from the member's own calendar are not handed to anyone.
        for task in rows(db,"SELECT id FROM tasks WHERE tenant_id=? AND owner_id=? AND status='open' AND visibility='shared'",(tenant_id,ident)):
            google_calendar.task_changed(db,task['id'],True)
        moved+=db.execute("UPDATE tasks SET owner_id=? WHERE tenant_id=? AND owner_id=? AND status='open' AND visibility='shared'",(successor['id'],tenant_id,ident)).rowcount
    google_calendar.forget_member(db,tenant_id,ident)
    return moved

@app.get('/api/contacts')
def contacts(q:str='',u=Depends(user)):
    permit(u,'contacts')
    with transaction() as db: return rows(db,'SELECT * FROM contacts WHERE tenant_id=? AND (name LIKE ? OR phone LIKE ?) ORDER BY created_at DESC LIMIT 500',(u['tenant_id'],'%'+q[:100]+'%','%'+q[:100]+'%'))

@app.post('/api/contacts',status_code=201)
def contact_create(data:dict,u=Depends(user)):
    permit(u,'contacts'); name=text(data,'name'); number=phone(text(data,'phone')); tags=text(data,'tags',0,400)
    consent=data.get('marketing_consent') is True; source=text(data,'consent_source',1 if consent else 0,400); ident=uid()
    with transaction() as db:
        from .tags import canonical
        tags=canonical(db,u['tenant_id'],tags)
        db.execute('INSERT INTO contacts VALUES(?,?,?,?,?,?,?,?,?,?)',(ident,u['tenant_id'],name,number,tags,int(consent),source,now() if consent else None,None,now()))
        from .flow_runtime import on_contact_created
        on_contact_created(db,u['tenant_id'],ident,'manual')
        audit(db,u,'contact.created',ident)
    return {'id':ident}

@app.patch('/api/contacts/{ident}/consent')
def contact_consent(ident:str,data:dict,u=Depends(user)):
    permit(u,'contacts'); consent=data.get('marketing_consent') is True
    source=text(data,'consent_source',1 if consent else 0,400)
    with transaction() as db:
        scoped(db,'contacts',ident,u)
        db.execute('UPDATE contacts SET marketing_consent=?,consent_source=?,consented_at=?,withdrawn_at=? WHERE id=?',(int(consent),source,now() if consent else None,None if consent else now(),ident))
        if not consent:
            from .followups import stop
            for identity in rows(db,'SELECT id FROM service_identities WHERE tenant_id=? AND customer_id=?',(u['tenant_id'],ident)):
                stop(db,u['tenant_id'],'OPT_OUT',identity=identity['id'],actor=u)
        audit(db,u,'consent.updated',ident,'opt-in' if consent else 'withdrawn')
    return {'ok':True}

@app.get('/api/contacts/export')
def export_contacts(u=Depends(user)):
    permit(u,'export')
    with transaction() as db:
        data=rows(db,'SELECT name,phone,tags,marketing_consent FROM contacts WHERE tenant_id=?',(u['tenant_id'],)); audit(db,u,'contacts.export',u['tenant_id'],str(len(data)))
    output=io.StringIO(); writer=csv.writer(output); writer.writerow(['name','phone','tags','marketing_consent'])
    for r in data: writer.writerow([("'"+str(v)) if str(v).startswith(('=','+','-','@','\t','\r','\n')) else v for v in r.values()])
    return Response('\ufeff'+output.getvalue(),media_type='text/csv',headers={'Content-Disposition':'attachment; filename="contacts.csv"'})

@app.get('/api/opportunities')
def opportunities(u=Depends(user)):
    permit(u,'crm')
    with transaction() as db: return rows(db,'SELECT o.*,c.name contact_name FROM opportunities o JOIN contacts c ON o.contact_id=c.id WHERE o.tenant_id=?'+(' AND o.owner_id=?' if u['role']=='sales' else '')+' ORDER BY o.created_at DESC',(u['tenant_id'],u['id']) if u['role']=='sales' else (u['tenant_id'],))

@app.post('/api/opportunities',status_code=201)
def opportunity_create(data:dict,u=Depends(user)):
    permit(u,'crm'); title=text(data,'title'); contact=text(data,'contact_id'); currency=text(data,'currency',3,3).upper()
    if not re.fullmatch('[A-Z]{3}',currency): raise HTTPException(422,'استخدم رمز العملة من 3 أحرف')
    amount=data.get('value_minor',0)
    if type(amount)!=int or not 0<=amount<=10**12: raise HTTPException(422,'القيمة غير صالحة')
    follow=text(data,'follow_up',0,40)
    if follow: valid_date(follow)
    ident=uid()
    with transaction() as db:
        scoped(db,'contacts',contact,u)
        db.execute('INSERT INTO opportunities(id,tenant_id,contact_id,owner_id,title,value_minor,currency,follow_up,created_at) VALUES(?,?,?,?,?,?,?,?,?)',(ident,u['tenant_id'],contact,u['id'],title,amount,currency,follow,now())); audit(db,u,'opportunity.created',ident)
    return {'id':ident}

@app.patch('/api/opportunities/{ident}')
def opportunity_update(ident:str,data:dict,u=Depends(user)):
    permit(u,'crm'); stage=choice(data,'stage',STAGES); reason=text(data,'reason',0,1000); follow=text(data,'follow_up',0,40)
    if stage in {'won','lost'} and not reason: raise HTTPException(422,'أدخل سبب الخسارة أو مرجع إثبات الفوز')
    if follow: valid_date(follow)
    with transaction() as db:
        r=scoped(db,'opportunities',ident,u); owned(r,u)
        owner=text(data,'owner_id',0) or r['owner_id']; assignee(db,owner,u)
        if u['role']=='sales' and owner!=u['id']: raise HTTPException(403,'نقل الملكية للمشرف')
        db.execute('UPDATE opportunities SET stage=?,reason=?,follow_up=?,owner_id=? WHERE id=?',(stage,reason,follow,owner,ident)); audit(db,u,'opportunity.updated',ident,stage)
    return {'ok':True}

@app.get('/api/tasks')
def tasks(scope:str='mine',contact_id:str='',u=Depends(user)):
    permit(u,'crm')
    if scope not in {'mine','team'}: raise HTTPException(422,'نطاق المهام غير صالح')
    if scope=='team' and u['role'] not in {'admin','supervisor'}: raise HTTPException(403,'عرض الفريق للمشرف')
    query = """SELECT t.*,u.name owner_name,COALESCE(p.priority,'normal') priority,COALESCE(d.kind,'todo') kind,
               COALESCE(d.duration_minutes,0) duration_minutes,d.series_id
               FROM tasks t JOIN users u ON u.id=t.owner_id AND u.tenant_id=t.tenant_id
               LEFT JOIN task_priorities p ON p.task_id=t.id LEFT JOIN task_details d ON d.task_id=t.id WHERE t.tenant_id=?"""
    params = [u['tenant_id']]
    if scope=='mine':
        query += ' AND t.owner_id=?'
        params.append(u['id'])
    else:
        # R11: tasks imported from a member's own Google calendar are visible to that member only.
        query += " AND (t.visibility='shared' OR t.owner_id=?)"
        params.append(u['id'])
    if contact_id:
        query += ' AND t.contact_id=?'
        params.append(contact_id[:120])
    with transaction() as db:
        return rows(db,query+' ORDER BY t.due_at,t.id',params)

def task_contact(db,data,u):
    """CRM-08: a task may belong to one contact of the same organization."""
    contact=text(data,'contact_id',0,120) or None
    if contact and not one(db,'SELECT id FROM contacts WHERE id=? AND tenant_id=?',(contact,u['tenant_id'])):raise HTTPException(404,'record_not_found')
    return contact

def task_owner(db,data,u,default):
    owner = text(data,'owner_id',0) or default
    if owner != default:
        if u['role'] not in {'admin','supervisor'}: raise HTTPException(403,'نقل المهمة للمشرف')
        if not one(db,"SELECT id FROM users WHERE id=? AND tenant_id=? AND active=1 AND role IN ('admin','supervisor','sales')",(owner,u['tenant_id'])):
            raise HTTPException(422,'المسؤول غير متاح')
    return owner

def task_priority(db,data,ident):
    if 'priority' in data:
        priority=choice(data,'priority',{'normal','high','low'})
        db.execute('INSERT INTO task_priorities(task_id,priority) VALUES(?,?) ON CONFLICT(task_id) DO UPDATE SET priority=excluded.priority',(ident,priority))

def task_access(db,ident,u):
    r=scoped(db,'tasks',ident,u)
    # R11: a private (imported) task does not exist for anyone but its member, managers included.
    if r.get('visibility')=='private' and r['owner_id']!=u['id']: raise HTTPException(404,'السجل غير موجود')
    if r['owner_id']!=u['id'] and u['role'] not in {'admin','supervisor'}: raise HTTPException(403,'المهمة لمستخدم آخر')
    return r

def task_template(db,task,extra=None):
    """P9-R5: the fields a series copies into each occurrence, read from a saved task."""
    d=one(db,'SELECT kind,body,duration_minutes FROM task_details WHERE task_id=?',(task['id'],)) or {}
    p=one(db,'SELECT priority FROM task_priorities WHERE task_id=?',(task['id'],))
    reminders=[r['minutes_before'] for r in rows(db,'SELECT minutes_before FROM task_reminders WHERE task_id=? ORDER BY minutes_before',(task['id'],))]
    base={'title':task['title'],'owner_id':task['owner_id'],'contact_id':task.get('contact_id'),'kind':d.get('kind','todo'),'body':d.get('body',''),
          'duration':d.get('duration_minutes',0),'priority':(p or {}).get('priority','normal'),'reminders':reminders}
    return {**base,**(extra or {})}

@app.get('/api/tasks/{ident}')
def task_detail(ident:str,u=Depends(user)):
    permit(u,'crm')
    with transaction() as db:
        r=task_access(db,ident,u)
        t=task_template(db,r)
        owner=one(db,'SELECT name FROM users WHERE id=?',(r['owner_id'],))
        d=one(db,'SELECT series_id FROM task_details WHERE task_id=?',(ident,)) or {}
        series=one(db,'SELECT rule FROM task_series WHERE id=? AND tenant_id=?',(d.get('series_id'),u['tenant_id'])) if d.get('series_id') else None
        rule=json.loads(series['rule']) if series else None
        if rule and rule['end']['type']=='before': rule['end']={'type':'never'}
        # R10.3: the drawer shows the linked contact by name, from the same organization only.
        contact=one(db,'SELECT name,phone FROM contacts WHERE id=? AND tenant_id=?',(r['contact_id'],u['tenant_id'])) if r.get('contact_id') else None
        return {'id':r['id'],'title':r['title'],'due_at':r['due_at'],'status':r['status'],'owner_id':r['owner_id'],'owner_name':(owner or {}).get('name',''),
                'contact_id':r.get('contact_id'),'contact_name':(contact or {}).get('name',''),'contact_phone':(contact or {}).get('phone',''),'kind':t['kind'],'body':t['body'],'duration_minutes':t['duration'],'priority':t['priority'],
                'reminders':t['reminders'],'series_id':d.get('series_id'),'recurrence':rule,'visibility':r.get('visibility','shared'),
                'calendar':google_calendar.task_state(db,r,u)}

@app.post('/api/tasks')
def task_create(data:dict,u=Depends(user)):
    permit(u,'crm'); title=text(data,'title'); due=task_engine.utc_text(valid_date(text(data,'due_at',1,40))); ident=uid()
    with transaction() as db:
        owner=task_owner(db,data,u,u['id'])
        extra=task_engine.details_payload(db,u,data)
        contact=task_contact(db,data,u)
        series_id=None
        if extra.get('rule'):
            template={'title':title,'owner_id':owner,'contact_id':contact,'kind':extra.get('kind','todo'),'body':extra.get('body',''),
                      'duration':extra.get('duration',0),'priority':data.get('priority') if data.get('priority') in {'normal','high','low'} else 'normal',
                      'reminders':extra.get('reminders',[])}
            series_id,created=task_engine.create_series(db,u,extra['rule'],template,due)
            if not created: raise HTTPException(422,'recurrence_has_no_occurrences')
            ident=created[0]
        else:
            db.execute('INSERT INTO tasks(id,tenant_id,owner_id,title,due_at,status,created_at,contact_id) VALUES(?,?,?,?,?,?,?,?)',(ident,u['tenant_id'],owner,title,due,'open',now(),contact))
            task_priority(db,data,ident)
            task_engine.save_details(db,u['tenant_id'],ident,extra)
            task_engine.set_reminders(db,u['tenant_id'],ident,due,extra.get('reminders',[]))
        if contact and not series_id and extra.get('kind')=='meeting':
            from .followups import meeting
            meeting(db,u['tenant_id'],contact,ident,int(task_engine.parse_utc(due).timestamp()))
        task_engine.notify_assignment(db,ident,owner,u['id'],title,'create')
        task_engine.notify_mentions(db,ident,extra.get('mentions',()),u['id'],title)
        audit(db,u,'task.created',ident,'series' if series_id else '')
    return {'id':ident,'series_id':series_id}

TASK_FIELDS={'status','due_at','title','priority','owner_id','contact_id','kind','body','duration_minutes','reminders','recurrence'}

@app.patch('/api/tasks/{ident}')
def task_update(ident:str,data:dict,u=Depends(user)):
    permit(u,'crm')
    scope=data.get('scope','this')
    if scope not in {'this','following','series'}: raise HTTPException(422,'قيمة غير صالحة: scope')
    if not set(data).intersection(TASK_FIELDS): raise HTTPException(422,'حدّد التعديل')
    with transaction() as db:
        r=task_access(db,ident,u)
        extra=task_engine.details_payload(db,u,data)
        values={}
        if 'status' in data:
            # Done and cancelled stay in the record with their closing time; deleting is a separate action.
            values['status']=choice(data,'status',{'open','done','cancelled'})
            values['closed_at']=None if values['status']=='open' else (r.get('closed_at') if r['status']==values['status'] else now())
        if 'title' in data: values['title']=text(data,'title')
        if 'due_at' in data: values['due_at']=task_engine.utc_text(valid_date(text(data,'due_at',1,40)))
        if 'owner_id' in data: values['owner_id']=task_owner(db,data,u,r['owner_id'])
        if 'contact_id' in data: values['contact_id']=task_contact(db,data,u)
        details=one(db,'SELECT series_id,occurrence_at FROM task_details WHERE task_id=?',(ident,)) or {}
        series_id=details.get('series_id')
        if series_id and scope!='this' or (not series_id and extra.get('rule')):
            # A recurring change: rebuild the open occurrences from a new series; completed ones stay as history.
            fields={k:v for k,v in values.items() if k in {'title','owner_id','contact_id'}}
            if 'priority' in data: fields['priority']=choice(data,'priority',{'normal','high','low'})
            for k in ('kind','body','reminders'):
                if k in extra: fields[k]=extra[k]
            if 'duration' in extra: fields['duration']=extra['duration']
            template={**task_template(db,r),**fields}
            start=values.get('due_at',r['due_at'])
            if series_id:
                old=one(db,'SELECT * FROM task_series WHERE id=? AND tenant_id=?',(series_id,u['tenant_id']))
                rule=extra.get('rule') or json.loads(old['rule'])
                if rule['end']['type']=='before': rule={**rule,'end':{'type':'never'}}
                if scope=='following':
                    boundary=details['occurrence_at'] or r['due_at']
                    if (not extra.get('rule') or extra['rule']==json.loads(old['rule'])) and rule['end']['type']=='count':
                        # Keep the total: the new series has only the occurrences the old one had left.
                        before=db.execute('SELECT count(*) FROM task_details WHERE series_id=? AND occurrence_at<?',(series_id,boundary)).fetchone()[0]
                        rule={**rule,'end':{'type':'count','count':max(1,rule['end']['count']-before)}}
                    task_engine.end_series_before(db,series_id,boundary)
                    task_engine.delete_tasks(db,[t['id'] for t in task_engine.open_occurrences(db,series_id,u['tenant_id'],boundary)])
                    task_engine.create_series(db,u,rule,template,start)
                else:
                    first=one(db,"SELECT min(d.occurrence_at) AS first_at FROM task_details d JOIN tasks t ON t.id=d.task_id WHERE d.series_id=? AND t.status='open'",(series_id,))
                    begin=task_engine.series_start(first and first["first_at"] or start,start,task_engine.tenant_zone(db,u['tenant_id']))
                    task_engine.delete_tasks(db,[t['id'] for t in task_engine.open_occurrences(db,series_id,u['tenant_id'])])
                    db.execute("UPDATE task_series SET rule=?,template=?,starts_at=?,generated_until='0',ended=0 WHERE id=?",(json.dumps(rule),json.dumps(template),begin,series_id))
                    task_engine.generate(db,one(db,'SELECT * FROM task_series WHERE id=?',(series_id,)),task_engine.horizon(base=begin))
            else:
                task_engine.delete_tasks(db,[ident])
                task_engine.create_series(db,u,extra['rule'],template,start)
            audit(db,u,'task.series.updated',series_id or ident,scope)
            return {'ok':True}
        if values:
            assignments=','.join(key+'=?' for key in values)
            db.execute('UPDATE tasks SET '+assignments+' WHERE id=? AND tenant_id=?',(*values.values(),ident,u['tenant_id']))
        task_priority(db,data,ident)
        task_engine.save_details(db,u['tenant_id'],ident,extra)
        if 'due_at' in values:
            db.execute('UPDATE task_details SET overdue_notified=0 WHERE task_id=?',(ident,))
        if 'reminders' in extra or 'due_at' in values:
            current=extra.get('reminders',[x['minutes_before'] for x in rows(db,'SELECT minutes_before FROM task_reminders WHERE task_id=?',(ident,))])
            task_engine.set_reminders(db,u['tenant_id'],ident,values.get('due_at',r['due_at']),current)
        if values.get('owner_id',r['owner_id'])!=r['owner_id']:
            task_engine.notify_assignment(db,ident,values['owner_id'],u['id'],values.get('title',r['title']),now())
        task_engine.notify_mentions(db,ident,extra.get('mentions',()),u['id'],values.get('title',r['title']))
        if values.keys() & {'title','due_at','owner_id'} or 'duration' in extra or 'body' in extra:
            google_calendar.task_changed(db,ident,values.get('owner_id',r['owner_id'])!=r['owner_id'])
        audit(db,u,'task.updated',ident,values.get('status',''))
    return {'ok':True}

@app.delete('/api/tasks/{ident}')
def task_delete(ident:str,scope:str='this',u=Depends(user)):
    permit(u,'crm')
    if scope not in {'this','following','series'}: raise HTTPException(422,'قيمة غير صالحة: scope')
    with transaction() as db:
        r=task_access(db,ident,u)
        details=one(db,'SELECT series_id,occurrence_at FROM task_details WHERE task_id=?',(ident,)) or {}
        series_id=details.get('series_id')
        if series_id and scope=='following':
            boundary=details['occurrence_at'] or r['due_at']
            task_engine.end_series_before(db,series_id,boundary)
            task_engine.delete_tasks(db,{ident,*[t['id'] for t in task_engine.open_occurrences(db,series_id,u['tenant_id'],boundary)]})
        elif series_id and scope=='series':
            db.execute('UPDATE task_series SET ended=1 WHERE id=?',(series_id,))
            task_engine.delete_tasks(db,{ident,*[t['id'] for t in task_engine.open_occurrences(db,series_id,u['tenant_id'])]})
        else:
            task_engine.delete_tasks(db,[ident])
        audit(db,u,'task.deleted',ident,r['title'][:80])
    return {'ok':True}

@app.get('/api/reports')
def reports(u=Depends(user)):
    permit(u,'reports')
    with transaction() as db:
        return {'timezone':'UTC','period':'all-time','source':'Labbily database',
            'contacts':db.execute('SELECT count(*) FROM contacts WHERE tenant_id=?',(u['tenant_id'],)).fetchone()[0],
            'conversations':rows(db,'SELECT status,count(*) count FROM conversations WHERE tenant_id=? GROUP BY status',(u['tenant_id'],)),
            'pipeline':rows(db,'SELECT stage,currency,count(*) count,sum(value_minor) value_minor FROM opportunities WHERE tenant_id=? GROUP BY stage,currency',(u['tenant_id'],)),
            'note':'قيم الفرص ليست إيرادات محصلة. التقارير تراكمية منذ إنشاء المساحة؛ لا يوجد قياس إيرادات أو إسناد تسويقي في V1.'}

@app.get('/api/audit')
def audit_list(u=Depends(user)):
    if u['role'] not in {'admin','provider'}: raise HTTPException(403,'غير مسموح')
    with transaction() as db: return rows(db,'SELECT a.*,u.name actor_name FROM audit a LEFT JOIN users u ON u.id=a.actor_id WHERE (a.tenant_id IS ? OR (? = 1 AND a.actor_id=?)) ORDER BY a.created_at DESC LIMIT 200',(u['tenant_id'],int(u['role']=='provider'),u['id']))

@app.get('/api/admin/operations')
def operations(u=Depends(user)):
    provider(u)
    with transaction() as db:
        from .service_health import platform_queue_counts
        return {'system':{'database':'reachable','version':app.version,'checked_at':now()},
            'queues':platform_queue_counts(db),
            'process_window':recent.snapshot(),
            'webhooks':rows(db,"""SELECT a.channel,e.state,count(*) count,max(e.received_at) last_received_at
                FROM service_events e JOIN service_accounts a ON a.id=e.account_id
                GROUP BY a.channel,e.state ORDER BY a.channel,e.state"""),
            'webhook_counts':rows(db,'SELECT status,count(*) count FROM webhook_events GROUP BY status'),
            'failed_events':rows(db,"SELECT id,status,attempts,CASE WHEN error='' THEN '' ELSE 'processing_failed' END AS error,created_at FROM webhook_events WHERE status='dead' ORDER BY created_at DESC LIMIT 100")}

@app.post('/api/admin/operations/{ident}/retry')
def retry_event(ident:str,u=Depends(user)):
    provider(u)
    with transaction() as db:
        updated=db.execute("UPDATE webhook_events SET status='pending',attempts=0,error=''"+
                           (",next_attempt_at=0" if postgres() else "")+" WHERE id=? AND status='dead'",(ident,))
        if not updated.rowcount:raise HTTPException(404,'الحدث غير موجود في قائمة المراجعة')
        audit(db,u,'webhook.retry',ident)
    return {'ok':True}

@app.get('/api/notifications')
def notifications(u=Depends(user)):
    with transaction() as db: return rows(db,'SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100',(u['id'],))

@app.get('/api/conversations')
def conversations(q:str='',status:str='',u=Depends(user)):
    permit(u,'inbox')
    sql='SELECT v.*,c.name contact_name,c.phone FROM conversations v JOIN contacts c ON c.id=v.contact_id WHERE v.tenant_id=?'
    args=[u['tenant_id']]
    with transaction() as db: restricted=legacy_restricted(db,u)
    if u['role']=='sales' or restricted: sql+=' AND v.owner_id=?'; args.append(u['id'])
    if status: sql+=' AND v.status=?'; args.append(status)
    sql+=' AND (c.name LIKE ? OR c.phone LIKE ?) ORDER BY v.updated_at DESC LIMIT 200'; args.extend(['%'+q[:100]+'%']*2)
    with transaction() as db: return rows(db,sql,args)

@app.get('/api/conversations/{ident}/messages')
def messages(ident:str,u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        r=scoped(db,'conversations',ident,u); owned_conversation(db,r,u)
        return rows(db,'SELECT * FROM messages WHERE tenant_id=? AND conversation_id=? ORDER BY created_at LIMIT 1000',(u['tenant_id'],ident))

@app.patch('/api/conversations/{ident}')
def conversation_update(ident:str,data:dict,u=Depends(user)):
    permit(u,'inbox'); status=choice(data,'status',{'open','waiting','closed'}); reason=text(data,'close_reason',0,1000)
    if status=='closed' and not reason: raise HTTPException(422,'سبب الإغلاق مطلوب')
    with transaction() as db:
        r=scoped(db,'conversations',ident,u); owned_conversation(db,r,u); owner=text(data,'owner_id',0) or None
        if owner: assignee(db,owner,u)
        if u['role']=='sales' and owner!=r['owner_id']: raise HTTPException(403,'الإسناد للمشرف')
        db.execute('UPDATE conversations SET status=?,owner_id=?,close_reason=?,updated_at=? WHERE id=?',(status,owner,reason,now(),ident)); audit(db,u,'conversation.updated',ident,status)
    return {'ok':True}

@app.post('/api/conversations/{ident}/messages')
def send_message(ident:str,data:dict,request:Request,u=Depends(user)):
    permit(u,'inbox'); body=text(data,'body',1,4000); direction=choice(data,'direction',{'out','note'}); key=operation(request)
    with transaction() as db:
        conv=scoped(db,'conversations',ident,u); owned_conversation(db,conv,u)
        old=one(db,'SELECT * FROM messages WHERE tenant_id=? AND operation_key=?',(u['tenant_id'],key))
        if old:
            if old['conversation_id']!=ident or old['body']!=body or old['direction']!=direction: raise HTTPException(409,'معرف عملية مستخدم لمحتوى آخر')
            return {'id':old['id'],'status':old['status']}
        if direction=='out':
            raise HTTPException(409,'الإرسال الخارجي غير مفعل في V1؛ يلزم اختبار واعتماد الربط أولًا. يمكنك حفظ ملاحظة داخلية.')
        mid=uid(); db.execute('INSERT INTO messages(id,tenant_id,conversation_id,operation_key,author_id,direction,body,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)',(mid,u['tenant_id'],ident,key,u['id'],direction,body,'internal',now()))
        db.execute('UPDATE conversations SET updated_at=? WHERE id=?',(now(),ident)); audit(db,u,'message.note',mid)
    return {'id':mid,'status':'internal'}

@app.get('/api/channels')
def channels(u=Depends(user)):
    permit(u,'settings')
    with transaction() as db: return rows(db,'SELECT id,phone_id,status,verified_at FROM channels WHERE tenant_id=?',(u['tenant_id'],))

@app.post('/api/channels')
def channel_create(data:dict,u=Depends(user)):
    permit(u,'settings'); phone_id=text(data,'phone_id'); ident=uid()
    if not phone_id.isdigit(): raise HTTPException(422,'معرف رقم القناة يجب أن يكون رقميًا')
    with transaction() as db:
        from .entitlements import capacity
        capacity(db,u['tenant_id'],'channel','whatsapp')
        db.execute('INSERT INTO channels(id,tenant_id,phone_id,token_env) VALUES(?,?,?,?)',(ident,u['tenant_id'],phone_id,'')); audit(db,u,'channel.registered',ident)
    return {'id':ident,'status':'unverified'}

@app.post('/api/internal/drain-webhooks')
def drain_webhooks(request:Request):
    if os.getenv('VERCEL_ENV') == 'preview' and os.getenv('LABBILY_PREVIEW_WORKER') != '1':
        raise HTTPException(403, 'Preview worker is disabled')
    secret=os.environ.get('LABBILY_WORKER_SECRET','')
    if len(secret)<32 or not hmac.compare_digest(request.headers.get('Authorization',''),'Bearer '+secret):
        raise HTTPException(401,'Unauthorized')
    from .jobs import tick
    return tick()

@app.get('/api/webhooks/whatsapp')
def verify_webhook(request:Request):
    expected=os.getenv('META_VERIFY_TOKEN',''); q=request.query_params
    if expected and q.get('hub.mode')=='subscribe' and hmac.compare_digest(q.get('hub.verify_token',''),expected): return PlainTextResponse(q.get('hub.challenge',''))
    raise HTTPException(403,'Webhook verification failed')

@app.post('/api/webhooks/whatsapp')
async def receive_webhook(request:Request):
    secret=os.getenv('META_APP_SECRET','')
    if not secret: raise HTTPException(503,'Webhook not configured')
    raw=await request.body(); expected='sha256='+hmac.new(secret.encode(),raw,hashlib.sha256).hexdigest()
    if not hmac.compare_digest(request.headers.get('X-Hub-Signature-256',''),expected): raise HTTPException(401,'Invalid signature')
    try:
        payload=json.loads(raw)
        if not isinstance(payload,dict) or payload.get('object')!='whatsapp_business_account' or not isinstance(payload.get('entry'),list): raise ValueError()
    except (ValueError,TypeError): raise HTTPException(400,'Invalid payload')
    with transaction() as db:
        db.execute('INSERT INTO webhook_events(id,payload,created_at) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING',(hashlib.sha256(raw).hexdigest(),raw.decode(),now()))
    return {'received':True}

@app.get('/robots.txt',response_class=PlainTextResponse)
def robots():
    origin=os.getenv('LABBILY_ORIGIN','').rstrip('/')
    return 'User-agent: *\nDisallow: /app\nDisallow: /provider\nDisallow: /api/\nDisallow: /setup\nDisallow: /login\n'+('Sitemap: '+origin+'/sitemap.xml\n' if origin.startswith('https://') else '')

@app.get('/sitemap.xml')
def sitemap(request:Request):
    origin=(os.getenv('LABBILY_ORIGIN') or str(request.base_url)).rstrip('/')
    paths=['/','/services','/platform','/how-it-works','/about','/faq','/pricing','/request','/privacy','/terms']+['/services/'+s['id'] for s in SERVICES]
    urls=''.join('<url><loc>'+html.escape(origin+p+suffix)+'</loc></url>' for p in paths for suffix in ['', '?lang=en'])
    return Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls+'</urlset>',media_type='application/xml')

from .service_api import router as service_router
from . import service_oauth, service_media, service_lifecycle, service_channels, provider_console, provider_dashboard, provider_companies, channel_health, home_today, meta_onboarding, meta_lifecycle, saas, meta_pages, email_verification, privacy, meta_data, messenger_metrics, page_posts, api_docs
from . import agent_api, agent_knowledge, inbox_workspace, agent_jobs, agent_retrieval, customer_workspace, flows, workspace_operations, workspace_controls, workspace_members, workspace_foundation, password_reset, support, developer, campaign_delivery, webchat, wa_widget, lead_forms, google_calendar, member_profiles
from . import report_api, dashboard
app.include_router(service_router)

static_assets = ApplicationAssets(STATIC)
app.mount('/static', static_assets, name='static')

def provider_entry(request: Request):
    path = request.url.path.rstrip('/')
    if path.split('/')[1:2] != ['provider'] or path == '/provider/login':
        return None
    try:
        provider(user(request))
    except HTTPException as error:
        headers = {'Cache-Control':'no-store', 'Vary':'Cookie', 'X-Robots-Tag':'noindex,nofollow'}
        if error.status_code == 401:
            dest = path + ('?' + request.url.query if request.url.query else '')
            params = {'next': dest}
            if request.query_params.get('lang') in {'en', 'ar'}:
                params['lang'] = request.query_params['lang']
            return RedirectResponse('/provider/login?' + urlencode(params), status_code=303, headers=headers)
        if error.status_code == 403:
            en = request.query_params.get('lang', request.cookies.get('labbily_lang')) == 'en'
            title = 'Provider access required' if en else 'الدخول مخصص لإدارة المنصة'
            link = 'Open your workspace' if en else 'العودة إلى مساحة العمل'
            body = f'<h1>{title}</h1><a href="/app">{link}</a>'
            return HTMLResponse(f'<!doctype html><html lang="{"en" if en else "ar"}" dir="{"ltr" if en else "rtl"}">'
                                f'<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
                                f'<title>{title} | Labbily</title><main>{body}</main></html>',
                                status_code=403, headers=headers)
        raise
    return None

# Workspace and sign-in documents carry data-surface="workspace" from the first byte, so their
# stylesheet scope (P10.2 type and density system) applies before any script runs.
WORKSPACE_SURFACE = re.compile(r'(?:app|provider)(?:/.*)?|login|signup|setup|verify-email|accept-invite|reset-password')

@app.get('/{path:path}')
def shell(path:str,request:Request,restriction=Depends(provider_entry)):
    if restriction is not None:
        return restriction
    if path.startswith('api/'): raise HTTPException(404,'المسار غير موجود')
    lang = request.query_params.get('lang')
    if lang not in {'en', 'ar'}:
        lang = request.cookies.get('labbily_lang', request.cookies.get('wasla_lang', 'ar'))
    en = lang == 'en'
    source = static_assets.template if en else static_assets.arabic_template
    # Match the relative URLs in brand-typography.css so the first paint reuses one font request.
    face = 'Inter' if en else 'Tajawal-500'
    preload = f'<link rel="preload" as="font" type="font/woff2" crossorigin href="/static/labbily/fonts/{face}.woff2">'
    source = source.replace('<script src=', preload + '<script src=', 1)
    if WORKSPACE_SURFACE.fullmatch(path.rstrip('/')):
        source = source.replace('<html lang="ar"', '<html data-surface="workspace" lang="ar"', 1)
    workspace = path.split('/', 1)[0] in {'app', 'provider'}
    if workspace:
        public_sheet = static_assets.versioned['marketing.css']
        source = source.replace(f'<link rel="stylesheet" href="{public_sheet}">', '')
    public_origin = (os.getenv('LABBILY_ORIGIN') or str(request.base_url)).rstrip('/')
    image_path = '/static/labbily/digital/dark/open-graph.png'
    source = source.replace(f'content="{image_path}"', f'content="{html.escape(public_origin, quote=True)}{image_path}"')
    if en:
        source=source.replace('lang="ar" dir="rtl"','lang="en" dir="ltr"').replace('Labbily | المحادثات والأتمتة','Labbily | Conversations and automation').replace('جارٍ تحميل Labbily…','Loading Labbily…').replace('انتقل للمحتوى','Skip to content')
    catalog_items = SERVICES_EN if en else SERVICES
    service_id = path.removeprefix('services/') if path.startswith('services/') else None
    solution = next((item for item in catalog_items if item['id'] == service_id), None)
    if service_id in LEGACY_REDIRECTS:
        suffix = '?' + request.url.query if request.url.query else ''
        return RedirectResponse(LEGACY_REDIRECTS[service_id] + suffix, status_code=301)
    if solution or path == 'services':
        title = solution['name'] if solution else ('Our solutions' if en else 'حلولنا')
        description = solution['summary'] if solution else (
            'Explore conversation management, automation and customer service solutions.' if en
            else 'استكشف حلول إدارة المحادثات والأتمتة وخدمة العملاء واختر ما يناسب فريقك.'
        )
        origin = (os.getenv('LABBILY_ORIGIN') or str(request.base_url)).rstrip('/')
        canonical = html.escape(f"{origin}/{path}" + ("?lang=en" if en else ""), quote=True)
        title, description = html.escape(title), html.escape(description, quote=True)
        source = re.sub(r'<title>.*?</title>', f'<title>{title}</title>', source, count=1)
        for attribute, value in [('name="description"', description), ('property="og:title"', title),
                                 ('property="og:description"', description)]:
            source = re.sub(fr'<meta {attribute} content="[^"]*">', f'<meta {attribute} content="{value}">', source)
        source = source.replace('</head>', f'<link rel="canonical" href="{canonical}"></head>')
    private=workspace or path in {'login','setup','accept-invite','reset-password'}
    known=path in {'','services','platform','how-it-works','about','faq','pricing','privacy','terms','request','login','setup','signup','verify-email','accept-invite','reset-password','deletion-status'} or workspace or path in {'services/'+s['id'] for s in SERVICES}
    if private or not known: source=source.replace('</head>','<meta name="robots" content="noindex,nofollow"></head>')
    return HTMLResponse(source,status_code=410 if service_id in RETIRED_IDS else (200 if known else 404),headers={'Cache-Control':'no-store','Vary':'Cookie'})

# Never reflect provider credentials, OAuth codes or registration PINs in validation errors.
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
@app.exception_handler(RequestValidationError)
async def safe_validation(request,exc):
    if request.url.path.startswith('/api/admin/'):
        return JSONResponse({'detail':'invalid_admin_request'},status_code=422)
    if request.url.path.startswith('/api/v2/agent-connections/') or request.url.path.startswith('/api/v2/meta/') or '/meta-data/' in request.url.path or request.url.path.startswith('/api/auth/') or request.url.path.startswith('/api/v2/privacy'):
        return JSONResponse({'detail':'invalid_meta_request'},status_code=422)
    return await request_validation_exception_handler(request,exc)
