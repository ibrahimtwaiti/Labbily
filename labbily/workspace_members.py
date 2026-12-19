"""Workspace member invitations, activity log queries and notification state.

Blueprint V1.0 P1 (WS-06, WS-09, WS-11). Invitation links are bearer secrets:
only their SHA-256 digest is stored, the raw token is returned once to the
inviting administrator and is never logged or written to the audit trail.
"""
import re
import secrets
import time
from typing import Literal

from fastapi import Depends, HTTPException, Query, Request, Response
from pydantic import Field, SecretStr

from .agent_api import Input
from .db import audit, now, one, rows, transaction, uid
from .main import SESSION_ABSOLUTE_SECONDS, email, hosted_https, user
from .identity import add_membership, identity_by_email, set_password
from .security import ROLES, digest, hash_password, limit, permit, verify_password
from .service_api import router

INVITATION_SECONDS = 7 * 24 * 60 * 60
MAX_RESENDS = 5
Role = Literal['admin', 'supervisor', 'sales', 'marketing', 'services', 'reader']


class Invite(Input):
    email: str = Field(min_length=3, max_length=254)
    role: Role


class Token(Input):
    token: SecretStr


class Accept(Input):
    token: SecretStr
    name: str = Field(default='', max_length=100)
    password: SecretStr


def _token(secret: SecretStr) -> str:
    value = secret.get_secret_value()
    if not 32 <= len(value) <= 128 or not re.fullmatch(r'[A-Za-z0-9_-]+', value):
        raise HTTPException(404, 'invitation_not_available')
    return value


def _tenant_admin(u):
    permit(u, 'team')
    if not u['tenant_id']:
        raise HTTPException(403, 'هذه العملية للشركات')


def _public(row, clock):
    state = row['status']
    if state == 'pending' and row['expires_at'] <= clock:
        state = 'expired'
    return {'id': row['id'], 'email': row['email'], 'role': row['role'], 'status': state,
            'expires_at': row['expires_at'], 'created_at': row['created_at'],
            'sent_count': row['sent_count'], 'invited_by_name': row.get('invited_by_name')}


def _lock_tenant(db, tid):
    from .saas import lock_tenant
    lock_tenant(db, tid)


def _seat_available(db, tid, clock, exclude=None):
    from .entitlements import counts, subscription
    seats = subscription(db, tid)['seats']
    pending = db.execute("SELECT count(*) FROM workspace_invitations WHERE tenant_id=? AND status='pending' AND expires_at>? AND id<>?",
                         (tid, clock, exclude or '')).fetchone()[0]
    if counts(db, tid)['seats'] + pending >= seats:
        raise HTTPException(409, 'plan_limit_seats')


def _issue(db, ident, clock):
    token = secrets.token_urlsafe(32)
    db.execute('UPDATE workspace_invitations SET token_hash=?,expires_at=?,updated_at=? WHERE id=?',
               (digest(token), clock + INVITATION_SECONDS, clock, ident))
    # The fragment keeps the bearer token out of server and proxy request logs.
    return {'accept_path': '/accept-invite#' + token, 'expires_at': clock + INVITATION_SECONDS}


@router.get('/api/v2/workspace/invitations')
def invitations(u=Depends(user)):
    _tenant_admin(u)
    clock = int(time.time())
    with transaction() as db:
        result = rows(db, '''SELECT i.*,u.name invited_by_name FROM workspace_invitations i LEFT JOIN users u ON u.id=i.invited_by
            WHERE i.tenant_id=? AND i.status='pending' ORDER BY i.created_at DESC LIMIT 200''', (u['tenant_id'],))
    return [_public(r, clock) for r in result]


@router.post('/api/v2/workspace/invitations', status_code=201)
def invite(data: Invite, u=Depends(user)):
    _tenant_admin(u)
    address = email(data.email.strip())
    clock = int(time.time())
    with transaction() as db:
        limit(db, 'invite:' + u['tenant_id'], 30, 3600)
    with transaction() as db:
        _lock_tenant(db, u['tenant_id'])
        if one(db, 'SELECT id FROM users WHERE tenant_id=? AND email=?', (u['tenant_id'], address)):
            raise HTTPException(409, 'member_already_exists')
        existing = one(db, "SELECT * FROM workspace_invitations WHERE tenant_id=? AND email=? AND status='pending'", (u['tenant_id'], address))
        if existing and existing['expires_at'] > clock:
            raise HTTPException(409, 'invitation_already_pending')
        if existing:
            db.execute("UPDATE workspace_invitations SET status='revoked',updated_at=? WHERE id=?", (clock, existing['id']))
        _seat_available(db, u['tenant_id'], clock)
        ident = uid()
        db.execute('''INSERT INTO workspace_invitations(id,tenant_id,email,role,token_hash,invited_by,expires_at,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?)''', (ident, u['tenant_id'], address, data.role, digest(secrets.token_urlsafe(32)), u['id'], clock, clock, clock))
        link = _issue(db, ident, clock)
        audit(db, u, 'invitation.created', ident, data.role)
    return {'id': ident, **link}


@router.post('/api/v2/workspace/invitations/{ident}/resend')
def resend(ident: str, u=Depends(user)):
    _tenant_admin(u)
    clock = int(time.time())
    with transaction() as db:
        _lock_tenant(db, u['tenant_id'])
        row = one(db, "SELECT * FROM workspace_invitations WHERE id=? AND tenant_id=? AND status='pending'", (ident, u['tenant_id']))
        if not row:
            raise HTTPException(404, 'invitation_not_available')
        if row['sent_count'] >= MAX_RESENDS:
            raise HTTPException(429, 'invitation_resend_limit')
        if row['expires_at'] <= clock:
            _seat_available(db, u['tenant_id'], clock, exclude=ident)
        db.execute('UPDATE workspace_invitations SET sent_count=sent_count+1 WHERE id=?', (ident,))
        link = _issue(db, ident, clock)
        audit(db, u, 'invitation.resent', ident)
    return {'id': ident, **link}


@router.post('/api/v2/workspace/invitations/{ident}/revoke')
def revoke(ident: str, u=Depends(user)):
    _tenant_admin(u)
    with transaction() as db:
        changed = db.execute("UPDATE workspace_invitations SET status='revoked',updated_at=? WHERE id=? AND tenant_id=? AND status='pending'",
                             (int(time.time()), ident, u['tenant_id'])).rowcount
        if not changed:
            raise HTTPException(404, 'invitation_not_available')
        audit(db, u, 'invitation.revoked', ident)
    return {'ok': True}


def _pending(db, token, clock):
    row = one(db, "SELECT i.*,t.name workspace_name,t.status workspace_status FROM workspace_invitations i JOIN tenants t ON t.id=i.tenant_id WHERE i.token_hash=?", (digest(token),))
    if not row or row['status'] != 'pending' or row['expires_at'] <= clock or row['workspace_status'] == 'suspended':
        raise HTTPException(404, 'invitation_not_available')
    return row


def _active_identity(db, address):
    """The identity for this email if it has an active membership; None for new or unclaimed addresses."""
    found = identity_by_email(db, address)
    if found and one(db, 'SELECT id FROM users WHERE identity_id=? AND active=1 LIMIT 1', (found['id'],)):
        return found
    return None


@router.post('/api/auth/invitations/inspect')
def inspect(data: Token, request: Request):
    token = _token(data.token)
    clock = int(time.time())
    with transaction() as db:
        limit(db, 'invite-inspect:' + digest(request.client.host), 30, 900)
    with transaction() as db:
        row = _pending(db, token, clock)
        # Only the holder of the emailed or copied link sees this; it tells the page whether to ask for the existing password.
        account = 'existing' if _active_identity(db, row['email']) else 'new'
    return {'workspace': row['workspace_name'], 'email': row['email'], 'role': row['role'], 'expires_at': row['expires_at'], 'account': account}


@router.post('/api/auth/invitations/accept')
def accept(data: Accept, request: Request, response: Response):
    """Accept an invitation (ADR-001).

    A new address creates an identity and its first membership. An address with an
    active account must confirm that account's password, so a leaked link cannot
    attach someone else's account; an unclaimed address (no active membership) is
    proven by the link itself and sets the password, like a reset would.
    """
    token = _token(data.token)
    name = data.name.strip()
    password = data.password.get_secret_value()
    with transaction() as db:
        limit(db, 'invite-accept:' + digest(request.client.host), 10, 900)
    clock = int(time.time())
    with transaction() as db:
        row = _pending(db, token, clock)
        person = identity_by_email(db, row['email'])
        active = _active_identity(db, row['email'])
    if active:
        if not verify_password(password, active['password_hash']):
            raise HTTPException(403, 'invitation_password_mismatch')
        encoded = None
    else:
        if len(name) < 2:
            raise HTTPException(422, 'يرجى التحقق من الحقل: name')
        encoded = hash_password(password)
    with transaction() as db:
        row = _pending(db, token, clock)
        _lock_tenant(db, row['tenant_id'])
        # Single use: only the transaction that flips pending->accepted proceeds.
        claimed = db.execute("UPDATE workspace_invitations SET status='accepted',updated_at=? WHERE id=? AND status='pending' AND token_hash=? AND expires_at>?",
                             (clock, row['id'], digest(token), clock)).rowcount
        if claimed != 1:
            raise HTTPException(404, 'invitation_not_available')
        if row['role'] not in ROLES:
            raise HTTPException(409, 'invitation_not_available')
        current = identity_by_email(db, row['email'])
        if (current and current['id']) != (person and person['id']):
            raise HTTPException(409, 'invitation_not_available')
        if current and one(db, 'SELECT id FROM users WHERE identity_id=? AND tenant_id IS NULL', (current['id'],)):
            # Provider operator accounts never join a customer organization.
            raise HTTPException(409, 'invitation_email_unavailable')
        from .entitlements import capacity
        capacity(db, row['tenant_id'], 'seat')
        if current:
            identity_id = current['id']
            if encoded:
                set_password(db, identity_id, encoded)
                db.execute('UPDATE identities SET name=? WHERE id=?', (name, identity_id))
            display = name if encoded else current['name']
        else:
            identity_id = uid()
            if not db.execute('INSERT INTO identities(id,email,name,password_hash,created_at) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING',
                              (identity_id, row['email'], name, encoded, now())).rowcount:
                raise HTTPException(409, 'invitation_not_available')
            display = name
        if one(db, 'SELECT id FROM users WHERE identity_id=? AND tenant_id=?', (identity_id, row['tenant_id'])):
            raise HTTPException(409, 'member_already_exists')
        ident = add_membership(db, identity_id, row['tenant_id'], row['role'], display, row['email'])
        db.execute('UPDATE identities SET last_tenant_id=? WHERE id=?', (row['tenant_id'], identity_id))
        db.execute('UPDATE workspace_invitations SET accepted_user_id=? WHERE id=?', (ident, row['id']))
        from .access_policy import notify
        notify(db, row['invited_by'], 'انضم عضو جديد إلى مساحة العمل', ident, 'member', 'invitation:' + row['id'])
        account = {'id': ident, 'tenant_id': row['tenant_id']}
        audit(db, account, 'invitation.accepted', row['id'], row['role'])
        session = secrets.token_urlsafe(32)
        csrf = secrets.token_urlsafe(24)
        db.execute('INSERT INTO sessions VALUES(?,?,?,?)', (digest(session), ident, csrf, clock + SESSION_ABSOLUTE_SECONDS))
        db.execute('INSERT INTO session_activity(token_hash,issued_at,last_seen_at) VALUES(?,?,?)', (digest(session), clock, clock))
        audit(db, account, 'auth.login', ident)
    response.set_cookie('labbily_session', session, max_age=SESSION_ABSOLUTE_SECONDS, httponly=True, secure=hosted_https(), samesite='strict', path='/')
    return {'ok': True, 'next': '/app'}


# ---- WS-09 activity log -------------------------------------------------
SENSITIVE = [(re.compile(r'[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+'), '[email]'),
             (re.compile(r'\+?\d[\d\s-]{7,}\d'), '[number]'),
             (re.compile(r'(?i)(token|secret|password|bearer)\S*[=:]\s*\S+'), r'\1=[redacted]')]


def redact(value):
    for pattern, replacement in SENSITIVE:
        value = pattern.sub(replacement, value or '')
    return value


@router.get('/api/v2/workspace/activity')
def activity(action: str = Query('', max_length=80), actor_id: str = Query('', max_length=80),
             entity_id: str = Query('', max_length=120), since: str = Query('', max_length=32),
             until: str = Query('', max_length=32), before: str = Query('', max_length=120),
             outcome: Literal['', 'success', 'denied', 'failed'] = '', correlation_id: str = Query('', max_length=64),
             limit_: int = Query(50, alias='limit', ge=1, le=200), u=Depends(user)):
    if u['role'] not in {'admin', 'provider'}:
        raise HTTPException(403, 'غير مسموح')
    for stamp in (since, until):
        if stamp and not re.fullmatch(r'\d{4}-\d{2}-\d{2}([T ][0-9:.]+(Z|[+-]\d{2}:?\d{2})?)?', stamp):
            raise HTTPException(422, 'invalid_time_filter')
    if action and not re.fullmatch(r'[a-z_.*-]+', action):
        raise HTTPException(422, 'invalid_action_filter')
    sql = 'SELECT a.id,a.action,a.entity_id,a.detail,a.created_at,a.actor_id,a.outcome,a.correlation_id,u.name actor_name FROM audit a LEFT JOIN users u ON u.id=a.actor_id WHERE '
    if u['role'] == 'provider':
        # Provider console sees platform-level entries and its own actions, never tenant business logs.
        sql += '(a.tenant_id IS NULL OR a.actor_id=?)'
        args = [u['id']]
    else:
        sql += 'a.tenant_id=?'
        args = [u['tenant_id']]
    if action:
        if action.endswith('*'):
            sql += ' AND a.action LIKE ?'
            args.append(action[:-1].replace('%', '').replace('_', r'\_') + '%')
            sql += r" ESCAPE '\'"
        else:
            sql += ' AND a.action=?'
            args.append(action)
    for column, value in (('a.actor_id', actor_id), ('a.entity_id', entity_id), ('a.outcome', outcome), ('a.correlation_id', correlation_id)):
        if value:
            sql += f' AND {column}=?'
            args.append(value)
    if since:
        sql += ' AND a.created_at>=?'
        args.append(since)
    if until:
        sql += ' AND a.created_at<=?'
        args.append(until)
    if before:
        created, _, ident = before.partition('|')
        if not created or not ident:
            raise HTTPException(422, 'invalid_cursor')
        sql += ' AND (a.created_at<? OR (a.created_at=? AND a.id<?))'
        args.extend([created, created, ident])
    sql += ' ORDER BY a.created_at DESC,a.id DESC LIMIT ?'
    args.append(limit_ + 1)
    with transaction() as db:
        result = rows(db, sql, args)
    more = len(result) > limit_
    result = result[:limit_]
    for item in result:
        item['detail'] = redact(item['detail'])
    cursor = (result[-1]['created_at'] + '|' + result[-1]['id']) if more and result else None
    return {'items': result, 'next_cursor': cursor}


# ---- WS-11 notification read state -------------------------------------
@router.get('/api/v2/notifications')
def notification_list(unread: bool = False, limit_: int = Query(50, alias='limit', ge=1, le=100), u=Depends(user)):
    sql = 'SELECT id,title,entity_id,read,created_at,kind,silent FROM notifications WHERE user_id=?' + (' AND read=0' if unread else '') + ' ORDER BY created_at DESC LIMIT ?'
    with transaction() as db:
        items = rows(db, sql, (u['id'], limit_))
        count = db.execute('SELECT count(*) FROM notifications WHERE user_id=? AND read=0', (u['id'],)).fetchone()[0]
    return {'items': items, 'unread': count}


@router.post('/api/v2/notifications/{ident}/read')
def notification_read(ident: str, data: dict | None = None, u=Depends(user)):
    state = 0 if (data or {}).get('read') is False else 1
    with transaction() as db:
        if not db.execute('UPDATE notifications SET read=? WHERE id=? AND user_id=?', (state, ident, u['id'])).rowcount:
            raise HTTPException(404, 'السجل غير موجود')
    return {'ok': True, 'read': bool(state)}


@router.post('/api/v2/notifications/read-all')
def notification_read_all(u=Depends(user)):
    with transaction() as db:
        changed = db.execute('UPDATE notifications SET read=1 WHERE user_id=? AND read=0', (u['id'],)).rowcount
    return {'ok': True, 'updated': changed}


# ---- WS-05 organization switch (ADR-001) -------------------------------
class Switch(Input):
    tenant_id: str = Field(min_length=1, max_length=120)


@router.get('/api/v2/workspace/memberships')
def workspace_memberships(u=Depends(user)):
    if not u['tenant_id']:
        return []
    from .identity import memberships
    with transaction() as db:
        found = memberships(db, u['identity_id'])
    return [{'tenant_id': m['tenant_id'], 'workspace': m['workspace'], 'role': m['role'], 'current': m['tenant_id'] == u['tenant_id']} for m in found]


@router.post('/api/auth/switch-workspace')
def switch_workspace(data: Switch, request: Request, response: Response, u=Depends(user)):
    """Move this browser to another membership of the same identity.

    The old session is deleted and a new one is issued for the target membership,
    keeping the original sign-in time and expiry so switching never extends a session.
    Unknown, inactive, suspended or foreign organizations answer the same 404.
    """
    if not u['tenant_id']:
        raise HTTPException(404, 'membership_not_found')
    with transaction() as db:
        limit(db, 'switch:' + u['identity_id'], 60, 3600)
    with transaction() as db:
        target = one(db, """SELECT u.* FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.identity_id=? AND u.tenant_id=?
            AND u.active=1 AND t.status IS NOT NULL AND t.status<>'suspended'""", (u['identity_id'], data.tenant_id))
        if not target:
            raise HTTPException(404, 'membership_not_found')
        old = digest(request.cookies.get('labbily_session', request.cookies.get('wasla_session', '')))
        if not db.execute('DELETE FROM sessions WHERE token_hash=? AND user_id=?', (old, u['id'])).rowcount:
            raise HTTPException(401, 'يرجى تسجيل الدخول')
        session = secrets.token_urlsafe(32)
        csrf = secrets.token_urlsafe(24)
        clock = int(time.time())
        db.execute('INSERT INTO sessions VALUES(?,?,?,?)', (digest(session), target['id'], csrf, u['session_expires_at']))
        db.execute('INSERT INTO session_activity(token_hash,issued_at,last_seen_at) VALUES(?,?,?)', (digest(session), u['issued_at'], clock))
        db.execute('UPDATE identities SET last_tenant_id=? WHERE id=?', (target['tenant_id'], u['identity_id']))
        audit(db, u, 'auth.workspace_left', u['tenant_id'])
        audit(db, target, 'auth.workspace_switched', target['tenant_id'])
    response.set_cookie('labbily_session', session, max_age=max(1, u['session_expires_at'] - clock), httponly=True, secure=hosted_https(), samesite='strict', path='/')
    return {'ok': True, 'next': '/app'}
