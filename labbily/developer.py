"""CH-10 API keys, CH-11 outbound webhooks and the 07 transactional event outbox.

Events are written in the same transaction as the change they describe (``emit``) and fanned
out to matching webhook subscriptions as delivery rows. A worker delivers each row at least
once with an HMAC signature over ``timestamp.body``; receivers dedupe on the event id. Targets
must resolve to public HTTPS addresses (checked again on every attempt), redirects are not
followed, attempts are bounded, and a subscription that keeps failing is deactivated.

API keys are shown once, stored as SHA-256 hashes, scoped, revocable, and resolve the tenant
from the key only. The public API never accepts a session cookie or a tenant id from the body.
"""
import hashlib
import hmac
import json
import secrets
import time
from typing import Literal

from fastapi import Depends, Header, HTTPException, Query
from pydantic import Field

from .agent_api import Input, Tiny
from .db import REQUEST_ID, audit, now, one, postgres, rows, transaction, uid
from .main import email, phone, user
from .security import permit
from .service_api import router

EVENT_TYPES = ('message.received', 'message.status_changed', 'contact.created', 'contact.updated',
               'conversation.status_changed', 'conversation.owner_changed')
SCOPES = ('contacts:read', 'contacts:write', 'conversations:read')
MAX_ATTEMPTS = 6
DEACTIVATE_AFTER = 12
MAX_SUBSCRIPTIONS = 10
MAX_KEYS = 20


def _admin(u):
    permit(u, 'settings')
    if u['role'] != 'admin' or not u['tenant_id']:
        raise HTTPException(403, 'workspace_admin_required')


# ---------------------------------------------------------------- events

def emit(db, tenant_id, event_type, resource_id, payload, content=None):
    """Record an event with the state change and queue one delivery per matching subscription.

    ``content`` (for example a message body) is added only for subscriptions that asked for it.
    """
    if event_type not in EVENT_TYPES or not tenant_id:
        return None
    subscriptions = rows(db, 'SELECT id,events,include_content FROM webhook_subscriptions WHERE tenant_id=? AND active=1', (tenant_id,))
    ident, clock = uid(), int(time.time())
    db.execute('INSERT INTO outbox_events(id,tenant_id,event_type,resource_id,payload,correlation_id,occurred_at) VALUES(?,?,?,?,?,?,?)',
               (ident, tenant_id, event_type, resource_id, json.dumps({**payload, **({'content': content} if content is not None else {})},
                                                                       separators=(',', ':')), REQUEST_ID.get(), clock))
    for sub in subscriptions:
        if event_type in json.loads(sub['events']):
            db.execute('INSERT INTO webhook_deliveries(id,tenant_id,subscription_id,event_id,created_at) VALUES(?,?,?,?,?) ON CONFLICT(subscription_id,event_id) DO NOTHING',
                       (uid(), tenant_id, sub['id'], ident, clock))
    return ident


def envelope(event, include_content):
    payload = json.loads(event['payload'])
    if not include_content:
        payload.pop('content', None)
    return {'event_id': event['id'], 'event_type': event['event_type'], 'schema_version': 1,
            'occurred_at': event['occurred_at'], 'resource_ref': event['resource_id'],
            'correlation_id': event['correlation_id'], 'payload': payload}


def signature(secret, stamp, body):
    return 'v1=' + hmac.new(secret.encode(), str(stamp).encode() + b'.' + body, hashlib.sha256).hexdigest()


def deliver_webhooks():
    """Deliver one due webhook; returns False when nothing is due."""
    from .egress import post_json
    from .service_oauth import unseal
    clock = int(time.time())
    with transaction() as db:
        # Release claims older than two minutes (a worker died mid-request): their outcome is unknown, so retry.
        db.execute("UPDATE webhook_deliveries SET state='pending' WHERE state='sending' AND claimed_at<?", (clock - 120,))
        row = one(db, "SELECT * FROM webhook_deliveries WHERE state='pending' AND next_attempt<=? ORDER BY next_attempt,created_at,id LIMIT 1"
                  + (' FOR UPDATE SKIP LOCKED' if postgres() else ''), (clock,))
        if not row:
            return False
        sub = one(db, 'SELECT * FROM webhook_subscriptions WHERE id=? AND tenant_id=?', (row['subscription_id'], row['tenant_id']))
        if not sub or not sub['active']:
            db.execute("UPDATE webhook_deliveries SET state='cancelled',error='subscription_inactive' WHERE id=?", (row['id'],))
            return True
        event = one(db, 'SELECT * FROM outbox_events WHERE id=?', (row['event_id'],))
        db.execute("UPDATE webhook_deliveries SET state='sending',claimed_at=?,attempts=attempts+1 WHERE id=?", (clock, row['id']))
    body = json.dumps(envelope(event, sub['include_content']), separators=(',', ':'), ensure_ascii=False).encode()
    status, error = None, ''
    try:
        status = post_json(sub['url'], body, {'X-Labbily-Event-Id': event['id'], 'X-Labbily-Event-Type': event['event_type'],
                                              'X-Labbily-Timestamp': str(clock), 'X-Labbily-Signature': signature(unseal(sub['secret_ciphertext']), clock, body),
                                              'User-Agent': 'Labbily-Webhooks/1'})
        if not 200 <= status < 300:
            error = 'http_' + str(status)
    except ValueError as exc:
        error = str(exc) if str(exc) == 'public_https_endpoint_required' else 'delivery_failed'
    except (OSError, HTTPException):
        error = 'connection_failed'
    with transaction() as db:
        attempts = row['attempts'] + 1
        if not error:
            db.execute("UPDATE webhook_deliveries SET state='delivered',response_status=?,error='',delivered_at=? WHERE id=?", (status, int(time.time()), row['id']))
            db.execute('UPDATE webhook_subscriptions SET consecutive_failures=0 WHERE id=?', (sub['id'],))
        else:
            final = attempts >= MAX_ATTEMPTS
            delay = min(6 * 3600, 30 * 4 ** (attempts - 1))
            db.execute('UPDATE webhook_deliveries SET state=?,response_status=?,error=?,next_attempt=? WHERE id=?',
                       ('failed' if final else 'pending', status, error, int(time.time()) + delay, row['id']))
            db.execute('UPDATE webhook_subscriptions SET consecutive_failures=consecutive_failures+1 WHERE id=?', (sub['id'],))
            failures = one(db, 'SELECT consecutive_failures FROM webhook_subscriptions WHERE id=?', (sub['id'],))['consecutive_failures']
            if failures >= DEACTIVATE_AFTER:
                db.execute("UPDATE webhook_subscriptions SET active=0,deactivated_reason='consecutive_failures' WHERE id=?", (sub['id'],))
                db.execute("UPDATE webhook_deliveries SET state='cancelled',error='subscription_deactivated' WHERE subscription_id=? AND state='pending'", (sub['id'],))
    return True


# ---------------------------------------------------------------- webhook subscriptions

class Subscription(Input):
    url: str = Field(min_length=9, max_length=1000)
    events: list[Literal[EVENT_TYPES]] = Field(min_length=1, max_length=len(EVENT_TYPES))
    include_content: bool = False


class SubscriptionEdit(Subscription):
    active: bool = True
    revision: int = Field(ge=1)


def _check_url(url):
    from .egress import public_host
    try:
        public_host(url)
    except (ValueError, OSError):
        raise HTTPException(422, 'public_https_endpoint_required') from None


@router.get('/api/v2/developer/webhooks')
def subscriptions(u=Depends(user)):
    _admin(u)
    with transaction() as db:
        found = rows(db, '''SELECT id,url,events,include_content,active,consecutive_failures,deactivated_reason,created_at,revision
                            FROM webhook_subscriptions WHERE tenant_id=? ORDER BY created_at,id''', (u['tenant_id'],))
        for sub in found:
            sub['events'] = json.loads(sub['events'])
    return found


@router.post('/api/v2/developer/webhooks', status_code=201)
def create_subscription(data: Subscription, u=Depends(user)):
    _admin(u)
    _check_url(data.url)
    from .service_oauth import cipher
    secret = 'whsec_' + secrets.token_urlsafe(32)
    ident = uid()
    with transaction() as db:
        if db.execute('SELECT count(*) FROM webhook_subscriptions WHERE tenant_id=?', (u['tenant_id'],)).fetchone()[0] >= MAX_SUBSCRIPTIONS:
            raise HTTPException(409, 'webhook_subscription_limit')
        db.execute('''INSERT INTO webhook_subscriptions(id,tenant_id,url,events,include_content,secret_ciphertext,created_by,created_at)
                      VALUES(?,?,?,?,?,?,?,?)''', (ident, u['tenant_id'], data.url, json.dumps(sorted(set(data.events))), int(data.include_content),
                                                  cipher().encrypt(secret.encode()).decode(), u['id'], int(time.time())))
        audit(db, u, 'webhook.subscription.created', ident, data.url[:200])
    # The signing secret is shown once; it is never returned again.
    return {'id': ident, 'secret': secret}


@router.put('/api/v2/developer/webhooks/{ident}')
def update_subscription(ident: str, data: SubscriptionEdit, u=Depends(user)):
    _admin(u)
    _check_url(data.url)
    with transaction() as db:
        sub = one(db, 'SELECT * FROM webhook_subscriptions WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
        if not sub:
            raise HTTPException(404, 'record_not_found')
        if sub['revision'] != data.revision:
            raise HTTPException(409, 'webhook_changed_reload')
        db.execute('''UPDATE webhook_subscriptions SET url=?,events=?,include_content=?,active=?,consecutive_failures=CASE WHEN ?=1 THEN 0 ELSE consecutive_failures END,
                      deactivated_reason=CASE WHEN ?=1 THEN '' ELSE deactivated_reason END,revision=revision+1 WHERE id=?''',
                   (data.url, json.dumps(sorted(set(data.events))), int(data.include_content), int(data.active), int(data.active), int(data.active), ident))
        if not data.active:
            db.execute("UPDATE webhook_deliveries SET state='cancelled',error='subscription_inactive' WHERE subscription_id=? AND state='pending'", (ident,))
        audit(db, u, 'webhook.subscription.updated', ident, 'active' if data.active else 'paused')
    return {'revision': sub['revision'] + 1}


@router.post('/api/v2/developer/webhooks/{ident}/rotate')
def rotate_subscription(ident: str, u=Depends(user)):
    _admin(u)
    from .service_oauth import cipher
    secret = 'whsec_' + secrets.token_urlsafe(32)
    with transaction() as db:
        if not db.execute('UPDATE webhook_subscriptions SET secret_ciphertext=?,revision=revision+1 WHERE id=? AND tenant_id=?',
                          (cipher().encrypt(secret.encode()).decode(), ident, u['tenant_id'])).rowcount:
            raise HTTPException(404, 'record_not_found')
        audit(db, u, 'webhook.secret.rotated', ident)
    return {'secret': secret}


@router.delete('/api/v2/developer/webhooks/{ident}')
def delete_subscription(ident: str, u=Depends(user)):
    _admin(u)
    with transaction() as db:
        db.execute('DELETE FROM webhook_deliveries WHERE subscription_id=? AND tenant_id=?', (ident, u['tenant_id']))
        if not db.execute('DELETE FROM webhook_subscriptions WHERE id=? AND tenant_id=?', (ident, u['tenant_id'])).rowcount:
            raise HTTPException(404, 'record_not_found')
        audit(db, u, 'webhook.subscription.deleted', ident)
    return {'ok': True}


@router.post('/api/v2/developer/webhooks/{ident}/test')
def test_subscription(ident: str, u=Depends(user)):
    """Queue a ping event for this subscription only, delivered by the worker like any other."""
    _admin(u)
    with transaction() as db:
        sub = one(db, 'SELECT id,active FROM webhook_subscriptions WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
        if not sub:
            raise HTTPException(404, 'record_not_found')
        if not sub['active']:
            raise HTTPException(409, 'webhook_inactive')
        event, clock = uid(), int(time.time())
        db.execute("INSERT INTO outbox_events(id,tenant_id,event_type,resource_id,payload,correlation_id,occurred_at) VALUES(?,?,'webhook.test',?,'{}',?,?)",
                   (event, u['tenant_id'], ident, REQUEST_ID.get(), clock))
        db.execute('INSERT INTO webhook_deliveries(id,tenant_id,subscription_id,event_id,created_at) VALUES(?,?,?,?,?)', (uid(), u['tenant_id'], ident, event, clock))
        audit(db, u, 'webhook.test.queued', ident)
    return {'event_id': event}


@router.get('/api/v2/developer/webhooks/{ident}/deliveries')
def deliveries(ident: str, limit: int = Query(50, ge=1, le=100), u=Depends(user)):
    _admin(u)
    with transaction() as db:
        if not one(db, 'SELECT id FROM webhook_subscriptions WHERE id=? AND tenant_id=?', (ident, u['tenant_id'])):
            raise HTTPException(404, 'record_not_found')
        return rows(db, '''SELECT d.id,d.event_id,e.event_type,d.state,d.attempts,d.response_status,d.error,d.created_at,d.delivered_at,d.next_attempt
                           FROM webhook_deliveries d JOIN outbox_events e ON e.id=d.event_id WHERE d.subscription_id=? AND d.tenant_id=?
                           ORDER BY d.created_at DESC,d.id DESC LIMIT ?''', (ident, u['tenant_id'], limit))


@router.post('/api/v2/developer/deliveries/{ident}/retry')
def retry_delivery(ident: str, u=Depends(user)):
    _admin(u)
    with transaction() as db:
        if not db.execute("UPDATE webhook_deliveries SET state='pending',attempts=0,next_attempt=0,error='' WHERE id=? AND tenant_id=? AND state IN ('failed','cancelled') "
                          "AND subscription_id IN (SELECT id FROM webhook_subscriptions WHERE tenant_id=? AND active=1)", (ident, u['tenant_id'], u['tenant_id'])).rowcount:
            raise HTTPException(409, 'delivery_not_retryable')
        audit(db, u, 'webhook.delivery.retried', ident)
    return {'ok': True}


# ---------------------------------------------------------------- API keys

class NewKey(Input):
    name: Tiny
    scopes: list[Literal[SCOPES]] = Field(min_length=1, max_length=len(SCOPES))


def _hash(secret):
    return hashlib.sha256(secret.encode()).hexdigest()


@router.get('/api/v2/developer/api-keys')
def api_keys(u=Depends(user)):
    _admin(u)
    with transaction() as db:
        found = rows(db, '''SELECT k.id,k.name,k.prefix,k.scopes,k.created_at,k.last_used_at,k.revoked_at,COALESCE(m.name,'') created_by
                            FROM api_keys k LEFT JOIN users m ON m.id=k.created_by WHERE k.tenant_id=? ORDER BY k.created_at DESC,k.id''', (u['tenant_id'],))
    for key in found:
        key['scopes'] = json.loads(key['scopes'])
    return found


@router.post('/api/v2/developer/api-keys', status_code=201)
def create_key(data: NewKey, u=Depends(user)):
    _admin(u)
    prefix = secrets.token_hex(4)
    secret = 'lbk_' + prefix + '_' + secrets.token_urlsafe(32)
    ident = uid()
    with transaction() as db:
        if db.execute('SELECT count(*) FROM api_keys WHERE tenant_id=? AND revoked_at IS NULL', (u['tenant_id'],)).fetchone()[0] >= MAX_KEYS:
            raise HTTPException(409, 'api_key_limit')
        db.execute('INSERT INTO api_keys(id,tenant_id,name,prefix,key_hash,scopes,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)',
                   (ident, u['tenant_id'], data.name, prefix, _hash(secret), json.dumps(sorted(set(data.scopes))), u['id'], int(time.time())))
        audit(db, u, 'api_key.created', ident, ','.join(sorted(set(data.scopes))))
    return {'id': ident, 'key': secret, 'prefix': prefix}


@router.post('/api/v2/developer/api-keys/{ident}/revoke')
def revoke_key(ident: str, u=Depends(user)):
    _admin(u)
    with transaction() as db:
        if not db.execute('UPDATE api_keys SET revoked_at=? WHERE id=? AND tenant_id=? AND revoked_at IS NULL', (int(time.time()), ident, u['tenant_id'])).rowcount:
            raise HTTPException(404, 'record_not_found')
        audit(db, u, 'api_key.revoked', ident)
    return {'ok': True}


@router.post('/api/v2/developer/api-keys/{ident}/rotate', status_code=201)
def rotate_key(ident: str, u=Depends(user)):
    """Revoke the key and issue a new one with the same name and scopes."""
    _admin(u)
    with transaction() as db:
        key = one(db, 'SELECT * FROM api_keys WHERE id=? AND tenant_id=? AND revoked_at IS NULL', (ident, u['tenant_id']))
        if not key:
            raise HTTPException(404, 'record_not_found')
        db.execute('UPDATE api_keys SET revoked_at=? WHERE id=?', (int(time.time()), ident))
        prefix = secrets.token_hex(4)
        secret = 'lbk_' + prefix + '_' + secrets.token_urlsafe(32)
        fresh = uid()
        db.execute('INSERT INTO api_keys(id,tenant_id,name,prefix,key_hash,scopes,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)',
                   (fresh, u['tenant_id'], key['name'], prefix, _hash(secret), key['scopes'], u['id'], int(time.time())))
        audit(db, u, 'api_key.rotated', ident, fresh)
    return {'id': fresh, 'key': secret, 'prefix': prefix}


def api_actor(scope):
    """Dependency for /api/public/v1: a valid, unrevoked key with this scope, in an active tenant."""
    def resolve(authorization: str = Header('')):
        token = authorization[7:].strip() if authorization[:7].lower() == 'bearer ' else ''
        if not token.startswith('lbk_') or len(token) > 120:
            raise HTTPException(401, 'api_key_required')
        clock = int(time.time())
        with transaction() as db:
            key = one(db, '''SELECT k.*,t.status FROM api_keys k JOIN tenants t ON t.id=k.tenant_id
                             WHERE k.key_hash=? AND k.revoked_at IS NULL''', (_hash(token),))
            if not key:
                raise HTTPException(401, 'api_key_invalid')
            if key['status'] == 'suspended':
                raise HTTPException(403, 'workspace_suspended')
            if scope not in json.loads(key['scopes']):
                raise HTTPException(403, 'api_key_scope_missing')
            from .security import limit
            limit(db, 'api-key:' + key['id'], 600, 60)
            from .entitlements import consume_api
            consume_api(db, key['tenant_id'])
            if not key['last_used_at'] or clock - key['last_used_at'] > 60:
                db.execute('UPDATE api_keys SET last_used_at=? WHERE id=?', (clock, key['id']))
        return {'id': key['created_by'], 'tenant_id': key['tenant_id'], 'role': 'api', 'api_key_id': key['id']}
    return resolve


# ---------------------------------------------------------------- public API v1

class PublicContact(Input):
    name: str = Field(min_length=1, max_length=200)
    phone: str = Field(min_length=4, max_length=40)
    email: str = Field(default='', max_length=254)
    tags: str = Field(default='', max_length=400)


def _page(before):
    if not before:
        return None
    stamp, sep, ident = before.partition('|')
    if not sep or not stamp or not ident:
        raise HTTPException(422, 'invalid_cursor')
    return stamp, ident


@router.get('/api/public/v1/contacts')
def public_contacts(before: str = Query('', max_length=140), limit: int = Query(50, ge=1, le=100), u=Depends(api_actor('contacts:read'))):
    sql = """SELECT c.id,c.name,c.phone,c.tags,c.marketing_consent,c.created_at,COALESCE(p.stage,'new') stage,COALESCE(p.email,'') email
             FROM contacts c LEFT JOIN contact_profiles p ON p.contact_id=c.id WHERE c.tenant_id=?"""
    args = [u['tenant_id']]
    cursor = _page(before)
    if cursor:
        sql += ' AND (c.created_at,c.id)<(?,?)'
        args += list(cursor)
    with transaction() as db:
        items = rows(db, sql + ' ORDER BY c.created_at DESC,c.id DESC LIMIT ?', (*args, limit + 1))
    last = items[limit - 1] if len(items) > limit else None
    return {'data': items[:limit], 'next': last['created_at'] + '|' + last['id'] if last else None, 'request_id': REQUEST_ID.get()}


@router.get('/api/public/v1/contacts/{ident}')
def public_contact(ident: str, u=Depends(api_actor('contacts:read'))):
    with transaction() as db:
        found = one(db, """SELECT c.id,c.name,c.phone,c.tags,c.marketing_consent,c.created_at,COALESCE(p.stage,'new') stage,COALESCE(p.email,'') email
                           FROM contacts c LEFT JOIN contact_profiles p ON p.contact_id=c.id WHERE c.id=? AND c.tenant_id=?""", (ident, u['tenant_id']))
    if not found:
        raise HTTPException(404, 'record_not_found')
    return {'data': found, 'request_id': REQUEST_ID.get()}


@router.post('/api/public/v1/contacts', status_code=201)
def public_create_contact(data: PublicContact, u=Depends(api_actor('contacts:write'))):
    """Create a contact without marketing consent; an existing phone is a 409, never an overwrite."""
    number = phone(data.phone)
    address = email(data.email.strip()) if data.email.strip() else ''
    ident = uid()
    with transaction() as db:
        from .tags import canonical
        inserted = db.execute('INSERT INTO contacts(id,tenant_id,name,phone,tags,marketing_consent,created_at) VALUES(?,?,?,?,?,0,?) ON CONFLICT(tenant_id,phone) DO NOTHING',
                              (ident, u['tenant_id'], data.name.strip(), number, canonical(db, u['tenant_id'], data.tags), now())).rowcount
        if not inserted:
            raise HTTPException(409, 'contact_phone_exists')
        if address:
            db.execute("INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,'new',?,1,0)", (ident, address))
        from .flow_runtime import on_contact_created
        on_contact_created(db, u['tenant_id'], ident, 'api')
        audit(db, u, 'contact.created.api', ident)
    return {'data': {'id': ident}, 'request_id': REQUEST_ID.get()}


@router.get('/api/public/v1/conversations')
def public_conversations(before: str = Query('', max_length=140), limit: int = Query(50, ge=1, le=100), status: str = Query('', max_length=30),
                         u=Depends(api_actor('conversations:read'))):
    """Conversation metadata only; message content is not exposed through the key API."""
    sql = '''SELECT t.id,t.status,t.assignee_id,t.updated_at,t.created_at,a.channel,i.customer_id contact_id
             FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id JOIN service_accounts a ON a.id=i.account_id WHERE t.tenant_id=?'''
    args = [u['tenant_id']]
    if status:
        sql += ' AND t.status=?'
        args.append(status)
    cursor = _page(before)
    if cursor:
        if not cursor[0].isdigit():
            raise HTTPException(422, 'invalid_cursor')
        sql += ' AND (t.updated_at,t.id)<(?,?)'
        args += [int(cursor[0]), cursor[1]]
    with transaction() as db:
        items = rows(db, sql + ' ORDER BY t.updated_at DESC,t.id DESC LIMIT ?', (*args, limit + 1))
    last = items[limit - 1] if len(items) > limit else None
    return {'data': items[:limit], 'next': str(last['updated_at']) + '|' + last['id'] if last else None, 'request_id': REQUEST_ID.get()}
