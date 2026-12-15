"""R11: Google Calendar for an organization and its members (Calendar API v3, server-side OAuth 2.0).

Roles and consent
- An organization admin turns the application on or off for that organization only. Turning it on authorizes
  nobody's Google account; turning it off stops every job and keeps tasks and Google events.
- Each member connects their own calendar. Nobody connects, reads or writes another member's calendar; an admin
  sees a member's safe status only (connected or not, last sync, error class).
- The OAuth state is single-use, expires after 10 minutes and is bound to the session, member and organization;
  PKCE (S256) protects the code. Tokens are stored encrypted with the existing token key and never leave the server.

Sync (bounded and opt-in)
- Export: only tasks their assignee switched on, to that assignee's own calendar. Title and time by default; the
  description only when the member chose to share details. No attendees, no invitations.
- Import: only when the member switched it on; events from 30 days back to 90 days ahead of the first sync, then
  incremental changes with the stored sync token. Imported events become tasks visible to that member only.
  Recurring series are not flattened into tasks: they are recorded as read-only and counted.
- The durable worker does the network work; saving a task never waits for Google.
"""
import base64
import hashlib
import html
import json
import os
import random
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlencode

import httpx
from fastapi import Depends, HTTPException, Request
from fastapi.responses import HTMLResponse
from zoneinfo import ZoneInfo

from .db import audit, now, one, postgres, rows, transaction, uid
from .main import user
from .runtime_configuration import value as configured_value
from .security import digest, permit
from .service_api import router

APP = 'google_calendar'
AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
TOKEN_URL = 'https://oauth2.googleapis.com/token'
REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo'
API = 'https://www.googleapis.com/calendar/v3'
EVENTS_SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned'
SCOPES = ('openid', 'email', EVENTS_SCOPE)
STATE_SECONDS = 600
IMPORT_BACK_DAYS, IMPORT_AHEAD_DAYS = 30, 90
PAGES_PER_TICK = 5
MAX_ATTEMPTS = 8
LEASE_SECONDS = 120
SYNC_NOW_SECONDS = 60
CALLBACK_PATH = '/api/v2/oauth/google-calendar/callback'
INBOX_ROLES = {'admin', 'supervisor', 'sales'}
# Tests replace the transport with httpx.MockTransport; production uses the default network transport.
TRANSPORT = None


class GoogleError(Exception):
    def __init__(self, status, reason='', retry_after=0):
        super().__init__(f'{status}:{reason}')
        self.status, self.reason, self.retry_after = status, reason, retry_after


def cadence():
    try:
        return min(3600, max(300, int(os.getenv('LABBILY_CALENDAR_SYNC_SECONDS', '600'))))
    except ValueError:
        return 600


# ---- configuration -------------------------------------------------------------------------------------------
def client_config():
    client_id, secret = configured_value('GOOGLE_CALENDAR_CLIENT_ID'), configured_value('GOOGLE_CALENDAR_CLIENT_SECRET')
    origin = configured_value('LABBILY_OAUTH_ORIGIN', os.getenv('LABBILY_ORIGIN', '')).rstrip('/')
    key = os.getenv('LABBILY_TOKEN_ENCRYPTION_KEY', '')
    return {'client_id': client_id, 'secret': secret, 'origin': origin, 'key': key}


def platform_state():
    """'available' only when the platform can really run the OAuth flow; otherwise the missing piece (no secrets)."""
    c = client_config()
    if not c['client_id'] or not c['secret']:
        return 'credentials_missing'
    if not c['key']:
        return 'encryption_missing'
    # A stable HTTPS origin; a loopback origin only outside production (local and disposable test servers).
    loopback = re.match(r'^http://(127\.0\.0\.1|localhost)(:\d+)?$', c['origin']) and os.getenv('LABBILY_ENV', '') != 'production'
    if not c['origin'].startswith('https://') and not loopback:
        return 'callback_origin_missing'
    return 'available'


def redirect_uri():
    return client_config()['origin'] + CALLBACK_PATH


def cipher():
    from .service_oauth import cipher as shared
    return shared()


def seal(data):
    return cipher().encrypt(json.dumps(data).encode()).decode()


def unseal(value):
    from cryptography.fernet import InvalidToken
    try:
        return json.loads(cipher().decrypt(value.encode()).decode())
    except (InvalidToken, ValueError, UnicodeError):
        raise GoogleError(0, 'credential_unreadable')


def session_digest(request):
    return digest(request.cookies.get('labbily_session', request.cookies.get('wasla_session', '')))


def enabled(db, tenant_id):
    row = one(db, 'SELECT enabled FROM tenant_apps WHERE tenant_id=? AND app=?', (tenant_id, APP))
    return bool(row and row['enabled'])


def member(u):
    if not u.get('tenant_id'):
        raise HTTPException(403, 'organization_member_required')


def admin(u):
    member(u)
    if u['role'] != 'admin':
        raise HTTPException(403, 'organization_admin_required')


def mask(address):
    name, _, domain = (address or '').partition('@')
    if not domain:
        return ''
    return (name[:1] + '•••' + name[-1:] if len(name) > 2 else name[:1] + '•••') + '@' + domain


# ---- HTTP to Google ------------------------------------------------------------------------------------------
def http():
    return httpx.Client(timeout=15, transport=TRANSPORT, follow_redirects=False)


def _raise(response):
    if response.status_code < 400:
        return
    reason = ''
    try:
        body = response.json()
        err = body.get('error')
        if isinstance(err, dict):
            reason = ((err.get('errors') or [{}])[0].get('reason') or err.get('status') or '')
        elif isinstance(err, str):
            reason = err
    except ValueError:
        pass
    try:
        retry = int(response.headers.get('Retry-After', '0'))
    except ValueError:
        retry = 0
    raise GoogleError(response.status_code, str(reason)[:60], retry)


def token_request(data):
    c = client_config()
    with http() as client:
        response = client.post(TOKEN_URL, data={**data, 'client_id': c['client_id'], 'client_secret': c['secret']})
    _raise(response)
    return response.json()


class Session:
    """Authorized calls for one connection; refreshes the access token once on 401."""

    def __init__(self, connection):
        self.connection = connection
        self.secret = unseal(connection['ciphertext'])
        self.changed = False

    def access(self, force=False):
        if not force and self.secret.get('access_token') and self.secret.get('access_expires', 0) > time.time() + 60:
            return self.secret['access_token']
        try:
            fresh = token_request({'grant_type': 'refresh_token', 'refresh_token': self.secret['refresh_token']})
        except GoogleError as error:
            if error.status in (400, 401) and error.reason in ('invalid_grant', 'unauthorized_client', 'invalid_client'):
                raise GoogleError(401, 'reauthorize')
            raise
        self.secret.update(access_token=fresh['access_token'], access_expires=int(time.time()) + int(fresh.get('expires_in', 3600)))
        self.changed = True
        return self.secret['access_token']

    def call(self, method, path, **kwargs):
        for attempt in (0, 1):
            headers = {**kwargs.pop('headers', {}), 'Authorization': 'Bearer ' + self.access(force=attempt == 1)}
            with http() as client:
                response = client.request(method, API + path, headers=headers, **kwargs)
            if response.status_code == 401 and attempt == 0:
                kwargs['headers'] = {k: v for k, v in headers.items() if k != 'Authorization'}
                continue
            if response.status_code == 401:
                raise GoogleError(401, 'reauthorize')
            _raise(response)
            return response.json() if response.content else {}

    def sealed(self):
        return seal(self.secret)


def calendar_path(connection):
    return '/calendars/' + quote(connection['calendar_id'], safe='')


# ---- application on/off (organization admin) -----------------------------------------------------------------
@router.get('/api/v2/apps')
def apps(u=Depends(user)):
    member(u)
    with transaction() as db:
        on = enabled(db, u['tenant_id'])
        connected = db.execute("SELECT count(*) FROM calendar_connections WHERE tenant_id=? AND status='connected'", (u['tenant_id'],)).fetchone()[0] if u['role'] == 'admin' else None
    return [{'app': APP, 'platform': platform_state(), 'enabled': on, 'can_manage': u['role'] == 'admin', 'connected_members': connected}]


@router.put('/api/v2/apps/google_calendar')
def set_app(data: dict, u=Depends(user)):
    admin(u)
    value = data.get('enabled')
    if not isinstance(value, bool):
        raise HTTPException(422, 'enabled_required')
    if value and platform_state() != 'available':
        raise HTTPException(409, 'google_calendar_not_configured')
    with transaction() as db:
        db.execute('INSERT INTO tenant_apps(tenant_id,app,enabled,updated_by,updated_at) VALUES(?,?,?,?,?) '
                   'ON CONFLICT(tenant_id,app) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at',
                   (u['tenant_id'], APP, int(value), u['id'], int(time.time())))
        audit(db, u, 'app.google_calendar.' + ('enabled' if value else 'disabled'), u['tenant_id'])
    return {'enabled': value}


# ---- connection status ---------------------------------------------------------------------------------------
def status_for(db, tenant_id, user_id, own):
    connection = one(db, 'SELECT * FROM calendar_connections WHERE tenant_id=? AND user_id=?', (tenant_id, user_id))
    body = {'platform': platform_state(), 'enabled': enabled(db, tenant_id), 'connected': bool(connection), 'own': own}
    if not connection:
        return body
    body.update(status=connection['status'], last_sync_at=connection['last_sync_at'], error=connection['last_error'])
    if own:
        pending = db.execute("SELECT count(*) FROM calendar_links WHERE connection_id=? AND state IN ('pending','error')", (connection['id'],)).fetchone()[0]
        series = db.execute("SELECT count(*) FROM calendar_links WHERE connection_id=? AND state='read_only'", (connection['id'],)).fetchone()[0]
        body.update(account=connection['account_hint'], calendar=connection['calendar_name'] or 'primary',
                    import_enabled=bool(connection['import_enabled']), export_default=bool(connection['export_default']),
                    share_details=bool(connection['share_details']), pending=pending, read_only_series=series)
    return body


@router.get('/api/v2/calendar/connection')
def connection_status(user_id: str = '', u=Depends(user)):
    member(u)
    target = user_id or u['id']
    with transaction() as db:
        if target != u['id']:
            # Managers see a member's safe status only: never the account, calendar, preferences or events.
            if u['role'] not in {'admin', 'supervisor'} or not one(db, 'SELECT id FROM users WHERE id=? AND tenant_id=?', (target, u['tenant_id'])):
                raise HTTPException(404, 'record_not_found')
        return status_for(db, u['tenant_id'], target, target == u['id'])


@router.put('/api/v2/calendar/connection')
def connection_preferences(data: dict, u=Depends(user)):
    member(u)
    values = {}
    for key in ('import_enabled', 'export_default', 'share_details'):
        if key in data:
            if not isinstance(data[key], bool):
                raise HTTPException(422, key + '_invalid')
            values[key] = int(data[key])
    if not values:
        raise HTTPException(422, 'preferences_required')
    with transaction() as db:
        connection = one(db, 'SELECT * FROM calendar_connections WHERE tenant_id=? AND user_id=?', (u['tenant_id'], u['id']))
        if not connection:
            raise HTTPException(409, 'calendar_not_connected')
        stamp = int(time.time())
        extra = ', next_sync_at=?' if values.get('import_enabled') and not connection['import_enabled'] else ''
        params = [*values.values(), stamp] + ([stamp] if extra else []) + [connection['id']]
        db.execute('UPDATE calendar_connections SET ' + ','.join(k + '=?' for k in values) + ',updated_at=?' + extra + ' WHERE id=?', params)
        audit(db, u, 'calendar.preferences', connection['id'], ','.join(f'{k}:{v}' for k, v in values.items()))
        return status_for(db, u['tenant_id'], u['id'], True)


@router.post('/api/v2/calendar/connection/sync')
def sync_now(u=Depends(user)):
    member(u)
    clock = int(time.time())
    with transaction() as db:
        connection = one(db, 'SELECT * FROM calendar_connections WHERE tenant_id=? AND user_id=?', (u['tenant_id'], u['id']))
        if not connection:
            raise HTTPException(409, 'calendar_not_connected')
        if not enabled(db, u['tenant_id']):
            raise HTTPException(409, 'google_calendar_disabled')
        if connection['requested_at'] and clock - connection['requested_at'] < SYNC_NOW_SECONDS:
            raise HTTPException(429, 'sync_recently_requested')
        db.execute('UPDATE calendar_connections SET requested_at=?,next_sync_at=?,attempts=0 WHERE id=?', (clock, clock, connection['id']))
        db.execute("UPDATE calendar_links SET next_attempt_at=? WHERE connection_id=? AND state IN ('pending','error') AND attempts<?", (clock, connection['id'], MAX_ATTEMPTS))
        db.execute("UPDATE calendar_links SET state='pending',attempts=0 WHERE connection_id=? AND state='error'", (connection['id'],))
        audit(db, u, 'calendar.sync_requested', connection['id'])
    return {'ok': True}


@router.delete('/api/v2/calendar/connection')
def disconnect(u=Depends(user)):
    member(u)
    with transaction() as db:
        connection = one(db, 'SELECT * FROM calendar_connections WHERE tenant_id=? AND user_id=?', (u['tenant_id'], u['id']))
        if not connection:
            return {'ok': True}
        # The Google grant is per account and client: revoke it only when no other connection still uses it.
        shared = one(db, 'SELECT id FROM calendar_connections WHERE subject_hash=? AND id<>?', (connection['subject_hash'], connection['id']))
        db.execute('DELETE FROM calendar_connections WHERE id=?', (connection['id'],))
        audit(db, u, 'calendar.disconnected', connection['id'], 'kept_grant' if shared else 'revoked')
    if not shared:
        revoke(connection)
    return {'ok': True}


def revoke(connection):
    try:
        secret = unseal(connection['ciphertext'])
        with http() as client:
            client.post(REVOKE_URL, data={'token': secret.get('refresh_token', '')})
    except Exception:
        # Local credentials are already gone; a failed revocation leaves only Google's own grant, which the member
        # can remove in their Google account. Nothing is retried with a deleted credential.
        pass


def forget_member(db, tenant_id, user_id):
    """Deactivation, removal and erasure: drop the member's connection and stop every job that used it."""
    db.execute('DELETE FROM calendar_connections WHERE tenant_id=? AND user_id=?', (tenant_id, user_id))
    db.execute('DELETE FROM calendar_oauth_states WHERE tenant_id=? AND user_id=?', (tenant_id, user_id))


# ---- OAuth ---------------------------------------------------------------------------------------------------
SAFE_RETURN = re.compile(r'^/app/(account|settings|tasks)(\?[A-Za-z0-9=&_.-]{0,120})?$')


@router.post('/api/v2/calendar/oauth/start')
def oauth_start(data: dict, request: Request, u=Depends(user)):
    member(u)
    if platform_state() != 'available':
        raise HTTPException(503, 'google_calendar_not_configured')
    back = str(data.get('return_to', '/app/account'))
    if not SAFE_RETURN.match(back):
        back = '/app/account'
    with transaction() as db:
        if not enabled(db, u['tenant_id']):
            raise HTTPException(409, 'google_calendar_disabled')
        state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
        db.execute('DELETE FROM calendar_oauth_states WHERE expires_at<?', (int(time.time()),))
        db.execute('INSERT INTO calendar_oauth_states(state_hash,tenant_id,user_id,session_hash,verifier,return_to,expires_at) VALUES(?,?,?,?,?,?,?)',
                   (digest(state), u['tenant_id'], u['id'], session_digest(request), cipher().encrypt(verifier.encode()).decode(), back, int(time.time()) + STATE_SECONDS))
        audit(db, u, 'calendar.oauth.started', u['id'])
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    query = {'client_id': client_config()['client_id'], 'redirect_uri': redirect_uri(), 'response_type': 'code',
             'scope': ' '.join(SCOPES), 'state': state, 'access_type': 'offline', 'prompt': 'consent',
             'include_granted_scopes': 'false', 'code_challenge': challenge, 'code_challenge_method': 'S256'}
    return {'authorization_url': AUTH_URL + '?' + urlencode(query)}


@router.get(CALLBACK_PATH)
def oauth_landing():
    # The cross-site redirect carries no SameSite=Strict cookie: finish with a same-origin authenticated POST.
    return HTMLResponse('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="referrer" content="no-referrer">'
                        '<title>Labbily — Google Calendar</title><link rel="stylesheet" href="/static/labbily/brand-typography.css"><link rel="stylesheet" href="/static/loading.css">'
                        '<p class="loading" role="status" id="oauth-status">جارٍ إكمال ربط Google Calendar / Completing Google Calendar connection…</p>'
                        '<a href="/app/account">الحساب / Account</a><script src="/static/calendar-oauth.js" defer></script></html>',
                        headers={'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'})


def consume(db, state, request, u):
    row = one(db, 'SELECT * FROM calendar_oauth_states WHERE state_hash=?', (digest(state),))
    if (not row or row['tenant_id'] != u['tenant_id'] or row['user_id'] != u['id'] or row['session_hash'] != session_digest(request)
            or row['expires_at'] <= int(time.time()) or row['consumed_at']):
        raise HTTPException(403, 'invalid_or_expired_oauth_state')
    if db.execute('UPDATE calendar_oauth_states SET consumed_at=? WHERE state_hash=? AND consumed_at IS NULL', (int(time.time()), digest(state))).rowcount != 1:
        raise HTTPException(403, 'oauth_state_already_used')
    return row


@router.post('/api/v2/oauth/google-calendar/complete')
def oauth_complete(data: dict, request: Request, u=Depends(user)):
    member(u)
    state = str(data.get('state', ''))[:200]
    with transaction() as db:
        row = consume(db, state, request, u)
        if data.get('error'):
            audit(db, u, 'calendar.oauth.denied', u['id'])
            return {'redirect': row['return_to'] + ('&' if '?' in row['return_to'] else '?') + 'calendar=denied'}
        verifier = cipher().decrypt(row['verifier'].encode()).decode()
    code = data.get('code')
    if not isinstance(code, str) or not code or len(code) > 2048:
        raise HTTPException(400, 'authorization_code_missing')
    try:
        tokens = token_request({'grant_type': 'authorization_code', 'code': code, 'redirect_uri': redirect_uri(), 'code_verifier': verifier})
        granted = set(str(tokens.get('scope', '')).split())
        if EVENTS_SCOPE not in granted:
            raise HTTPException(409, 'calendar_permission_not_granted')
        if not tokens.get('refresh_token'):
            raise HTTPException(409, 'offline_access_not_granted')
        with http() as client:
            info = client.get(USERINFO_URL, headers={'Authorization': 'Bearer ' + tokens['access_token']})
        _raise(info)
        profile = info.json()
        subject = str(profile.get('sub', ''))
        if not re.fullmatch(r'[0-9A-Za-z_-]{1,255}', subject):
            raise HTTPException(502, 'google_identity_invalid')
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(502, 'google_authorization_failed')
    secret = {'refresh_token': tokens['refresh_token'], 'access_token': tokens['access_token'],
              'access_expires': int(time.time()) + int(tokens.get('expires_in', 3600))}
    hint = mask(profile.get('email', '')) if profile.get('email_verified') else ''
    clock = int(time.time())
    with transaction() as db:
        # Membership and the organization's switch are checked again after the network round trip.
        if not one(db, 'SELECT id FROM users WHERE id=? AND tenant_id=? AND active=1', (u['id'], u['tenant_id'])) or not enabled(db, u['tenant_id']):
            raise HTTPException(403, 'authorization_changed')
        current = one(db, 'SELECT * FROM calendar_connections WHERE tenant_id=? AND user_id=?', (u['tenant_id'], u['id']))
        if current and current['subject_hash'] != digest(subject):
            raise HTTPException(409, 'different_google_account_disconnect_first')
        if current:
            db.execute("UPDATE calendar_connections SET ciphertext=?,scopes=?,account_hint=?,status='connected',last_error='',attempts=0,next_sync_at=?,updated_at=? WHERE id=?",
                       (seal(secret), ' '.join(sorted(granted)), hint, clock, clock, current['id']))
            ident = current['id']
        else:
            ident = uid()
            db.execute('INSERT INTO calendar_connections(id,tenant_id,user_id,subject_hash,account_hint,calendar_id,ciphertext,scopes,status,next_sync_at,created_at,updated_at) '
                       "VALUES(?,?,?,?,?,'primary',?,?,'connected',?,?,?)",
                       (ident, u['tenant_id'], u['id'], digest(subject), hint, seal(secret), ' '.join(sorted(granted)), clock, clock, clock))
        audit(db, u, 'calendar.connected', ident)
        back = one(db, 'SELECT return_to FROM calendar_oauth_states WHERE state_hash=?', (digest(state),))['return_to']
    return {'redirect': back + ('&' if '?' in back else '?') + 'calendar=connected'}


# ---- task sync switch ----------------------------------------------------------------------------------------
def task_state(db, task, u):
    """What the task drawer shows: whose calendar, whether it can sync, and the current sync state."""
    tenant = task['tenant_id']
    link = one(db, 'SELECT * FROM calendar_links WHERE task_id=?', (task['id'],))
    connection = one(db, 'SELECT id,status FROM calendar_connections WHERE tenant_id=? AND user_id=?', (tenant, task['owner_id']))
    body = {'platform': platform_state(), 'enabled': enabled(db, tenant), 'target_is_me': task['owner_id'] == u['id'],
            'target_connected': bool(connection), 'target_status': (connection or {}).get('status', ''),
            'sync': bool(link and link['op'] == 'upsert' and link['state'] != 'removed'), 'origin': (link or {}).get('origin', ''),
            'state': (link or {}).get('state', ''), 'error': (link or {}).get('last_error', '') if task['owner_id'] == u['id'] else '',
            'link': (link or {}).get('html_link', '') if task['owner_id'] == u['id'] else ''}
    body['can_toggle'] = bool(body['enabled'] and body['platform'] == 'available' and body['target_is_me'] and connection and connection['status'] == 'connected')
    return body


@router.put('/api/v2/tasks/{ident}/calendar')
def task_calendar(ident: str, data: dict, u=Depends(user)):
    member(u)
    permit(u, 'crm')
    if not isinstance(data.get('sync'), bool):
        raise HTTPException(422, 'sync_required')
    with transaction() as db:
        task = one(db, 'SELECT * FROM tasks WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
        if not task or (task.get('visibility') == 'private' and task['owner_id'] != u['id']):
            raise HTTPException(404, 'record_not_found')
        # Only the assignee opts in, with their own connection: nobody writes another member's calendar.
        if task['owner_id'] != u['id']:
            raise HTTPException(403, 'assignee_must_opt_in')
        if not enabled(db, u['tenant_id']):
            raise HTTPException(409, 'google_calendar_disabled')
        connection = one(db, 'SELECT * FROM calendar_connections WHERE tenant_id=? AND user_id=?', (u['tenant_id'], u['id']))
        if not connection or connection['status'] != 'connected':
            raise HTTPException(409, 'calendar_not_connected')
        link = one(db, 'SELECT * FROM calendar_links WHERE task_id=?', (ident,))
        clock = int(time.time())
        if data['sync']:
            details = one(db, 'SELECT duration_minutes FROM task_details WHERE task_id=?', (ident,)) or {}
            if not details.get('duration_minutes'):
                raise HTTPException(422, 'calendar_export_needs_duration')
            if link:
                db.execute("UPDATE calendar_links SET op='upsert',state='pending',version=version+1,attempts=0,next_attempt_at=?,last_error='',updated_at=? WHERE id=?",
                           (clock, clock, link['id']))
            else:
                link_id = uid()
                db.execute("INSERT INTO calendar_links(id,tenant_id,connection_id,task_id,event_id,origin,op,state,version,next_attempt_at,created_at,updated_at) "
                           "VALUES(?,?,?,?,?,'labbily','upsert','pending',1,?,?,?)", (link_id, u['tenant_id'], connection['id'], ident, 'lb' + link_id, clock, clock, clock))
        elif link:
            if link['origin'] == 'labbily':
                # Switching sync off removes the event this task created; it never touches other events.
                db.execute("UPDATE calendar_links SET task_id=NULL,op='delete',state='pending',attempts=0,next_attempt_at=?,updated_at=? WHERE id=?", (clock, clock, link['id']))
            else:
                db.execute("UPDATE calendar_links SET op='none',state='removed',updated_at=? WHERE id=?", (clock, link['id']))
        audit(db, u, 'calendar.task.' + ('on' if data['sync'] else 'off'), ident)
        return task_state(db, one(db, 'SELECT * FROM tasks WHERE id=?', (ident,)), u)


def task_changed(db, ident, owner_changed=False):
    """Called after a local task change: queue the linked event update (or removal when the assignee changed)."""
    link = one(db, 'SELECT * FROM calendar_links WHERE task_id=?', (ident,))
    if not link or link['op'] != 'upsert' or link['state'] in ('removed', 'read_only'):
        return
    clock = int(time.time())
    if owner_changed:
        # The new assignee has not opted in: take the event out of the previous assignee's calendar.
        if link['origin'] == 'labbily':
            db.execute("UPDATE calendar_links SET task_id=NULL,op='delete',state='pending',attempts=0,next_attempt_at=?,updated_at=? WHERE id=?", (clock, clock, link['id']))
        else:
            db.execute("UPDATE calendar_links SET task_id=NULL,op='none',state='removed',updated_at=? WHERE id=?", (clock, link['id']))
        return
    db.execute("UPDATE calendar_links SET version=version+1,state='pending',attempts=0,next_attempt_at=?,updated_at=? WHERE id=?", (clock, clock, link['id']))


def task_deleted(db, ident):
    link = one(db, 'SELECT * FROM calendar_links WHERE task_id=?', (ident,))
    if not link:
        return
    clock = int(time.time())
    if link['origin'] == 'labbily' and link['op'] == 'upsert':
        db.execute("UPDATE calendar_links SET task_id=NULL,op='delete',state='pending',attempts=0,next_attempt_at=?,updated_at=? WHERE id=?", (clock, clock, link['id']))
    else:
        # Deleting the local copy of an imported event never deletes the member's own Google event.
        db.execute("UPDATE calendar_links SET task_id=NULL,op='none',state='removed',updated_at=? WHERE id=?", (clock, link['id']))


# ---- conversion between tasks and events ---------------------------------------------------------------------
def zone(db, tenant_id):
    from .task_engine import tenant_zone
    try:
        return ZoneInfo(tenant_zone(db, tenant_id))
    except Exception:
        return ZoneInfo('UTC')


def parse_utc(value):
    moment = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
    return (moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


def utc_text(moment):
    from .task_engine import utc_text as engine_utc
    return engine_utc(moment.astimezone(timezone.utc).isoformat())


def plain(markup, limit=2000):
    text = re.sub(r'<br\s*/?>|</p>|</li>', '\n', markup or '', flags=re.I)
    return html.unescape(re.sub(r'<[^>]+>', '', text)).strip()[:limit]


def event_body(db, connection, link, task):
    details = one(db, 'SELECT duration_minutes,body FROM task_details WHERE task_id=?', (task['id'],)) or {}
    minutes = int(details.get('duration_minutes') or 0)
    tz = zone(db, task['tenant_id'])
    start = parse_utc(task['due_at'])
    local = start.astimezone(tz)
    body = {'summary': task['title'][:300], 'extendedProperties': {'private': {'labbilyLink': link['id']}},
            'reminders': {'useDefault': True}, 'guestsCanInviteOthers': False}
    if minutes and minutes % 1440 == 0 and (local.hour, local.minute) == (0, 0):
        # An all-day block stays all-day: dates in the organization's timezone.
        body['start'] = {'date': local.date().isoformat()}
        body['end'] = {'date': (local.date() + timedelta(days=minutes // 1440)).isoformat()}
    else:
        body['start'] = {'dateTime': start.isoformat().replace('+00:00', 'Z'), 'timeZone': tz.key}
        body['end'] = {'dateTime': (start + timedelta(minutes=minutes)).isoformat().replace('+00:00', 'Z'), 'timeZone': tz.key}
    if connection['share_details'] and details.get('body'):
        body['description'] = plain(details['body'])
    return body


def event_times(event, tz):
    """(due_at UTC text, duration minutes) for a timed or all-day event."""
    start, end = event.get('start') or {}, event.get('end') or {}
    if start.get('date'):
        first = datetime.fromisoformat(start['date']).replace(tzinfo=tz)
        last = datetime.fromisoformat(end.get('date', start['date'])).replace(tzinfo=tz)
        days = max(1, (last.date() - first.date()).days)
        return utc_text(first), days * 1440
    begin = parse_utc(start['dateTime'])
    finish = parse_utc(end.get('dateTime', start['dateTime']))
    return utc_text(begin), max(0, min(10080, int((finish - begin).total_seconds() // 60)))


# ---- worker --------------------------------------------------------------------------------------------------
def backoff(attempts, retry_after=0):
    return max(retry_after, min(3600, int(30 * 2 ** min(attempts, 7) * random.uniform(0.8, 1.2))))


def claim(db, query, params, table):
    lock = ' FOR UPDATE SKIP LOCKED' if postgres() else ''
    row = one(db, query + lock, params)
    if row:
        column = 'next_attempt_at' if table == 'calendar_links' else 'next_sync_at'
        db.execute(f'UPDATE {table} SET {column}=? WHERE id=?', (int(time.time()) + LEASE_SECONDS, row['id']))
    return row


def process_calendar():
    """One unit of calendar work for the durable worker: an export first, otherwise one due import."""
    clock = int(time.time())
    if platform_state() != 'available':
        return False
    with transaction() as db:
        link = claim(db, "SELECT l.* FROM calendar_links l JOIN calendar_connections c ON c.id=l.connection_id "
                         "JOIN tenant_apps a ON a.tenant_id=c.tenant_id AND a.app='google_calendar' AND a.enabled=1 "
                         "WHERE l.state='pending' AND l.op IN ('upsert','delete') AND l.next_attempt_at<=? AND c.status='connected' "
                         "ORDER BY l.next_attempt_at,l.id LIMIT 1", (clock,), 'calendar_links')
        connection = None
        if not link:
            connection = claim(db, "SELECT c.* FROM calendar_connections c JOIN tenant_apps a ON a.tenant_id=c.tenant_id "
                                   "AND a.app='google_calendar' AND a.enabled=1 JOIN users u ON u.id=c.user_id AND u.active=1 "
                                   "WHERE c.status='connected' AND c.next_sync_at<=? AND (c.import_enabled=1 OR EXISTS (SELECT 1 FROM calendar_links l "
                                   "WHERE l.connection_id=c.id AND l.origin='labbily' AND l.state='synced')) ORDER BY c.next_sync_at,c.id LIMIT 1",
                               (clock,), 'calendar_connections')
            if not connection:
                return False
        else:
            connection = one(db, 'SELECT * FROM calendar_connections WHERE id=?', (link['connection_id'],))
    if link:
        export(connection, link)
    else:
        import_changes(connection)
    return True


def save_session(db, session):
    if session.changed:
        db.execute('UPDATE calendar_connections SET ciphertext=? WHERE id=?', (session.sealed(), session.connection['id']))


def connection_failed(connection, error):
    """Classify a provider failure for the whole connection; nothing retries forever."""
    clock = int(time.time())
    with transaction() as db:
        if error.reason == 'reauthorize' or error.reason == 'credential_unreadable':
            db.execute("UPDATE calendar_connections SET status='reauth',last_error='reauthorize',updated_at=? WHERE id=?", (clock, connection['id']))
        elif error.status in (429, 500, 502, 503, 504) or error.reason in ('rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded'):
            attempts = connection['attempts'] + 1
            db.execute('UPDATE calendar_connections SET attempts=?,last_error=?,next_sync_at=?,updated_at=? WHERE id=?',
                       (attempts, 'rate_limited' if error.status == 429 or 'imit' in error.reason else 'google_unavailable', clock + backoff(attempts, error.retry_after), clock, connection['id']))
        else:
            db.execute("UPDATE calendar_connections SET status='error',last_error=?,updated_at=? WHERE id=?",
                       ('permission_denied' if error.status == 403 else 'calendar_unavailable' if error.status == 404 else 'sync_failed', clock, connection['id']))


def export(connection, link):
    session = Session(connection)
    path = calendar_path(connection) + '/events'
    clock = int(time.time())
    try:
        if link['op'] == 'delete':
            try:
                session.call('DELETE', path + '/' + quote(link['event_id'], safe=''))
            except GoogleError as error:
                if error.status not in (404, 410):
                    raise
            with transaction() as db:
                save_session(db, session)
                db.execute("DELETE FROM calendar_links WHERE id=? AND op='delete'", (link['id'],))
            return
        with transaction() as db:
            task = one(db, 'SELECT * FROM tasks WHERE id=?', (link['task_id'],)) if link['task_id'] else None
            if not task:
                db.execute("UPDATE calendar_links SET op='none',state='removed',updated_at=? WHERE id=?", (clock, link['id']))
                return
            body = event_body(db, connection, link, task)
            version = one(db, 'SELECT version FROM calendar_links WHERE id=?', (link['id'],))['version']
        if link['etag']:
            try:
                result = session.call('PUT', path + '/' + quote(link['event_id'], safe=''), json=body, headers={'If-Match': link['etag']})
            except GoogleError as error:
                if error.status == 412 and link['origin'] == 'google':
                    # Google changed the event after our last read: Google wins for imported events.
                    with transaction() as db:
                        db.execute("UPDATE calendar_links SET state='synced',synced_version=version,last_error='conflict_google_kept',updated_at=? WHERE id=?", (clock, link['id']))
                        db.execute('UPDATE calendar_connections SET next_sync_at=? WHERE id=?', (clock, connection['id']))
                    return
                if error.status == 412:
                    # A task Labbily created: Labbily owns its scheduling, so the latest local values win.
                    result = session.call('PUT', path + '/' + quote(link['event_id'], safe=''), json=body)
                elif error.status in (404, 410):
                    raise GoogleError(404, 'event_removed_in_google')
                else:
                    raise
        else:
            try:
                result = session.call('POST', path, json={**body, 'id': link['event_id']})
            except GoogleError as error:
                if error.status != 409:
                    raise
                # The deterministic id already exists (a replay after a lost response): update it instead.
                result = session.call('PUT', path + '/' + quote(link['event_id'], safe=''), json=body)
        with transaction() as db:
            save_session(db, session)
            db.execute("UPDATE calendar_links SET etag=?,html_link=?,synced_version=?,state=CASE WHEN version=? THEN 'synced' ELSE state END,"
                       "attempts=0,last_error='',updated_at=? WHERE id=?",
                       (result.get('etag', ''), result.get('htmlLink', '')[:500], version, version, clock, link['id']))
    except GoogleError as error:
        with transaction() as db:
            save_session(db, session)
            if error.reason == 'event_removed_in_google':
                db.execute("UPDATE calendar_links SET op='none',state='removed',last_error='removed_in_google',updated_at=? WHERE id=?", (clock, link['id']))
                return
            if error.reason in ('reauthorize', 'credential_unreadable'):
                db.execute("UPDATE calendar_connections SET status='reauth',last_error='reauthorize',updated_at=? WHERE id=?", (clock, connection['id']))
                db.execute("UPDATE calendar_links SET next_attempt_at=? WHERE id=?", (clock, link['id']))
                return
            attempts = link['attempts'] + 1
            transient = error.status in (429, 500, 502, 503, 504) or error.reason in ('rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded')
            state = 'pending' if transient and attempts < MAX_ATTEMPTS else 'error'
            db.execute('UPDATE calendar_links SET attempts=?,state=?,last_error=?,next_attempt_at=?,updated_at=? WHERE id=?',
                       (attempts, state, 'rate_limited' if error.status == 429 else 'google_unavailable' if transient else 'permission_denied' if error.status == 403 else 'rejected',
                        clock + backoff(attempts, error.retry_after), clock, link['id']))


def import_changes(connection):
    """Bounded import: a fresh 30/90-day window, then incremental changes with the stored sync token.

    sync_token holds '' (start a full sync), 'page:full|<page>' or 'page:delta|<page>' (resume a paged list in the
    next tick) or Google's nextSyncToken.
    """
    session = Session(connection)
    path = calendar_path(connection) + '/events'
    token = connection['sync_token']
    pages = 0
    try:
        while pages < PAGES_PER_TICK:
            params = {'maxResults': 250, 'singleEvents': 'false'}
            if not token:
                mode = 'full'
                params.update(window())
            elif token.startswith('page:'):
                mode, _, page_token = token[5:].partition('|')
                params['pageToken'] = page_token
                if mode == 'full':
                    params.update(window())
                else:
                    params['showDeleted'] = 'true'
            else:
                mode = 'delta'
                params.update(syncToken=token, showDeleted='true')
            pages += 1
            try:
                page = session.call('GET', path, params=params)
            except GoogleError as error:
                if error.status == 410:
                    # The sync token expired: start a fresh bounded full sync; local tasks stay as they are.
                    token = ''
                    continue
                raise
            with transaction() as db:
                tz = zone(db, connection['tenant_id'])
                for event in page.get('items', []):
                    apply_event(db, connection, event, tz)
                save_session(db, session)
            if page.get('nextPageToken'):
                token = 'page:' + mode + '|' + page['nextPageToken']
                continue
            token = page.get('nextSyncToken', '')
            break
        clock = int(time.time())
        with transaction() as db:
            db.execute("UPDATE calendar_connections SET sync_token=?,last_sync_at=?,last_error='',attempts=0,next_sync_at=?,updated_at=? WHERE id=? AND status='connected'",
                       (token, clock, clock + (5 if token.startswith('page:') else cadence()), clock, connection['id']))
    except GoogleError as error:
        connection_failed(connection, error)


def window():
    clock = datetime.now(timezone.utc)
    return {'timeMin': (clock - timedelta(days=IMPORT_BACK_DAYS)).isoformat().replace('+00:00', 'Z'),
            'timeMax': (clock + timedelta(days=IMPORT_AHEAD_DAYS)).isoformat().replace('+00:00', 'Z')}


def apply_event(db, connection, event, tz):
    event_id = str(event.get('id', ''))[:1024]
    if not event_id:
        return
    clock = int(time.time())
    link = one(db, 'SELECT * FROM calendar_links WHERE connection_id=? AND event_id=?', (connection['id'], event_id))
    if link and link['etag'] and link['etag'] == event.get('etag'):
        return  # our own write coming back (echo) or a repeated delivery
    if event.get('status') == 'cancelled':
        if link and link['task_id'] and link['origin'] == 'google':
            # Declared policy: a cancelled Google event cancels its imported task; nothing is deleted.
            db.execute("UPDATE tasks SET status='cancelled',closed_at=? WHERE id=? AND status='open'", (now(), link['task_id']))
        if link:
            db.execute("UPDATE calendar_links SET op='none',state='removed',etag=?,updated_at=? WHERE id=?", (event.get('etag', ''), clock, link['id']))
        return
    if event.get('recurrence') or event.get('recurringEventId'):
        # Recurring series are not flattened into tasks: kept read-only and counted for the member.
        if not link:
            db.execute("INSERT INTO calendar_links(id,tenant_id,connection_id,task_id,event_id,etag,origin,op,state,created_at,updated_at) "
                       "VALUES(?,?,?,NULL,?,?,'google','none','read_only',?,?) ON CONFLICT(connection_id,event_id) DO NOTHING",
                       (uid(), connection['tenant_id'], connection['id'], event_id, event.get('etag', ''), clock, clock))
        return
    if not (event.get('start') or {}).get('date') and not (event.get('start') or {}).get('dateTime'):
        return
    due, minutes = event_times(event, tz)
    title = str(event.get('summary') or 'Google Calendar')[:200]
    if link and link['task_id']:
        task = one(db, 'SELECT * FROM tasks WHERE id=?', (link['task_id'],))
        if task:
            # Google owns the scheduling fields it changed; status, assignee and notes stay Labbily's.
            db.execute('UPDATE tasks SET title=?,due_at=? WHERE id=?', (title, due, task['id']))
            db.execute('UPDATE task_details SET duration_minutes=? WHERE task_id=?', (minutes, task['id']))
        db.execute("UPDATE calendar_links SET etag=?,html_link=?,updated_at=? WHERE id=?", (event.get('etag', ''), str(event.get('htmlLink', ''))[:500], clock, link['id']))
        return
    if link:
        return
    if not connection['import_enabled']:
        return
    if (event.get('extendedProperties') or {}).get('private', {}).get('labbilyLink'):
        return  # an event Labbily exported whose link was removed: never re-import it as a duplicate
    task_id = uid()
    db.execute("INSERT INTO tasks(id,tenant_id,owner_id,title,due_at,status,created_at,visibility) VALUES(?,?,?,?,?,'open',?,'private')",
               (task_id, connection['tenant_id'], connection['user_id'], title, due, now()))
    from .task_engine import save_details
    save_details(db, connection['tenant_id'], task_id, {'kind': 'meeting', 'duration': minutes})
    db.execute("INSERT INTO calendar_links(id,tenant_id,connection_id,task_id,event_id,etag,origin,op,state,synced_version,html_link,created_at,updated_at) "
               "VALUES(?,?,?,?,?,?,'google','upsert','synced',1,?,?,?)",
               (uid(), connection['tenant_id'], connection['id'], task_id, event_id, event.get('etag', ''), str(event.get('htmlLink', ''))[:500], clock, clock))
