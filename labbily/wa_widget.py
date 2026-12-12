"""P9-R7: WhatsApp website widget (separate from the CH-08 webchat).

Admins build a floating WhatsApp button with one or more destinations (a connected WhatsApp channel or any E.164
number), per-language texts and appearance, and copy an async embed that carries only the public key. A visitor
chooses a button, leaves a phone number with consent, and is sent to wa.me with the opening message. The number is
matched to the CRM contact (or creates one), the page path is recorded, and daily counters feed the analytics.
A wa.me redirect is not a sent message or a conversion; the counters say "redirected", nothing more.
"""
import json
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Literal
from urllib.parse import parse_qsl, quote, urlencode, urlsplit, urlunsplit
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from .db import audit, now, one, rows, transaction, uid
from .main import phone as e164, user
from .security import digest, limit, permit
from .service_api import get, router
from .webchat import _origins

MAX_BUTTONS = 5
COLOR = re.compile(r'^#[0-9a-fA-F]{6}$')
EVENTS = ('impression', 'open', 'click')
# Query keys that may carry a session, a credential or personal data never reach the opening message.
SECRET_KEY = re.compile(r'(token|session|sess|sid|auth|key|secret|pass|pwd|code|otp|jwt|sig|email|mail|phone|tel|nonce|state|ticket|access|refresh)', re.I)


class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


class Texts(Strict):
    title: str = Field(default='', max_length=60)
    subtitle: str = Field(default='', max_length=140)
    cta: str = Field(default='', max_length=40)
    phone_label: str = Field(default='', max_length=60)
    consent: str = Field(default='', max_length=300)
    submit: str = Field(default='', max_length=40)


class Button(Strict):
    id: str = Field(pattern=r'^[a-z0-9_-]{1,24}$')
    label: dict[Literal['ar', 'en'], str] = Field(default_factory=dict)
    number: str = Field(max_length=24)
    account_id: str = Field(default='', max_length=64)
    message: dict[Literal['ar', 'en'], str] = Field(default_factory=dict)
    icon: Literal['whatsapp', 'sales', 'support', 'chat'] = 'whatsapp'

    @field_validator('label')
    @classmethod
    def _label(cls, v):
        if any(len(x) > 40 for x in v.values()): raise ValueError('label_too_long')
        return {k: x.strip() for k, x in v.items()}

    @field_validator('message')
    @classmethod
    def _message(cls, v):
        if any(len(x) > 500 for x in v.values()): raise ValueError('message_too_long')
        return {k: x.strip() for k, x in v.items()}


class Appearance(Strict):
    color: str = Field(default='#25d366', max_length=7)
    position: Literal['start', 'end'] = 'end'
    size: Literal['sm', 'md', 'lg'] = 'md'
    shape: Literal['circle', 'pill'] = 'circle'
    offset_x: int = Field(default=20, ge=0, le=120)
    offset_y: int = Field(default=20, ge=0, le=200)
    theme: Literal['light', 'dark'] = 'light'


class Behaviour(Strict):
    language: Literal['auto', 'ar', 'en'] = 'auto'
    languages: list[Literal['ar', 'en']] = Field(default_factory=lambda: ['ar', 'en'], min_length=1, max_length=2)
    auto_open_seconds: int = Field(default=0, ge=0, le=120)
    show_on_mobile: bool = True
    # P10-R R6: whether the window asks for the visitor's number. Saved widgets without the key keep asking (required).
    phone: Literal['required', 'optional', 'off'] = 'required'


class Config(Strict):
    buttons: list[Button] = Field(min_length=1, max_length=MAX_BUTTONS)
    appearance: Appearance = Field(default_factory=Appearance)
    behaviour: Behaviour = Field(default_factory=Behaviour)
    texts: dict[Literal['ar', 'en'], Texts] = Field(default_factory=dict)


class Widget(Strict):
    label: str = Field(min_length=1, max_length=80)
    origins: list[str] = Field(min_length=1, max_length=10)
    config: Config
    active: bool = True
    revision: int = Field(default=0, ge=0)


class Event(Strict):
    event: Literal['impression', 'open', 'click']


class Lead(Strict):
    button: str = Field(pattern=r'^[a-z0-9_-]{1,24}$')
    phone: str = Field(default='', max_length=24)   # empty only where the widget makes the number optional or off
    consent: bool = False
    page: str = Field(default='', max_length=8000)   # longer pages are cut below, never refused
    language: Literal['ar', 'en'] = 'ar'


def _validate(db, tenant, data):
    if not COLOR.match(data.config.appearance.color):
        raise HTTPException(422, 'invalid_widget_color')
    ids = [b.id for b in data.config.buttons]
    if len(set(ids)) != len(ids):
        raise HTTPException(422, 'widget_button_duplicate')
    for b in data.config.buttons:
        try:
            b.number = e164(b.number)
        except HTTPException:
            raise HTTPException(422, 'invalid_whatsapp_number') from None
        # A channel destination must be a WhatsApp account of this workspace; the client never picks another tenant's.
        if b.account_id and not one(db, "SELECT id FROM service_accounts WHERE id=? AND tenant_id=? AND channel='whatsapp'", (b.account_id, tenant)):
            raise HTTPException(422, 'widget_channel_not_in_workspace')
    return _origins(data.origins)


def _row(w):
    return {'id': w['id'], 'label': w['label'], 'public_key': w['public_key'], 'origins': json.loads(w['origins']),
            'config': json.loads(w['config']), 'active': bool(w['active']), 'revision': w['revision']}


def _day(offset=0):
    return (datetime.now(timezone.utc) - timedelta(days=offset)).strftime('%Y-%m-%d')


def _count(db, w, event):
    db.execute('''INSERT INTO wa_widget_stats(widget_id,tenant_id,day,event,count) VALUES(?,?,?,?,1)
                  ON CONFLICT(widget_id,day,event) DO UPDATE SET count=wa_widget_stats.count+1''', (w['id'], w['tenant_id'], _day(), event))


def _totals(db, tenant, ids, days):
    if not ids: return {}
    found = rows(db, f"SELECT widget_id,event,SUM(count) n FROM wa_widget_stats WHERE tenant_id=? AND day>=? AND widget_id IN ({','.join('?' * len(ids))}) GROUP BY widget_id,event",
                 (tenant, _day(days - 1), *ids))
    out = {}
    for r in found: out.setdefault(r['widget_id'], {})[r['event']] = int(r['n'])
    return out


@router.get('/api/v2/wa-widgets')
def widgets(u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        found = rows(db, 'SELECT * FROM wa_widgets WHERE tenant_id=? ORDER BY created_at,id', (u['tenant_id'],))
        channels = rows(db, "SELECT id,label FROM service_accounts WHERE tenant_id=? AND channel='whatsapp' ORDER BY label,id", (u['tenant_id'],))
        totals = _totals(db, u['tenant_id'], [w['id'] for w in found], 30)
    return {'widgets': [_row(w) | {'stats': totals.get(w['id'], {})} for w in found], 'channels': channels}


@router.get('/api/v2/wa-widgets/{ident}/stats')
def widget_stats(ident: str, days: int = 30, u=Depends(user)):
    permit(u, 'settings')
    days = min(max(days, 1), 90)
    with transaction() as db:
        get(db, 'wa_widgets', ident, u)
        found = rows(db, 'SELECT day,event,count FROM wa_widget_stats WHERE widget_id=? AND tenant_id=? AND day>=? ORDER BY day', (ident, u['tenant_id'], _day(days - 1)))
        leads = rows(db, '''SELECT l.created_at,l.button_id,l.page_path,l.language,l.created_contact,c.id contact_id,c.name FROM wa_widget_leads l
                            LEFT JOIN contacts c ON c.id=l.contact_id AND c.tenant_id=l.tenant_id WHERE l.widget_id=? AND l.tenant_id=? ORDER BY l.created_at DESC LIMIT 20''',
                        (ident, u['tenant_id']))
    totals = {}
    for r in found: totals[r['event']] = totals.get(r['event'], 0) + int(r['count'])
    return {'days': days, 'daily': found, 'totals': totals, 'leads': leads}


@router.post('/api/v2/wa-widgets', status_code=201)
def create_widget(data: Widget, u=Depends(user)):
    permit(u, 'settings')
    ident, key, stamp = uid(), 'lbwa_' + secrets.token_urlsafe(18), int(time.time())
    with transaction() as db:
        origins = _validate(db, u['tenant_id'], data)
        if (one(db, 'SELECT COUNT(*) n FROM wa_widgets WHERE tenant_id=?', (u['tenant_id'],)) or {}).get('n', 0) >= 20:
            raise HTTPException(422, 'widget_limit_reached')
        db.execute('INSERT INTO wa_widgets(id,tenant_id,public_key,label,config,origins,active,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?)',
                   (ident, u['tenant_id'], key, data.label, data.config.model_dump_json(), json.dumps(origins), int(data.active), stamp, stamp))
        audit(db, u, 'wa_widget.created', ident)
    return {'id': ident, 'public_key': key, 'revision': 1}


@router.put('/api/v2/wa-widgets/{ident}')
def update_widget(ident: str, data: Widget, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        w = get(db, 'wa_widgets', ident, u, True)
        if w['revision'] != data.revision:
            raise HTTPException(409, 'widget_changed_reload')
        origins = _validate(db, u['tenant_id'], data)
        db.execute('UPDATE wa_widgets SET label=?,config=?,origins=?,active=?,revision=revision+1,updated_at=? WHERE id=? AND tenant_id=?',
                   (data.label, data.config.model_dump_json(), json.dumps(origins), int(data.active), int(time.time()), ident, u['tenant_id']))
        audit(db, u, 'wa_widget.updated', ident)
    return {'ok': True, 'revision': w['revision'] + 1}


@router.delete('/api/v2/wa-widgets/{ident}')
def delete_widget(ident: str, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        get(db, 'wa_widgets', ident, u, True)
        for table in ('wa_widget_leads', 'wa_widget_stats'):
            db.execute(f'DELETE FROM {table} WHERE widget_id=? AND tenant_id=?', (ident, u['tenant_id']))
        db.execute('DELETE FROM wa_widgets WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
        audit(db, u, 'wa_widget.deleted', ident)
    return {'ok': True}


# Public surface: no cookies, no tenant id from the client. The key selects the widget; the Origin must be allowed.

def _public(request, key, db):
    w = one(db, "SELECT w.* FROM wa_widgets w JOIN tenants t ON t.id=w.tenant_id WHERE w.public_key=? AND t.status!='suspended'", (key,))
    origin = request.headers.get('origin', '')
    if not w or not w['active'] or origin not in json.loads(w['origins']):
        raise HTTPException(404, 'widget_unavailable')
    return w, origin


def _reply(data, origin, status=200):
    response = JSONResponse(data, status)
    response.headers['Access-Control-Allow-Origin'] = origin
    response.headers['Vary'] = 'Origin'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST'
    response.headers['Access-Control-Max-Age'] = '600'
    response.headers['Cache-Control'] = 'no-store'
    return response


def _client(request):
    return digest(request.client.host if request.client else '')[:24]


def public_config_payload(config):
    """What a visitor's browser receives: texts, appearance and button labels. Destination numbers stay on the server."""
    c = config if isinstance(config, dict) else json.loads(config)
    return {'appearance': c.get('appearance', {}), 'behaviour': c.get('behaviour', {}), 'texts': c.get('texts', {}),
            'buttons': [{'id': b['id'], 'label': b.get('label', {}), 'icon': b.get('icon', 'whatsapp')} for b in c.get('buttons', [])]}


def safe_page(page, origin):
    """The page the visitor is on, for {{page_link}}: same site only, no fragment, no credential-looking query keys."""
    try:
        parts = urlsplit(page.strip())
        site = 'https://' + (parts.hostname or '') + (':%d' % parts.port if parts.port else '')
    except ValueError:                      # malformed URL or port: no page link rather than an error
        return ''
    if parts.scheme != 'https' or site != origin or parts.username or parts.password:
        return ''
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if not SECRET_KEY.search(k) and '@' not in v]
    return urlunsplit(('https', parts.netloc, parts.path or '/', urlencode(query), ''))


def _path(page):
    # Stored for attribution only; a path that looks like it carries an email or a long token is not kept.
    path = urlsplit(page).path[:300] if page else ''
    # A segment that looks like a token (long, letters and digits mixed, not hyphenated words) is replaced, not the path.
    token = lambda seg: len(seg) >= 24 and '-' not in seg and re.search(r'\d', seg) and re.search(r'[A-Za-z]', seg)
    return '' if '@' in path else '/'.join('…' if token(seg) else seg for seg in path.split('/'))


def wa_link(number, message, page):
    text = message.replace('{{page_link}}', page).strip()
    return 'https://wa.me/' + number.lstrip('+') + ('?text=' + quote(text, safe='') if text else '')


@router.options('/api/public/wa-widget/{key}/{path:path}')
def preflight(key: str, path: str, request: Request):
    with transaction() as db:
        try:
            _, origin = _public(request, key, db)
        except HTTPException:
            return Response(status_code=404)
    response = _reply({}, origin)
    response.status_code = 204
    response.body = b''
    response.headers['content-length'] = '0'
    return response


@router.get('/api/public/wa-widget/{key}/config')
def public_config(key: str, request: Request):
    with transaction() as db:
        w, origin = _public(request, key, db)
        limit(db, 'wa-widget-config:' + w['id'] + ':' + _client(request), 600, 3600)   # visitors can share one NAT address
    return _reply(public_config_payload(w['config']), origin)


@router.post('/api/public/wa-widget/{key}/events', status_code=202)
def public_event(key: str, data: Event, request: Request):
    with transaction() as db:
        w, origin = _public(request, key, db)
        # Bounded per address and per widget so a script cannot inflate the counters.
        limit(db, 'wa-widget-event:' + w['id'] + ':' + _client(request), 300, 3600)
        limit(db, 'wa-widget-event:' + w['id'], 20000, 3600)
        _count(db, w, data.event)
    return _reply({'ok': True}, origin, 202)


@router.post('/api/public/wa-widget/{key}/leads', status_code=201)
def public_lead(key: str, data: Lead, request: Request):
    number = ''
    if data.phone.strip():
        if not data.consent:
            raise HTTPException(422, 'consent_required')
        try:
            number = e164(data.phone)
        except HTTPException:
            raise HTTPException(422, 'phone_invalid') from None
    with transaction() as db:
        w, origin = _public(request, key, db)
        limit(db, 'wa-widget-lead:' + w['id'] + ':' + _client(request), 6, 600)
        limit(db, 'wa-widget-lead:' + w['id'], 600, 3600)
        config = json.loads(w['config'])
        button = next((b for b in config['buttons'] if b['id'] == data.button), None)
        if not button:
            raise HTTPException(404, 'widget_button_unknown')
        policy = config.get('behaviour', {}).get('phone', 'required')
        if policy == 'required' and not number:
            raise HTTPException(422, 'phone_required')
        if policy == 'off' and number:
            raise HTTPException(422, 'phone_not_collected')     # the window never asked, so nothing is stored
        page = safe_page(data.page[:2000], origin)
        message = button.get('message', {}).get(data.language) or next(iter(button.get('message', {}).values()), '')
        if not number:
            # No number: the visitor is only sent to WhatsApp. No contact and no lead row.
            _count(db, w, 'redirect')
            return _reply({'url': wa_link(button['number'], message, page)}, origin, 201)
        # CRM: one contact per normalized number in the workspace. Not verified, and not marketing consent.
        contact_id = uid()
        created = db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,marketing_consent,consent_source,created_at) VALUES(?,?,?,?,?,0,'',?) ON CONFLICT(tenant_id,phone) DO NOTHING",
                             (contact_id, w['tenant_id'], number, number, 'whatsapp-widget', now())).rowcount == 1
        if not created:
            contact_id = one(db, 'SELECT id FROM contacts WHERE tenant_id=? AND phone=?', (w['tenant_id'], number))['id']
        stamp = int(time.time())
        db.execute('INSERT INTO wa_widget_leads(id,tenant_id,widget_id,contact_id,button_id,page_path,language,created_contact,consented_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
                   (uid(), w['tenant_id'], w['id'], contact_id, button['id'], _path(page), data.language, int(created), stamp, stamp))
        _count(db, w, 'phone')
        if created: _count(db, w, 'contact')
        if created:
            from .report_facts import contact_event
            contact_event(db, w['tenant_id'], contact_id, 'created', 'new', source='wa_widget', event_id='created:' + contact_id)
        _count(db, w, 'redirect')
    return _reply({'url': wa_link(button['number'], message, page)}, origin, 201)
