"""P10-R R4: Lead Forms.

A lead form is a tenant-owned ingestion point. Admins build it in a five-step wizard (settings, integration, field
mapping, answer mapping, review). The draft config is saved on every step, so the wizard resumes where it stopped.
Activation validates the whole config and snapshots it as a version; the public endpoint only reads that version.

Public posts carry no tenant: the unguessable URL key selects the form, and the tenant comes from the form record.
The key is revocable (rotate). Browser posts must come from an allowed origin, which only scopes CORS and is not
authentication; server-to-server posts must present the form's server credential, as a bearer token or as an HMAC
signature over the timestamp and body. Before activation a delivery is kept as the sample only: it creates no
contact and starts no workflow. Request bodies, values and credentials are never logged.
"""
import hashlib
import hmac
import json
import re
import secrets
import time
from typing import Literal
from urllib.parse import parse_qsl
from fastapi import Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from .db import audit, now, one, rows, transaction, uid
from .main import email as clean_email, phone as e164, user
from .security import digest, limit, permit
from .service_api import get, router

MAX_BODY = 16 * 1024
MAX_FIELDS = 50
MAX_FORMS = 50
SIGNATURE_WINDOW = 300
KEY = re.compile(r'^[A-Za-z0-9_.\-\[\] ]{1,64}$')
STANDARD = ('name', 'phone', 'email', 'stage', 'tags')
HONEYPOT = '_gotcha'


class LeadFormBase(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


class LeadFormSettings(LeadFormBase):
    existing: Literal['fill_empty', 'skip', 'overwrite'] = 'fill_empty'
    origins: list[str] = Field(default_factory=list, max_length=10)
    source: str = Field(default='', max_length=60)
    tags: str = Field(default='', max_length=200)
    signed_only: bool = False


class LeadFormFieldMap(LeadFormBase):
    key: str = Field(min_length=1, max_length=64)
    target: str = Field(default='ignore', max_length=80)
    required: bool = False


class LeadFormAnswerMap(LeadFormBase):
    key: str = Field(min_length=1, max_length=64)
    values: dict[str, str] = Field(default_factory=dict, max_length=60)
    unknown: Literal['default', 'keep', 'reject'] = 'default'
    default: str = Field(default='', max_length=80)

    @field_validator('values')
    @classmethod
    def _values(cls, v):
        if any(len(k) > 120 or len(x) > 80 for k, x in v.items()):
            raise ValueError('answer_value_too_long')
        return {k.strip(): x.strip() for k, x in v.items()}


class LeadFormConfig(LeadFormBase):
    settings: LeadFormSettings = Field(default_factory=LeadFormSettings)
    fields: list[LeadFormFieldMap] = Field(default_factory=list, max_length=MAX_FIELDS)
    unmapped: Literal['ignore', 'reject'] = 'ignore'
    answers: list[LeadFormAnswerMap] = Field(default_factory=list, max_length=MAX_FIELDS)


class LeadFormCreate(LeadFormBase):
    name: str = Field(min_length=1, max_length=80)


class LeadFormSave(LeadFormBase):
    name: str = Field(min_length=1, max_length=80)
    step: int = Field(ge=1, le=5)
    config: LeadFormConfig
    revision: int = Field(ge=1)


class LeadFormRevision(LeadFormBase):
    revision: int = Field(ge=1)


def _origins(values):
    from .webchat import _origins as clean
    try:
        return clean(values)
    except HTTPException:
        raise HTTPException(422, 'lead_form_origin_must_be_https_site') from None


def catalogue(db, tenant):
    """Targets the mapping may use: standard contact fields, this workspace's custom fields and stages."""
    from .customer_workspace import STAGES
    custom = rows(db, 'SELECT id,name,kind FROM workspace_fields WHERE tenant_id=? ORDER BY name', (tenant,))
    stages = list(STAGES) + [r['id'] for r in rows(db, 'SELECT id FROM contact_stages WHERE tenant_id=? ORDER BY id', (tenant,))]
    return {'standard': list(STANDARD), 'custom': custom, 'stages': stages}


def problems(config, cat, sample=None):
    """Every reason the config cannot be activated, as stable codes the wizard shows next to the step that owns it."""
    found = []
    targets = {}
    custom = {f['id']: f for f in cat['custom']}
    for f in config.fields:
        if not KEY.match(f.key):
            found.append({'step': 3, 'code': 'invalid_field_key', 'field': f.key})
        if f.target == 'ignore':
            continue
        if f.target not in STANDARD and not (f.target.startswith('field:') and f.target[6:] in custom):
            found.append({'step': 3, 'code': 'unknown_target', 'field': f.key})
            continue
        if f.target in targets:
            found.append({'step': 3, 'code': 'target_mapped_twice', 'field': f.key})
        targets[f.target] = f
    if 'phone' not in targets:
        found.append({'step': 3, 'code': 'phone_mapping_required'})
    elif not targets['phone'].required:
        found.append({'step': 3, 'code': 'phone_must_be_required'})
    keys = {f.key for f in config.fields}
    for a in config.answers:
        mapped = next((f for f in config.fields if f.key == a.key), None)
        if not mapped or mapped.target != 'stage':
            found.append({'step': 4, 'code': 'answers_need_stage_field', 'field': a.key})
            continue
        for value in [*a.values.values(), a.default]:
            if value and value not in cat['stages']:
                found.append({'step': 4, 'code': 'unknown_stage', 'field': a.key, 'value': value})
        if a.unknown == 'default' and not a.default:
            found.append({'step': 4, 'code': 'default_required', 'field': a.key})
    if 'stage' in targets and not any(a.key == targets['stage'].key for a in config.answers):
        found.append({'step': 4, 'code': 'stage_answers_required', 'field': targets['stage'].key})
    if not config.settings.signed_only and not config.settings.origins:
        found.append({'step': 1, 'code': 'origin_or_signed_only_required'})
    if sample is not None:
        missing = [f.key for f in config.fields if f.required and f.key not in sample]
        if missing:
            found.append({'step': 3, 'code': 'sample_missing_required', 'field': missing[0]})
        if config.unmapped == 'reject' and set(sample) - keys:
            found.append({'step': 3, 'code': 'sample_has_unmapped', 'field': sorted(set(sample) - keys)[0]})
    return found


def transform(config, payload, cat):
    """The contact a payload becomes: (values, error code). Shared by the wizard preview and ingestion."""
    out = {'custom': {}}
    keys = {f.key for f in config.fields}
    if config.unmapped == 'reject' and set(payload) - keys:
        return None, 'unmapped_field'
    custom = {f['id']: f for f in cat['custom']}
    for f in config.fields:
        raw = payload.get(f.key, '')
        value = ', '.join(raw) if isinstance(raw, list) else str(raw)
        value = value.strip()[:400]
        if f.required and not value:
            return None, 'missing_' + ('phone' if f.target == 'phone' else 'required_field')
        if not value or f.target == 'ignore':
            continue
        if f.target == 'phone':
            try:
                value = e164(value)
            except HTTPException:
                return None, 'invalid_phone'
        elif f.target == 'email':
            try:
                value = clean_email(value)
            except HTTPException:
                return None, 'invalid_email'
        elif f.target == 'stage':
            answer = next((a for a in config.answers if a.key == f.key), None)
            mapped = answer.values.get(value) if answer else None
            if mapped is None:
                if not answer or answer.unknown == 'reject':
                    return None, 'unknown_answer'
                mapped = answer.default if answer.unknown == 'default' else value
            if mapped not in cat['stages']:
                return None, 'unknown_answer'
            value = mapped
        elif f.target.startswith('field:'):
            kind = custom[f.target[6:]]['kind']
            if kind == 'number' and not re.fullmatch(r'-?\d+(\.\d+)?', value):
                return None, 'invalid_number'
            if kind == 'date' and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
                return None, 'invalid_date'
            out['custom'][f.target[6:]] = value
            continue
        out[f.target] = value
    if 'phone' not in out:
        return None, 'missing_phone'
    return out, ''


def _public_url(request, key):
    return str(request.base_url).rstrip('/') + '/api/public/lead-forms/' + key


def _row(r, request):
    sample = json.loads(r['sample'] or '{}')
    return {'id': r['id'], 'name': r['name'], 'status': r['status'], 'step': r['step'], 'config': json.loads(r['config'] or '{}'),
            'url': _public_url(request, r['ingest_key']), 'has_secret': bool(r['secret_ciphertext']), 'version': r['version'],
            'revision': r['revision'], 'submissions': r['submissions'], 'last_received_at': r['last_received_at'],
            'last_error': r['last_error'], 'sample': sample, 'sample_at': r['sample_at'], 'updated_at': r['updated_at']}


def _config(r):
    return LeadFormConfig.model_validate(json.loads(r['config'] or '{}'))


@router.get('/api/v2/lead-forms')
def forms(request: Request, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        found = rows(db, 'SELECT * FROM lead_forms WHERE tenant_id=? ORDER BY updated_at DESC,id', (u['tenant_id'],))
    return {'forms': [_row(r, request) | {'sample': {}} for r in found]}


@router.post('/api/v2/lead-forms', status_code=201)
def create_form(data: LeadFormCreate, u=Depends(user)):
    permit(u, 'settings')
    ident, stamp = uid(), int(time.time())
    with transaction() as db:
        if (one(db, 'SELECT COUNT(*) n FROM lead_forms WHERE tenant_id=?', (u['tenant_id'],)) or {}).get('n', 0) >= MAX_FORMS:
            raise HTTPException(422, 'lead_form_limit_reached')
        if not db.execute('INSERT INTO lead_forms(id,tenant_id,name,config,ingest_key,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id,name) DO NOTHING',
                          (ident, u['tenant_id'], data.name, LeadFormConfig().model_dump_json(), 'lbf_' + secrets.token_urlsafe(24), u['id'], stamp, stamp)).rowcount:
            raise HTTPException(409, 'lead_form_name_exists')
        audit(db, u, 'lead_form.created', ident)
    return {'id': ident, 'revision': 1}


@router.get('/api/v2/lead-forms/{ident}')
def form(ident: str, request: Request, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        r = get(db, 'lead_forms', ident, u)
        cat = catalogue(db, u['tenant_id'])
        found = rows(db, '''SELECT s.outcome,s.error,s.via,s.created_at,s.contact_id,c.name FROM lead_form_submissions s
                            LEFT JOIN contacts c ON c.id=s.contact_id AND c.tenant_id=s.tenant_id WHERE s.form_id=? AND s.tenant_id=?
                            ORDER BY s.created_at DESC,s.id LIMIT 20''', (ident, u['tenant_id']))
    config = _config(r)
    sample = json.loads(r['sample'] or '{}')
    preview = transform(config, sample, cat) if sample else (None, '')
    return _row(r, request) | {'catalogue': cat, 'problems': problems(config, cat, sample or None), 'submissions_recent': found,
                               'preview': {'contact': preview[0], 'error': preview[1]}}


@router.put('/api/v2/lead-forms/{ident}')
def save_form(ident: str, data: LeadFormSave, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        r = get(db, 'lead_forms', ident, u, True)
        if r['revision'] != data.revision:
            raise HTTPException(409, 'lead_form_changed_reload')
        data.config.settings.origins = _origins(data.config.settings.origins)
        if one(db, 'SELECT id FROM lead_forms WHERE tenant_id=? AND name=? AND id<>?', (u['tenant_id'], data.name, ident)):
            raise HTTPException(409, 'lead_form_name_exists')
        db.execute('UPDATE lead_forms SET name=?,step=?,config=?,revision=revision+1,updated_at=? WHERE id=? AND tenant_id=?',
                   (data.name, data.step, data.config.model_dump_json(), int(time.time()), ident, u['tenant_id']))
        audit(db, u, 'lead_form.saved', ident)
    return {'ok': True, 'revision': r['revision'] + 1}


@router.post('/api/v2/lead-forms/{ident}/activate')
def activate(ident: str, data: LeadFormRevision, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        r = get(db, 'lead_forms', ident, u, True)
        if r['revision'] != data.revision:
            raise HTTPException(409, 'lead_form_changed_reload')
        config = _config(r)
        found = problems(config, catalogue(db, u['tenant_id']), json.loads(r['sample'] or '{}') or None)
        if found:
            raise HTTPException(422, {'code': 'lead_form_invalid', 'problems': found})
        version, stamp = r['version'] + 1, int(time.time())
        db.execute('INSERT INTO lead_form_versions(form_id,tenant_id,version,config,activated_by,activated_at) VALUES(?,?,?,?,?,?)',
                   (ident, u['tenant_id'], version, config.model_dump_json(), u['id'], stamp))
        db.execute("UPDATE lead_forms SET status='active',version=?,step=5,revision=revision+1,last_error='',updated_at=? WHERE id=? AND tenant_id=?",
                   (version, stamp, ident, u['tenant_id']))
        audit(db, u, 'lead_form.activated', ident, 'version:%d' % version)
    return {'ok': True, 'version': version, 'revision': r['revision'] + 1}


@router.post('/api/v2/lead-forms/{ident}/pause')
def pause(ident: str, data: LeadFormRevision, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        r = get(db, 'lead_forms', ident, u, True)
        if r['revision'] != data.revision:
            raise HTTPException(409, 'lead_form_changed_reload')
        if r['status'] != 'active':
            raise HTTPException(409, 'lead_form_not_active')
        db.execute("UPDATE lead_forms SET status='paused',revision=revision+1,updated_at=? WHERE id=? AND tenant_id=?", (int(time.time()), ident, u['tenant_id']))
        audit(db, u, 'lead_form.paused', ident)
    return {'ok': True, 'revision': r['revision'] + 1}


@router.post('/api/v2/lead-forms/{ident}/rotate')
def rotate(ident: str, u=Depends(user)):
    """A new URL: the old one stops accepting deliveries at once."""
    permit(u, 'settings')
    with transaction() as db:
        get(db, 'lead_forms', ident, u, True)
        db.execute('UPDATE lead_forms SET ingest_key=?,revision=revision+1,updated_at=? WHERE id=? AND tenant_id=?',
                   ('lbf_' + secrets.token_urlsafe(24), int(time.time()), ident, u['tenant_id']))
        audit(db, u, 'lead_form.url_rotated', ident)
    return {'ok': True}


@router.post('/api/v2/lead-forms/{ident}/secret')
def new_secret(ident: str, u=Depends(user)):
    """The server credential, shown once. Issuing a new one revokes the previous credential."""
    from .service_oauth import cipher
    permit(u, 'settings')
    secret = 'lfsec_' + secrets.token_urlsafe(32)
    with transaction() as db:
        get(db, 'lead_forms', ident, u, True)
        db.execute('UPDATE lead_forms SET secret_ciphertext=?,revision=revision+1,updated_at=? WHERE id=? AND tenant_id=?',
                   (cipher().encrypt(secret.encode()).decode(), int(time.time()), ident, u['tenant_id']))
        audit(db, u, 'lead_form.secret_issued', ident)
    return {'secret': secret}


@router.delete('/api/v2/lead-forms/{ident}/secret')
def revoke_secret(ident: str, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        get(db, 'lead_forms', ident, u, True)
        db.execute("UPDATE lead_forms SET secret_ciphertext='',revision=revision+1,updated_at=? WHERE id=? AND tenant_id=?", (int(time.time()), ident, u['tenant_id']))
        audit(db, u, 'lead_form.secret_revoked', ident)
    return {'ok': True}


@router.delete('/api/v2/lead-forms/{ident}/sample')
def clear_sample(ident: str, u=Depends(user)):
    """Wait for a new sample (retest)."""
    permit(u, 'settings')
    with transaction() as db:
        get(db, 'lead_forms', ident, u, True)
        db.execute("UPDATE lead_forms SET sample='',sample_at=NULL,revision=revision+1,updated_at=? WHERE id=? AND tenant_id=?", (int(time.time()), ident, u['tenant_id']))
    return {'ok': True}


@router.delete('/api/v2/lead-forms/{ident}')
def delete_form(ident: str, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        get(db, 'lead_forms', ident, u, True)
        for table in ('lead_form_submissions', 'lead_form_versions'):
            db.execute(f'DELETE FROM {table} WHERE form_id=? AND tenant_id=?', (ident, u['tenant_id']))
        db.execute('DELETE FROM lead_forms WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
        audit(db, u, 'lead_form.deleted', ident)
    return {'ok': True}


# Public, write-only surface. No cookies and no tenant from the client; responses never echo stored data.

def _client(request):
    return digest(request.client.host if request.client else '')[:24]


def _cors(response, origin):
    if origin:
        response.headers['Access-Control-Allow-Origin'] = origin
        response.headers['Vary'] = 'Origin'
        response.headers['Access-Control-Allow-Headers'] = 'Content-Type, Idempotency-Key'
        response.headers['Access-Control-Allow-Methods'] = 'POST'
        response.headers['Access-Control-Max-Age'] = '600'
    response.headers['Cache-Control'] = 'no-store'
    return response


def _reply(status, code, origin, html=False):
    if html:
        text = {'accepted': 'Thank you. Your details were received. | شكرًا، وصلتنا بياناتك.'}.get(code, 'The form could not be sent. | تعذر إرسال النموذج.')
        response = HTMLResponse('<!doctype html><meta charset="utf-8"><title>Labbily</title><p>' + text + '</p>', status)
        return _cors(response, origin)
    return _cors(JSONResponse({'status': code} if status < 400 else {'error': code}, status), origin)


async def _payload(request):
    declared = request.headers.get('content-length', '')
    if declared.isdigit() and int(declared) > MAX_BODY:
        raise HTTPException(413, 'payload_too_large')
    body = b''
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY:
            raise HTTPException(413, 'payload_too_large')
    kind = request.headers.get('content-type', '').split(';')[0].strip().lower()
    try:
        if kind == 'application/json':
            data = json.loads(body or b'{}')
            if not isinstance(data, dict):
                raise ValueError
        elif kind in ('application/x-www-form-urlencoded', 'text/plain', ''):
            data = {}
            for k, v in parse_qsl(body.decode(), keep_blank_values=True):
                data[k] = [*data[k], v] if k in data and isinstance(data[k], list) else ([data[k], v] if k in data else v)
        else:
            raise HTTPException(415, 'unsupported_content_type')
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(400, 'malformed_payload') from None
    if len(data) > MAX_FIELDS + 2:
        raise HTTPException(422, 'too_many_fields')
    clean = {}
    for k, v in data.items():
        if not isinstance(k, str) or not KEY.match(k):
            raise HTTPException(422, 'invalid_field_name')
        if isinstance(v, (dict,)) or (isinstance(v, list) and any(isinstance(x, (dict, list)) for x in v)):
            raise HTTPException(422, 'nested_values_not_supported')
        v = [str(x)[:2000] for x in v][:20] if isinstance(v, list) else ('' if v is None else str(v)[:2000])
        clean[k] = v
    return body, clean


def _server_auth(request, body, sealed):
    """True when the request carries this form's server credential (bearer or HMAC); raises on a wrong one."""
    bearer = request.headers.get('authorization', '')
    stamp, signed = request.headers.get('x-labbily-timestamp', ''), request.headers.get('x-labbily-signature', '')
    if not bearer and not signed:
        return False
    if not sealed:
        raise HTTPException(401, 'invalid_credential')
    from .service_oauth import unseal
    secret = unseal(sealed)
    if bearer:
        return hmac.compare_digest(bearer.encode(), ('Bearer ' + secret).encode()) or _deny()
    if not stamp.isdigit() or abs(time.time() - int(stamp)) > SIGNATURE_WINDOW:
        raise HTTPException(401, 'signature_expired')
    expected = 'v1=' + hmac.new(secret.encode(), stamp.encode() + b'.' + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signed.encode(), expected.encode()) or _deny()


def _deny():
    raise HTTPException(401, 'invalid_credential')


def _dedup(request, form_id, payload):
    explicit = request.headers.get('idempotency-key', '') or str(payload.get('_id', ''))
    if explicit:
        if not re.fullmatch(r'[A-Za-z0-9_.:-]{8,100}', explicit):
            raise HTTPException(422, 'invalid_idempotency_key')
        return 'k:' + digest(form_id + ':' + explicit)
    # Repeated delivery of the same payload (webhook retries, double submit) is one submission.
    return 'p:' + digest(form_id + ':' + json.dumps(payload, sort_keys=True, ensure_ascii=False))


@router.options('/api/public/lead-forms/{key}')
def preflight(key: str, request: Request):
    origin = request.headers.get('origin', '')
    with transaction() as db:
        f = one(db, "SELECT f.config,f.status FROM lead_forms f JOIN tenants t ON t.id=f.tenant_id WHERE f.ingest_key=? AND t.status!='suspended'", (key,))
    if not f or f['status'] == 'paused' or origin not in LeadFormConfig.model_validate(json.loads(f['config'])).settings.origins:
        return Response(status_code=404)
    return _cors(Response(status_code=204), origin)


@router.post('/api/public/lead-forms/{key}')
async def ingest(key: str, request: Request):
    origin = request.headers.get('origin', '')
    html = 'text/html' in request.headers.get('accept', '') and 'application/json' not in request.headers.get('content-type', '')
    try:
        body, payload = await _payload(request)
        status, code = _ingest(key, request, origin, body, payload)
    except HTTPException as exc:
        code = exc.detail if isinstance(exc.detail, str) else 'rejected'
        return _reply(exc.status_code, code, origin if exc.status_code not in (401, 404) else '', html)
    return _reply(status, code, origin, html)


def _ingest(key, request, origin, body, payload):
    with transaction() as db:
        f = one(db, "SELECT f.* FROM lead_forms f JOIN tenants t ON t.id=f.tenant_id WHERE f.ingest_key=? AND t.status!='suspended'", (key,))
        if not f or f['status'] == 'paused':
            raise HTTPException(404, 'form_unavailable')
        draft = _config(f)
        server = _server_auth(request, body, f['secret_ciphertext'])
        if not server:
            live = draft if f['status'] == 'draft' else LeadFormConfig.model_validate(json.loads(one(db, 'SELECT config FROM lead_form_versions WHERE form_id=? AND version=?', (f['id'], f['version']))['config']))
            if live.settings.signed_only or not origin:
                raise HTTPException(401, 'credential_required')
            if origin not in live.settings.origins:
                raise HTTPException(403, 'origin_not_allowed')
        limit(db, 'lead-form:' + f['id'] + ':' + _client(request), 30, 600)
        limit(db, 'lead-form:' + f['id'], 3000, 3600)
        if payload.pop(HONEYPOT, ''):
            return 202, 'accepted'     # a bot filled the hidden field: no error that teaches it what to change
        payload.pop('_id', None)
        stamp = int(time.time())
        if f['status'] == 'draft':
            # Sample capture: field names and values for the wizard only. No contact, no workflow, no counters.
            db.execute('UPDATE lead_forms SET sample=?,sample_at=?,updated_at=? WHERE id=? AND tenant_id=?',
                       (json.dumps(payload, ensure_ascii=False), stamp, stamp, f['id'], f['tenant_id']))
            return 202, 'sample_received'
        config = LeadFormConfig.model_validate(json.loads(one(db, 'SELECT config FROM lead_form_versions WHERE form_id=? AND version=?', (f['id'], f['version']))['config']))
        dedup = _dedup(request, f['id'], payload)
        claimed = db.execute('INSERT INTO lead_form_submissions(id,tenant_id,form_id,version,dedup_key,outcome,via,created_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(form_id,dedup_key) DO NOTHING',
                             (sub := uid(), f['tenant_id'], f['id'], f['version'], dedup, 'unchanged', 'server' if server else 'browser', stamp)).rowcount
        if not claimed:
            return 200, 'duplicate'
        values, error = transform(config, payload, catalogue(db, f['tenant_id']))
        if error:
            # The claim stays, as a rejected row: a retry of the same bad payload is answered the same way.
            db.execute("UPDATE lead_form_submissions SET outcome='rejected',error=? WHERE id=?", (error, sub))
            db.execute('UPDATE lead_forms SET last_error=?,last_received_at=? WHERE id=? AND tenant_id=?', (error, stamp, f['id'], f['tenant_id']))
            return 422, error      # returned, not raised: the rejection is committed
        contact, outcome = _apply(db, f, config, values)
        db.execute('UPDATE lead_form_submissions SET outcome=?,contact_id=? WHERE id=?', (outcome, contact, sub))
        db.execute("UPDATE lead_forms SET submissions=submissions+1,last_received_at=?,last_error='' WHERE id=? AND tenant_id=?", (stamp, f['id'], f['tenant_id']))
    return 201, 'accepted'


def _apply(db, f, config, values):
    """Create the contact or update an existing one under the form's policy. Workflows start only for a new contact."""
    from .tags import canonical, split
    from .workspace_controls import store_values
    tenant, settings = f['tenant_id'], config.settings
    tags = ', '.join(split(settings.tags) + split(values.get('tags', '')))
    ident = uid()
    created = db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,marketing_consent,created_at) VALUES(?,?,?,?,?,0,?) ON CONFLICT(tenant_id,phone) DO NOTHING',
                         (ident, tenant, values.get('name', '') or values['phone'], values['phone'], canonical(db, tenant, tags), now())).rowcount == 1
    if created:
        db.execute('INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,?,?,1,0) ON CONFLICT(contact_id) DO NOTHING',
                   (ident, values.get('stage', 'new'), values.get('email', '')))
        if values['custom']:
            store_values(db, tenant, ident, values['custom'])
        from .flow_runtime import on_contact_created
        on_contact_created(db, tenant, ident, 'lead_form')
        return ident, 'created'
    existing = one(db, 'SELECT id,name,phone,tags FROM contacts WHERE tenant_id=? AND phone=?', (tenant, values['phone']))
    ident = existing['id']
    if settings.existing == 'skip':
        return ident, 'unchanged'
    overwrite = settings.existing == 'overwrite'
    changed = False
    name = values.get('name', '')
    if name and (overwrite or existing['name'] in ('', existing['phone'])) and name != existing['name']:
        db.execute('UPDATE contacts SET name=? WHERE id=? AND tenant_id=?', (name, ident, tenant))
        changed = True
    merged = canonical(db, tenant, ', '.join(split(existing['tags']) + split(tags)))
    if merged != existing['tags']:
        db.execute('UPDATE contacts SET tags=? WHERE id=? AND tenant_id=?', (merged, ident, tenant))
        changed = True
    profile = one(db, 'SELECT stage,email FROM contact_profiles WHERE contact_id=?', (ident,))
    if not profile:
        db.execute('INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,?,?,1,0) ON CONFLICT(contact_id) DO NOTHING',
                   (ident, values.get('stage', 'new'), values.get('email', '')))
        changed = True
    else:
        update = {}
        if values.get('email') and (overwrite or not profile['email']) and values['email'] != profile['email']:
            update['email'] = values['email']
        if values.get('stage') and overwrite and values['stage'] != profile['stage']:
            update['stage'] = values['stage']
        if update:
            db.execute('UPDATE contact_profiles SET ' + ','.join(k + '=?' for k in update) + ',revision=revision+1 WHERE contact_id=?', (*update.values(), ident))
            changed = True
    if values['custom']:
        current = {r['field_id']: r['value'] for r in rows(db, 'SELECT field_id,value FROM contact_field_values WHERE contact_id=?', (ident,))}
        wanted = {k: v for k, v in values['custom'].items() if overwrite or not current.get(k)}
        if wanted and store_values(db, tenant, ident, wanted):
            changed = True
    return ident, 'updated' if changed else 'unchanged'
