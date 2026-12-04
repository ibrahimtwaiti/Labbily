"""CH-08: website chat widget.

Admins create a widget (allowed domains, greeting, colour, offline notice, optional WhatsApp link) and copy an
install snippet that carries only the public widget key. A visitor session is an anonymous identity on the widget's
service account; its bearer token is shown once to the browser and stored hashed. Messages enter through the same
event pipeline as Meta channels, so routing, workflows, agents, webhooks and the inbox all apply unchanged.
"""
import hashlib
import json
import re
import secrets
import time
from typing import Literal
from urllib.parse import urlsplit
from fastapi import Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import Field
from . import service
from .agent_api import Input
from .db import audit, now, one, rows, transaction, uid
from .main import user
from .security import digest, limit, permit
from .service_api import get, router

MAX_ORIGINS = 10
COLOR = re.compile(r'^#[0-9a-fA-F]{6}$')


class Widget(Input):
    label: str = Field(min_length=1, max_length=80)
    origins: list[str] = Field(min_length=1, max_length=MAX_ORIGINS)
    greeting: str = Field(default='', max_length=300)
    offline_message: str = Field(default='', max_length=300)
    color: str = Field(default='#1f3fbf', max_length=7)
    position: Literal['start', 'end'] = 'end'
    language: Literal['auto', 'ar', 'en'] = 'auto'
    whatsapp_number: str = Field(default='', max_length=20)
    active: bool = True
    revision: int = Field(default=0, ge=0)


class VisitorMessage(Input):
    text: str = Field(min_length=1, max_length=2000)


def _origins(values):
    clean = []
    for value in values:
        parts = urlsplit(value.strip())
        if parts.scheme != 'https' or not parts.hostname or parts.path not in ('', '/') or parts.query or parts.username or parts.password:
            raise HTTPException(422, 'widget_origin_must_be_https_site')
        clean.append('https://' + parts.hostname.lower() + (':%d' % parts.port if parts.port else ''))
    return sorted(set(clean))


def _validate(data):
    if not COLOR.match(data.color):
        raise HTTPException(422, 'invalid_widget_color')
    number = re.sub(r'\D', '', data.whatsapp_number)
    if data.whatsapp_number and not 8 <= len(number) <= 15:
        raise HTTPException(422, 'invalid_whatsapp_number')
    return _origins(data.origins), number


def _row(w):
    return {k: w[k] for k in ('id', 'account_id', 'public_key', 'greeting', 'offline_message', 'color', 'position', 'language', 'whatsapp_number', 'revision')} | {
        'origins': json.loads(w['origins']), 'active': bool(w['active']), 'label': w.get('label', '')}


@router.get('/api/v2/webchat-widgets')
def widgets(u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        found = rows(db, 'SELECT w.*,a.label FROM webchat_widgets w JOIN service_accounts a ON a.id=w.account_id WHERE w.tenant_id=? ORDER BY w.created_at,w.id', (u['tenant_id'],))
    return [_row(w) for w in found]


@router.post('/api/v2/webchat-widgets', status_code=201)
def create_widget(data: Widget, u=Depends(user)):
    permit(u, 'settings')
    origins, number = _validate(data)
    key, account, ident = 'lbw_' + secrets.token_urlsafe(18), uid(), uid()
    with transaction() as db:
        from .entitlements import capacity
        capacity(db, u['tenant_id'], 'channel', 'webchat')         # a widget counts as one channel on the plan
        db.execute("INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,'webchat',?,?,'web','verified',?)",
                   (account, u['tenant_id'], key, data.label.strip(), now()))
        db.execute("""INSERT INTO webchat_widgets(id,tenant_id,account_id,public_key,origins,greeting,offline_message,color,position,language,whatsapp_number,active,created_at)
                      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""", (ident, u['tenant_id'], account, key, json.dumps(origins), data.greeting.strip(), data.offline_message.strip(),
                                                         data.color, data.position, data.language, number, int(data.active), int(time.time())))
        audit(db, u, 'webchat.widget.created', ident)
    return {'id': ident, 'public_key': key, 'account_id': account}


@router.put('/api/v2/webchat-widgets/{ident}')
def update_widget(ident: str, data: Widget, u=Depends(user)):
    permit(u, 'settings')
    origins, number = _validate(data)
    with transaction() as db:
        w = get(db, 'webchat_widgets', ident, u, True)
        if w['revision'] != data.revision:
            raise HTTPException(409, 'widget_changed_reload')
        db.execute("""UPDATE webchat_widgets SET origins=?,greeting=?,offline_message=?,color=?,position=?,language=?,whatsapp_number=?,active=?,revision=revision+1 WHERE id=?""",
                   (json.dumps(origins), data.greeting.strip(), data.offline_message.strip(), data.color, data.position, data.language, number, int(data.active), ident))
        db.execute('UPDATE service_accounts SET label=? WHERE id=?', (data.label.strip(), w['account_id']))
        audit(db, u, 'webchat.widget.updated', ident)
    return {'ok': True}


# Public surface. No cookies are read; the widget key selects the widget and the Origin must be on its allowlist.

def _public(request, key, db):
    w = one(db, """SELECT w.*,a.state FROM webchat_widgets w JOIN service_accounts a ON a.id=w.account_id JOIN tenants t ON t.id=w.tenant_id
                   WHERE w.public_key=? AND t.status!='suspended'""", (key,))
    origin = request.headers.get('origin', '')
    if not w or not w['active'] or w['state'] != 'verified' or origin not in json.loads(w['origins']):
        raise HTTPException(404, 'widget_unavailable')
    return w, origin


def _cors(response, origin):
    response.headers['Access-Control-Allow-Origin'] = origin
    response.headers['Vary'] = 'Origin'
    response.headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST'
    response.headers['Access-Control-Max-Age'] = '600'
    return response


def _reply(data, origin, status=200):
    return _cors(JSONResponse(data, status), origin)


def _client(request):
    # Same source as every other per-address limit: the server resolves trusted proxy headers, a caller cannot rotate it.
    return digest(request.client.host if request.client else '')[:24]


def _visitor(db, w, authorization):
    token = (authorization or '').removeprefix('Bearer ').strip()
    v = token and one(db, 'SELECT * FROM webchat_visitors WHERE token_hash=? AND widget_id=?', (hashlib.sha256(token.encode()).hexdigest(), w['id']))
    if not v:
        raise HTTPException(401, 'visitor_session_required')
    db.execute('UPDATE webchat_visitors SET last_seen=? WHERE id=?', (int(time.time()), v['id']))
    return v


@router.options('/api/public/webchat/{key}/{path:path}')
def preflight(key: str, path: str, request: Request):
    with transaction() as db:
        try:
            _, origin = _public(request, key, db)
        except HTTPException:
            return Response(status_code=404)
    return _cors(Response(status_code=204), origin)


@router.get('/api/public/webchat/{key}/config')
def public_config(key: str, request: Request):
    with transaction() as db:
        w, origin = _public(request, key, db)
        cfg = service.settings(db, w['tenant_id'])
    online = service.business_seconds(int(time.time()) - 1, int(time.time()), cfg) > 0
    return _reply({'greeting': w['greeting'], 'offline_message': w['offline_message'], 'color': w['color'], 'position': w['position'],
                   'language': w['language'], 'whatsapp_number': w['whatsapp_number'], 'online': online}, origin)


@router.post('/api/public/webchat/{key}/sessions')
def public_session(key: str, request: Request):
    with transaction() as db:
        w, origin = _public(request, key, db)
        # Anti-abuse: bounded new sessions per client address and per widget.
        limit(db, 'webchat-session:' + w['id'] + ':' + _client(request), 10, 3600)
        limit(db, 'webchat-session:' + w['id'], 600, 3600)
        token, visitor = secrets.token_urlsafe(32), uid()
        db.execute('INSERT INTO webchat_visitors(id,tenant_id,widget_id,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?)',
                   (visitor, w['tenant_id'], w['id'], hashlib.sha256(token.encode()).hexdigest(), int(time.time()), int(time.time())))
    return _reply({'token': token}, origin, 201)


@router.post('/api/public/webchat/{key}/messages')
def public_send(key: str, data: VisitorMessage, request: Request, authorization: str = Header(default='')):
    with transaction() as db:
        w, origin = _public(request, key, db)
        v = _visitor(db, w, authorization)
        limit(db, 'webchat-message:' + v['id'], 20, 60)
        limit(db, 'webchat-message:' + w['id'], 2000, 3600)
    mid = 'wc_' + uid()
    service.persist_events('webchat', {'widget': key, 'visitor': v['id'], 'id': mid, 'at': int(time.time()), 'text': data.text.strip()})
    return _reply({'id': mid}, origin, 202)


@router.get('/api/public/webchat/{key}/messages')
def public_messages(key: str, request: Request, after: int = 0, authorization: str = Header(default='')):
    """The visitor's own conversation only: customer messages and replies, never internal notes or other visitors.
    Timestamps have one-second resolution, so `after` is inclusive and the widget drops ids it already shows."""
    with transaction() as db:
        w, origin = _public(request, key, db)
        v = _visitor(db, w, authorization)
        limit(db, 'webchat-poll:' + v['id'], 60, 60)
        # A visitor message is identified by the id the widget received when sending it.
        found = rows(db, """SELECT CASE WHEN m.direction='in' THEN COALESCE(m.provider_id,m.id) ELSE m.id END AS id,m.direction,m.body,m.created_at FROM service_messages m
                           JOIN service_tickets t ON t.id=m.ticket_id JOIN service_identities i ON i.id=t.identity_id
                           WHERE i.account_id=? AND i.provider_user_id=? AND m.tenant_id=? AND m.direction IN ('in','out')
                           AND m.status NOT IN ('blocked','failed','dead') AND m.created_at>=?
                           ORDER BY m.created_at,CASE m.direction WHEN 'in' THEN 0 ELSE 1 END,m.id LIMIT 100""",
                         (w['account_id'], v['id'], w['tenant_id'], max(0, after)))
    return _reply({'messages': [{'id': m['id'], 'from': 'visitor' if m['direction'] == 'in' else 'team', 'text': m['body'], 'at': m['created_at']} for m in found]}, origin)
