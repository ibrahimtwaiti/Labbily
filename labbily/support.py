"""WS-12 Labbily support tickets.

Workspace members open problem, improvement and feature tickets for the Labbily
provider team and follow their status. Members see their own tickets; workspace
admins see every ticket of their organization; the provider desk sees all tickets
but nothing else of a tenant. Attachments are screenshots: they are decoded,
re-encoded as JPEG (which drops metadata and any embedded payload), size-limited
and stored with the ticket, so no extra storage service is needed.
"""
import base64
import secrets
import time
from typing import Literal

from fastapi import Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import Field

from .access_policy import notify
from .agent_api import Input
from .db import audit, one, rows, transaction, uid
from .main import user
from .security import limit
from .service_api import router

KINDS = Literal['problem', 'improvement', 'feature']
STATUSES = ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')
MAX_ATTACHMENTS_PER_MESSAGE = 3
MAX_ATTACHMENTS_PER_TICKET = 10
ATTACH_WINDOW_SECONDS = 15 * 60


def _ms():
    # Messages keep millisecond times so a conversation keeps its order within one second.
    return int(time.time() * 1000)


class NewTicket(Input):
    kind: KINDS
    subject: str = Field(min_length=4, max_length=140)
    body: str = Field(min_length=10, max_length=5000)


class Reply(Input):
    body: str = Field(min_length=1, max_length=5000)


class StatusChange(Input):
    status: Literal['open', 'in_progress', 'waiting_customer', 'resolved', 'closed']
    revision: int = Field(ge=0)


class Attachment(Input):
    message_id: str = Field(min_length=1, max_length=120)
    base64: str = Field(min_length=4, max_length=2_200_000)


def _provider(u):
    return u['role'] == 'provider'


def _ticket(db, ident, u, lock=False):
    """Load a ticket the caller may see, or 404 (never 403, so ids are not confirmed)."""
    suffix = ' FOR UPDATE' if lock and _postgres() else ''
    if _provider(u):
        row = one(db, 'SELECT * FROM support_tickets WHERE id=?' + suffix, (ident,))
    else:
        row = one(db, 'SELECT * FROM support_tickets WHERE id=? AND tenant_id=?' + suffix, (ident, u['tenant_id']))
        if row and u['role'] != 'admin' and row['requester_id'] != u['id']:
            row = None
    if not row:
        raise HTTPException(404, 'record_not_found')
    return row


def _postgres():
    from .db import postgres
    return postgres()


def _clean(text):
    return text.replace('\x00', '').strip()


def _provider_ids(db):
    return [r['id'] for r in rows(db, "SELECT id FROM users WHERE role='provider' AND tenant_id IS NULL AND active=1")]


@router.get('/api/v2/support/tickets')
def list_tickets(status: str = Query('', max_length=20), u=Depends(user)):
    if status and status not in STATUSES:
        raise HTTPException(422, 'unknown_status')
    sql = ('SELECT s.id,s.reference,s.kind,s.subject,s.status,s.revision,s.created_at,s.updated_at,s.requester_id,r.name requester,'
           't.name workspace FROM support_tickets s JOIN users r ON r.id=s.requester_id JOIN tenants t ON t.id=s.tenant_id WHERE 1=1')
    args = []
    if not _provider(u):
        if not u['tenant_id']:
            raise HTTPException(403, 'هذه العملية للشركات')
        sql += ' AND s.tenant_id=?'
        args.append(u['tenant_id'])
        if u['role'] != 'admin':
            sql += ' AND s.requester_id=?'
            args.append(u['id'])
    if status:
        sql += ' AND s.status=?'
        args.append(status)
    with transaction() as db:
        found = rows(db, sql + ' ORDER BY s.updated_at DESC,s.id LIMIT 200', args)
    if not _provider(u):
        for row in found:
            row.pop('workspace')
    return found


@router.post('/api/v2/support/tickets', status_code=201)
def create_ticket(data: NewTicket, u=Depends(user)):
    if _provider(u) or not u['tenant_id']:
        raise HTTPException(403, 'هذه العملية للشركات')
    with transaction() as db:
        limit(db, 'support:' + u['id'], 20, 3600)
    clock = int(time.time())
    ident, message = uid(), uid()
    reference = 'LB-' + secrets.token_hex(4).upper()
    with transaction() as db:
        db.execute('INSERT INTO support_tickets(id,tenant_id,requester_id,reference,kind,subject,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,0,?,?)',
                   (ident, u['tenant_id'], u['id'], reference, data.kind, _clean(data.subject), 'open', clock, clock))
        db.execute("INSERT INTO support_messages(id,ticket_id,tenant_id,author_id,side,body,created_at) VALUES(?,?,?,?,'customer',?,?)",
                   (message, ident, u['tenant_id'], u['id'], _clean(data.body), _ms()))
        for provider_id in _provider_ids(db):
            notify(db, provider_id, 'تذكرة دعم جديدة / New support ticket ' + reference, ident, 'support', 'support-new:' + ident)
        audit(db, u, 'support.ticket.created', ident, data.kind)
    return {'id': ident, 'reference': reference, 'message_id': message}


@router.get('/api/v2/support/tickets/{ident}')
def ticket_detail(ident: str, u=Depends(user)):
    with transaction() as db:
        ticket = _ticket(db, ident, u)
        messages = rows(db, 'SELECT m.id,m.side,m.body,m.created_at,m.author_id,COALESCE(a.name,\'\') author FROM support_messages m '
                            'LEFT JOIN users a ON a.id=m.author_id WHERE m.ticket_id=? ORDER BY m.created_at,m.id', (ident,))
        files = rows(db, 'SELECT id,message_id,size_bytes FROM support_attachments WHERE ticket_id=? ORDER BY created_at,id', (ident,))
        requester = one(db, 'SELECT name FROM users WHERE id=?', (ticket['requester_id'],))
    for message in messages:
        message['created_at'] //= 1000
        message['attachments'] = [f for f in files if f['message_id'] == message['id']]
        if not _provider(u) and message['side'] == 'provider':
            # Customers see the Labbily team, not individual operator accounts.
            message['author'] = 'Labbily'
            message['author_id'] = None
    ticket['requester'] = requester['name'] if requester else ''
    return {'ticket': ticket, 'messages': messages}


@router.post('/api/v2/support/tickets/{ident}/messages', status_code=201)
def reply(ident: str, data: Reply, u=Depends(user)):
    with transaction() as db:
        limit(db, 'support-reply:' + u['id'], 60, 3600)
    clock = int(time.time())
    message = uid()
    with transaction() as db:
        ticket = _ticket(db, ident, u, True)
        if ticket['status'] == 'closed':
            raise HTTPException(409, 'support_ticket_closed')
        side = 'provider' if _provider(u) else 'customer'
        # A customer reply re-opens a ticket waiting on them or marked resolved.
        status = ticket['status']
        if side == 'customer' and status in ('waiting_customer', 'resolved'):
            status = 'open'
        db.execute('INSERT INTO support_messages(id,ticket_id,tenant_id,author_id,side,body,created_at) VALUES(?,?,?,?,?,?,?)',
                   (message, ident, ticket['tenant_id'], u['id'], side, _clean(data.body), _ms()))
        db.execute('UPDATE support_tickets SET status=?,revision=revision+1,updated_at=? WHERE id=?', (status, clock, ident))
        if side == 'provider':
            notify(db, ticket['requester_id'], 'رد جديد من دعم Labbily / New reply from Labbily support ' + ticket['reference'], ident, 'support', 'support-reply:' + message)
        else:
            for provider_id in _provider_ids(db):
                notify(db, provider_id, 'رد العميل على ' + ticket['reference'] + ' / Customer replied', ident, 'support', 'support-reply:' + message)
        audit(db, u, 'support.message.created', ident, side)
    return {'id': message, 'status': status, 'revision': ticket['revision'] + 1}


@router.put('/api/v2/support/tickets/{ident}/status')
def change_status(ident: str, data: StatusChange, u=Depends(user)):
    with transaction() as db:
        ticket = _ticket(db, ident, u, True)
        if ticket['revision'] != data.revision:
            raise HTTPException(409, 'ticket_changed_reload_before_action')
        # Customers may only close their own ticket or reopen a resolved one; the provider desk sets any status.
        if not _provider(u) and not (data.status == 'closed' or (data.status == 'open' and ticket['status'] == 'resolved')):
            raise HTTPException(403, 'support_status_reserved_for_labbily')
        if ticket['status'] == 'closed' and not _provider(u):
            raise HTTPException(409, 'support_ticket_closed')
        clock = int(time.time())
        db.execute('UPDATE support_tickets SET status=?,revision=revision+1,updated_at=? WHERE id=?', (data.status, clock, ident))
        if _provider(u):
            notify(db, ticket['requester_id'], 'تحديث حالة ' + ticket['reference'] + ' / Support ticket status updated', ident, 'support',
                   'support-status:' + ident + ':' + str(ticket['revision'] + 1))
        audit(db, u, 'support.ticket.status', ident, ticket['status'] + '->' + data.status)
    return {'ok': True, 'status': data.status, 'revision': ticket['revision'] + 1}


@router.post('/api/v2/support/tickets/{ident}/attachments', status_code=201)
def attach(ident: str, data: Attachment, u=Depends(user)):
    with transaction() as db:
        limit(db, 'support-file:' + u['id'], 30, 3600)
        ticket = _ticket(db, ident, u)
    from .workspace_operations import normalize_image
    try:
        content = normalize_image(data.base64)
    except HTTPException:
        raise HTTPException(422, 'support_attachment_must_be_image') from None
    size = len(base64.b64decode(content))
    clock = int(time.time())
    ident_file = uid()
    with transaction() as db:
        ticket = _ticket(db, ident, u, True)
        message = one(db, 'SELECT * FROM support_messages WHERE id=? AND ticket_id=?', (data.message_id, ident))
        # Files attach to the caller's own recent message, so nobody can add files to someone else's words.
        if not message or message['author_id'] != u['id'] or _ms() - message['created_at'] > ATTACH_WINDOW_SECONDS * 1000:
            raise HTTPException(404, 'record_not_found')
        if db.execute('SELECT count(*) FROM support_attachments WHERE message_id=?', (message['id'],)).fetchone()[0] >= MAX_ATTACHMENTS_PER_MESSAGE \
                or db.execute('SELECT count(*) FROM support_attachments WHERE ticket_id=?', (ident,)).fetchone()[0] >= MAX_ATTACHMENTS_PER_TICKET:
            raise HTTPException(409, 'support_attachment_limit')
        db.execute('INSERT INTO support_attachments(id,ticket_id,tenant_id,message_id,content,size_bytes,created_at) VALUES(?,?,?,?,?,?,?)',
                   (ident_file, ident, ticket['tenant_id'], message['id'], content, size, clock))
        audit(db, u, 'support.attachment.added', ident, ident_file)
    return {'id': ident_file, 'size_bytes': size}


@router.get('/api/v2/support/attachments/{ident}')
def attachment(ident: str, u=Depends(user)):
    with transaction() as db:
        row = one(db, 'SELECT * FROM support_attachments WHERE id=?', (ident,))
        if not row:
            raise HTTPException(404, 'record_not_found')
        _ticket(db, row['ticket_id'], u)
    return Response(base64.b64decode(row['content']), media_type='image/jpeg',
                    headers={'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline; filename="support-' + ident[:12] + '.jpg"',
                             'X-Content-Type-Options': 'nosniff'})
