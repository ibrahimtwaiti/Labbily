"""Private attachment storage. No attachment is released before the server has validated it.

R12.2: files never pass through the application as Base64. The browser uploads straight to the private bucket with a
short-lived presigned PUT bound to one quarantine key and to the exact size, MIME type and SHA-256 it declared. The
server then checks the stored size and type and the content signature of the first bytes, streams the whole object
(bounded memory) to recompute its SHA-256, and refuses executable or active content (macros, PDF scripts, launch
actions). Only a validated object is copied to its released key; nothing else can be downloaded or sent.

Owner decision (2026-12-12): Labbily runs no external malware scanner. Validation is not a malware scan, so no state,
field or message says a file is "clean" or virus-free. Upload states: pending (authorized) -> checking -> ready
(validated, in a draft) -> attached (claimed by one message); rejected uploads are deleted, abandoned ones are swept.
Rows written before this decision may hold 'scanning' (treated as checking) or 'clean' (treated as attached)."""
import base64
import hashlib
import json
import re
import tempfile
import time
from urllib.parse import urlparse
import httpx
from fastapi import Depends, HTTPException
from .db import transaction, audit, uid, one, rows
from .main import user, text
from .security import permit
from .service_api import router, get
from . import media_policy as policy
from .runtime_configuration import value as configured_value

CHUNK = 1024 * 1024
UPLOAD_URL_SECONDS = 300
PENDING_PER_TICKET = 10
UPLOADS_PER_HOUR = 300
STALE_SECONDS = 3600
READY_SECONDS = 7 * 86400
SPOOL_MEMORY = 8 * CHUNK
# Kept for callers that validate small in-memory files (agent knowledge PDFs).
MAX_BYTES = policy.CEILING


def mpeg_frame(raw):
    return policy.mpeg_frame(raw)


def signature_ok(raw, mime):
    return policy.signature_ok(raw[:policy.HEAD_BYTES], mime)


def bucket():
    return configured_value('LABBILY_MEDIA_BUCKET')


def endpoint():
    names = ['LABBILY_MEDIA_ENDPOINT', 'LABBILY_MEDIA_BUCKET', 'LABBILY_MEDIA_ACCESS_KEY_ID', 'LABBILY_MEDIA_SECRET_ACCESS_KEY']
    if any(not configured_value(n) for n in names):
        raise HTTPException(503, 'private_media_storage_not_configured')
    url = configured_value(names[0]); host = urlparse(url)
    if host.scheme != 'https' or not host.hostname or not host.hostname.endswith('.r2.cloudflarestorage.com') or host.username or host.password or host.port not in (None, 443):
        raise HTTPException(503, 'invalid_private_media_endpoint')
    return url


def client():
    import boto3
    from botocore.config import Config
    url = endpoint()
    # Path-style addressing keeps every presigned URL on the endpoint origin, the one origin the workspace CSP allows.
    return boto3.client('s3', endpoint_url=url, region_name='auto', aws_access_key_id=configured_value('LABBILY_MEDIA_ACCESS_KEY_ID'),
                        aws_secret_access_key=configured_value('LABBILY_MEDIA_SECRET_ACCESS_KEY'),
                        config=Config(signature_version='s3v4', s3={'addressing_style': 'path'}))


# 'at' is None until the first read: time.monotonic() counts from boot, so a 0.0 sentinel would hide the origin for
# the first minute after a cold start (fresh serverless instance) and the CSP would block every upload.
_ORIGIN = {'at': None, 'value': ''}


def upload_origin():
    """The bucket endpoint origin for the workspace CSP connect-src, or '' when storage is not configured."""
    now = time.monotonic()
    if _ORIGIN['at'] is None or now - _ORIGIN['at'] > 60:
        try:
            host = urlparse(endpoint()); _ORIGIN['value'] = 'https://' + host.hostname
        except Exception:
            _ORIGIN['value'] = ''
        _ORIGIN['at'] = now
    return _ORIGIN['value']


# A message-bound file. 'clean' is the pre-decision name of the same state.
ATTACHED = "('attached','clean')"
# Object metadata says what was checked, and that no malware scan ran.
VALIDATION_METADATA = {'validation': 'signature-sha256-active-content', 'malware-scan': 'not-performed'}


def inspect(chunks, mime, checksum, size, spool):
    """Stream a complete file into spool, recomputing size and SHA-256, then refuse active content. Raises 422."""
    total = 0; digest = hashlib.sha256()
    for part in chunks:
        total += len(part)
        if total > size:
            raise HTTPException(422, 'attachment_size_or_type_mismatch')
        digest.update(part); spool.write(part)
    if total != size:
        raise HTTPException(422, 'attachment_size_or_type_mismatch')
    if digest.hexdigest() != checksum:
        raise HTTPException(422, 'attachment_checksum_mismatch')
    problem = policy.content_problem(spool, mime)
    if problem:
        raise HTTPException(422, problem)
    spool.seek(0)


def validate(raw, mime, ceiling=None):
    if not raw or len(raw) > (ceiling or policy.inbound_limit(mime) or 0):
        raise HTTPException(413, 'attachment_too_large')
    if not policy.signature_ok(raw[:policy.HEAD_BYTES], mime):
        raise HTTPException(422, 'unsupported_or_mismatched_attachment_type')


def check_bytes(raw, mime):
    """Validate a small file already in memory (agent knowledge PDFs): size, signature, active content. No malware scan."""
    import io
    validate(raw, mime)
    problem = policy.content_problem(io.BytesIO(raw), mime)
    if problem:
        raise HTTPException(422, problem)
    return hashlib.sha256(raw).hexdigest()


def media_url(record):
    if record['scan_state'] not in ('attached', 'clean'):
        raise HTTPException(409, 'attachment_not_available')
    # Always a download, never rendered inline by the storage origin, and never cached by shared caches.
    return client().generate_presigned_url('get_object', Params={'Bucket': bucket(), 'Key': record['object_key'], 'ResponseContentType': record['mime_type'],
                                                                 'ResponseContentDisposition': 'attachment', 'ResponseCacheControl': 'private, no-store'}, ExpiresIn=120)


def released_key(tenant, mid, purpose):
    # Internal-note files live under their own prefix; dispatch refuses anything outside "attachments".
    return 'tenants/' + tenant + ('/notes/' if purpose == 'note' else '/attachments/') + mid


def sendable(record):
    return record['object_key'].startswith('tenants/' + record['tenant_id'] + '/attachments/')


def remove_object(storage, key):
    try:
        storage.delete_object(Bucket=bucket(), Key=key)
    except Exception:
        pass  # The sweep retries; a quarantine object is never readable by anyone.


@router.post('/api/v2/tickets/{ident}/uploads', status_code=201)
def authorize_upload(ident: str, data: dict, u=Depends(user)):
    """Authorize one direct upload: a presigned PUT for one quarantine key, exact size, type and checksum."""
    permit(u, 'inbox')
    mime = text(data, 'mime_type', 3, 120).lower(); purpose = data.get('purpose', 'reply')
    if purpose not in {'reply', 'note'}:
        raise HTTPException(422, 'invalid_upload_purpose')
    size = data.get('size_bytes'); checksum = data.get('sha256', '')
    if type(size) is not int or size < 1:
        raise HTTPException(422, 'invalid_upload_size')
    if not isinstance(checksum, str) or not re.fullmatch(r'[0-9a-f]{64}', checksum):
        raise HTTPException(422, 'invalid_upload_checksum')
    with transaction() as db:
        t = get(db, 'service_tickets', ident, u, True)
        identity = get(db, 'service_identities', t['identity_id'], u); account = get(db, 'service_accounts', identity['account_id'], u)
        ceiling = policy.limit(account['channel'], purpose, mime)
        if purpose=='reply' and account['channel']=='tiktok' and account['provider_id'].startswith('z:'):
            from . import zernio,zernio_tiktok
            bound=zernio.binding(db,u,account['id'])
            status=zernio_tiktok.status(db,bound,t,int(time.time()))
            if status['state']!='eligible' or not status['image']:
                raise HTTPException(409,'tiktok_image_unavailable')
            ceiling=zernio_tiktok.IMAGES.get(mime)
        if ceiling is None:
            raise HTTPException(415, 'unsupported_format_for_channel')
        if size > ceiling:
            raise HTTPException(413, 'attachment_too_large')
        # Fail before the browser sends any bytes when private storage is missing.
        storage = client()
        clock = int(time.time())
        open_uploads = one(db, "SELECT COUNT(*) n FROM service_media WHERE ticket_id=? AND tenant_id=? AND scan_state IN ('pending','pending-note','checking','scanning')", (ident, u['tenant_id']))['n']
        if open_uploads >= PENDING_PER_TICKET:
            raise HTTPException(429, 'too_many_pending_uploads')
        recent = one(db, "SELECT COUNT(*) n FROM service_media WHERE tenant_id=? AND created_at>? AND object_key LIKE 'quarantine/%'", (u['tenant_id'], clock - 3600))['n']
        if recent >= UPLOADS_PER_HOUR:
            raise HTTPException(429, 'upload_rate_limited')
        mid = uid(); key = 'quarantine/' + u['tenant_id'] + '/' + mid
        # The purpose travels with the row (pending or pending-note) and decides the released prefix.
        db.execute('INSERT INTO service_media VALUES(?,?,?,?,?,?,?,?,?)', (mid, u['tenant_id'], ident, key, mime, size, checksum, 'pending' if purpose == 'reply' else 'pending-note', clock))
        audit(db, u, 'service.attachment.authorized', mid, purpose)
    digest = base64.b64encode(bytes.fromhex(checksum)).decode()
    url = storage.generate_presigned_url('put_object', Params={'Bucket': bucket(), 'Key': key, 'ContentType': mime, 'ContentLength': size, 'ChecksumSHA256': digest}, ExpiresIn=UPLOAD_URL_SECONDS)
    return {'id': mid, 'url': url, 'method': 'PUT', 'headers': {'Content-Type': mime, 'x-amz-checksum-sha256': digest}, 'expires_in': UPLOAD_URL_SECONDS}


def owned_upload(db, mid, u, lock=False):
    m = get(db, 'service_media', mid, u, lock)
    get(db, 'service_tickets', m['ticket_id'], u)
    return m


def _reject(mid, key, storage, code, u):
    remove_object(storage, key)
    with transaction() as db:
        db.execute("UPDATE service_media SET scan_state='rejected' WHERE id=? AND scan_state='checking'", (mid,))
        audit(db, u, 'service.attachment.rejected', mid, code, 'rejected')
    raise HTTPException(422, code)


@router.post('/api/v2/uploads/{mid}/complete')
def complete_upload(mid: str, u=Depends(user)):
    """Validate and release an uploaded file. The response is the final state: ready, or an error code."""
    permit(u, 'inbox')
    with transaction() as db:
        m = owned_upload(db, mid, u, True)
        if m['scan_state'] == 'ready':
            return {'id': mid, 'state': 'ready', 'mime_type': m['mime_type'], 'size_bytes': m['size_bytes']}
        if m['scan_state'] not in {'pending', 'pending-note'}:
            raise HTTPException(409, 'upload_not_pending')
        purpose = 'note' if m['scan_state'] == 'pending-note' else 'reply'
        db.execute("UPDATE service_media SET scan_state='checking' WHERE id=?", (mid,))
    storage = client(); key = m['object_key']
    try:
        try:
            head = storage.head_object(Bucket=bucket(), Key=key)
        except Exception:
            raise HTTPException(409, 'upload_incomplete')
        etag = head.get('ETag', '')
        if int(head.get('ContentLength', -1)) != m['size_bytes'] or head.get('ContentType', '').split(';')[0].lower() != m['mime_type']:
            _reject(mid, key, storage, 'attachment_size_or_type_mismatch', u)
        first = storage.get_object(Bucket=bucket(), Key=key, Range='bytes=0-%d' % (policy.HEAD_BYTES - 1), IfMatch=etag)['Body'].read()
        if not policy.signature_ok(first, m['mime_type']):
            _reject(mid, key, storage, 'unsupported_or_mismatched_attachment_type', u)
        # The object read for validation, and the one copied below, must be the version measured above (If-Match).
        body = storage.get_object(Bucket=bucket(), Key=key, IfMatch=etag)['Body']
        with tempfile.SpooledTemporaryFile(max_size=SPOOL_MEMORY) as spool:
            try:
                inspect(body.iter_chunks(CHUNK), m['mime_type'], m['sha256'], m['size_bytes'], spool)
            except HTTPException as exc:
                if exc.status_code == 422:
                    _reject(mid, key, storage, str(exc.detail), u)
                raise
        target = released_key(m['tenant_id'], mid, purpose)
        storage.copy_object(Bucket=bucket(), Key=target, CopySource={'Bucket': bucket(), 'Key': key}, CopySourceIfMatch=etag,
                            MetadataDirective='REPLACE', ContentType=m['mime_type'], Metadata={'sha256': m['sha256'], **VALIDATION_METADATA})
    except HTTPException as exc:
        if exc.status_code != 422:
            # Transient (storage, incomplete upload): the quarantined object stays and "complete" can be retried.
            with transaction() as db:
                db.execute("UPDATE service_media SET scan_state=? WHERE id=? AND scan_state='checking'", ('pending-note' if purpose == 'note' else 'pending', mid))
        raise
    except Exception:
        with transaction() as db:
            db.execute("UPDATE service_media SET scan_state=? WHERE id=? AND scan_state='checking'", ('pending-note' if purpose == 'note' else 'pending', mid))
        raise HTTPException(503, 'attachment_storage_failed')
    remove_object(storage, key)
    with transaction() as db:
        if db.execute("UPDATE service_media SET scan_state='ready',object_key=?,created_at=? WHERE id=? AND scan_state='checking'", (target, int(time.time()), mid)).rowcount != 1:
            # Cancelled while checking: the released copy goes too.
            remove_object(storage, target)
            raise HTTPException(409, 'upload_cancelled')
        audit(db, u, 'service.attachment.released', mid, purpose)
    return {'id': mid, 'state': 'ready', 'mime_type': m['mime_type'], 'size_bytes': m['size_bytes']}


@router.delete('/api/v2/uploads/{mid}')
def cancel_upload(mid: str, u=Depends(user)):
    """Cancel or remove a draft attachment. A file a message already uses cannot be removed here."""
    permit(u, 'inbox')
    with transaction() as db:
        m = owned_upload(db, mid, u, True)
        if m['scan_state'] in ('attached', 'clean'):
            raise HTTPException(409, 'attachment_in_use')
        db.execute('DELETE FROM service_media WHERE id=?', (mid,))
        audit(db, u, 'service.attachment.removed', mid)
    try:
        remove_object(client(), m['object_key'])
    except HTTPException:
        pass
    return {'ok': True}


def claim(db, record_id, ticket, direction):
    """Attach a ready upload to exactly one message (duplicate sends fail) and return it with its kind."""
    m = one(db, "SELECT * FROM service_media WHERE id=? AND tenant_id=? AND ticket_id=? AND scan_state='ready'", (record_id, ticket['tenant_id'], ticket['id']))
    if not m:
        raise HTTPException(409, 'attachment_unavailable')
    if direction == 'out' and not sendable(m):
        # A file uploaded for an internal note never goes to the customer.
        raise HTTPException(422, 'internal_attachment_not_sendable')
    db.execute("UPDATE service_media SET scan_state='attached' WHERE id=? AND scan_state='ready'", (m['id'],))
    return {**m, 'scan_state': 'attached'}


def sweep_uploads():
    """Delete abandoned, cancelled-midway and rejected uploads, and draft files never sent within a week."""
    clock = int(time.time())
    with transaction() as db:
        stale = rows(db, """SELECT id,object_key FROM service_media WHERE (scan_state IN ('pending','pending-note','checking','scanning','rejected') AND created_at<?)
                            OR (scan_state='ready' AND created_at<?) ORDER BY created_at LIMIT 20""", (clock - STALE_SECONDS, clock - READY_SECONDS))
    if not stale:
        return False
    try:
        storage = client()
    except HTTPException:
        storage = None
    for item in stale:
        if storage:
            remove_object(storage, item['object_key'])
        with transaction() as db:
            db.execute("DELETE FROM service_media WHERE id=? AND scan_state NOT IN " + ATTACHED, (item['id'],))
    return True


@router.get('/api/v2/attachments/{ident}/download')
def download(ident: str, u=Depends(user)):
    permit(u, 'inbox')
    with transaction() as db:
        m = get(db, 'service_media', ident, u); get(db, 'service_tickets', m['ticket_id'], u); audit(db, u, 'service.attachment.downloaded', ident)
    return {'url': media_url(m), 'expires_in': 120}


def fetch_provider_media(account, descriptor, spool):
    """Stream a signed-event attachment from provider-controlled HTTPS hosts into a bounded spool file."""
    import ipaddress
    import socket
    from . import service as s
    if (account.get('provider_id') or '').startswith('z:'):
        raise HTTPException(409, 'external_media_disabled')
    headers = {}; expected = ''; url = descriptor.get('url', '')
    if account['channel'] == 'whatsapp':
        provider_mid = descriptor.get('id', '')
        if not re.fullmatch(r'[0-9]+', provider_mid):
            raise HTTPException(422, 'invalid_provider_media_id')
        response = s.provider_request({**account, 'provider_id': provider_mid}, 'GET', '?phone_number_id=' + account['provider_id'])
        if response.status_code != 200:
            raise HTTPException(502, 'provider_media_metadata_unavailable')
        meta = response.json(); url = meta.get('url', ''); expected = meta.get('sha256', '')
        if str(meta.get('id')) != provider_mid:
            raise HTTPException(422, 'provider_media_id_mismatch')
        if int(meta.get('file_size', 0)) > policy.CEILING:
            raise HTTPException(413, 'attachment_too_large')
        if descriptor.get('sha256') and expected != descriptor['sha256']:
            raise HTTPException(422, 'provider_media_checksum_mismatch')
        headers = {'Authorization': 'Bearer ' + s.token(account)}
    host = urlparse(url); name = host.hostname or ''
    allowed = (name == 'lookaside.fbsbx.com') if account['channel'] == 'whatsapp' else any(name.endswith('.' + d) for d in ('cdninstagram.com', 'fbcdn.net', 'fbsbx.com'))
    if not allowed or host.scheme != 'https' or host.port not in (None, 443) or host.username or host.password:
        raise HTTPException(422, 'untrusted_provider_media_url')
    addresses = socket.getaddrinfo(name, 443, type=socket.SOCK_STREAM)
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise HTTPException(422, 'nonpublic_provider_media_host')
    size = 0; digest = hashlib.sha256(); head = b''
    with httpx.stream('GET', url, headers=headers, timeout=httpx.Timeout(60, connect=5), follow_redirects=False) as response:
        if response.status_code != 200:
            raise HTTPException(502, 'provider_media_download_failed')
        mime = response.headers.get('content-type', '').split(';')[0].lower()
        ceiling = policy.inbound_limit(mime)
        if ceiling is None:
            raise HTTPException(422, 'unsupported_or_mismatched_attachment_type')
        for chunk in response.iter_bytes(CHUNK):
            size += len(chunk)
            if size > ceiling:
                raise HTTPException(413, 'attachment_too_large')
            if len(head) < policy.HEAD_BYTES:
                head += chunk[:policy.HEAD_BYTES - len(head)]
            digest.update(chunk); spool.write(chunk)
    if not size or not policy.signature_ok(head, mime):
        raise HTTPException(422, 'unsupported_or_mismatched_attachment_type')
    if expected and expected not in {digest.hexdigest(), base64.b64encode(digest.digest()).decode()}:
        raise HTTPException(422, 'provider_media_checksum_mismatch')
    spool.seek(0)
    return mime, size, digest.hexdigest()


def process_media():
    from .db import postgres
    job = None
    try:
        with transaction() as db:
            job = one(db, "SELECT * FROM service_media_jobs WHERE state='pending' AND next_attempt<=? ORDER BY id LIMIT 1" + (' FOR UPDATE SKIP LOCKED' if postgres() else ''), (int(time.time()),))
            if not job:
                return False
            m = one(db, 'SELECT * FROM service_messages WHERE id=?', (job['message_id'],))
            # Serialize redaction and media downloads on the ticket.
            db.execute('SELECT id FROM service_tickets WHERE id=?' + (' FOR UPDATE' if postgres() else ''), (m['ticket_id'],))
            a = one(db, "SELECT a.* FROM service_accounts a JOIN tenants t ON t.id=a.tenant_id WHERE a.id=? AND a.state!='disconnected' AND t.status!='suspended'", (job['account_id'],))
            if not a:
                raise HTTPException(409, 'account_unavailable')
            if (a.get('provider_id') or '').startswith('z:'):
                raise HTTPException(409, 'external_media_disabled')
            storage = client()
            # Bounded memory: the download spills to a temporary file past 8 MB and is streamed onwards from there.
            with tempfile.SpooledTemporaryFile(max_size=SPOOL_MEMORY) as spool:
                mime, size, checksum = fetch_provider_media(a, json.loads(job['descriptor']), spool)
                problem = policy.content_problem(spool, mime)
                if problem:
                    raise HTTPException(422, problem)
                spool.seek(0)
                key = 'tenants/' + job['tenant_id'] + '/attachments/' + job['id']
                storage.upload_fileobj(spool, bucket(), key, ExtraArgs={'ContentType': mime, 'Metadata': {'sha256': checksum, **VALIDATION_METADATA}})
            db.execute('INSERT INTO service_media VALUES(?,?,?,?,?,?,?,?,?)', (job['id'], job['tenant_id'], m['ticket_id'], key, mime, size, checksum, 'attached', int(time.time())))
            db.execute("UPDATE service_media_jobs SET state='complete',media_id=?,descriptor='{}',error='' WHERE id=?", (job['id'], job['id']))
            db.execute("UPDATE service_messages SET body='[مرفق جاهز للتنزيل الآمن]' WHERE id=?", (m['id'],))
            db.execute('UPDATE service_tickets SET version=version+1 WHERE id=?', (m['ticket_id'],))
        return True
    except Exception as exc:
        if not job:
            return False
        permanent = isinstance(exc, HTTPException) and exc.status_code in {409, 413, 422}
        code = str(exc.detail) if isinstance(exc, HTTPException) else 'provider_media_processing_failed'
        with transaction() as db:
            state = 'rejected' if permanent else 'dead' if job['attempts'] >= 4 else 'pending'
            db.execute('UPDATE service_media_jobs SET state=?,attempts=attempts+1,next_attempt=?,error=? WHERE id=? AND state=\'pending\'', (state, int(time.time()) + min(3600, 30 * 2 ** job['attempts']), code, job['id']))
            db.execute('UPDATE service_messages SET body=? WHERE id=?', ('[تعذر إتاحة المرفق: ' + code + ']', job['message_id']))
        return True


@router.post('/api/v2/media-jobs/{ident}/retry')
def retry_media(ident: str, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        j = get(db, 'service_media_jobs', ident, u)
        if j['state'] != 'dead':
            raise HTTPException(409, 'media_job_not_retryable')
        db.execute("UPDATE service_media_jobs SET state='pending',attempts=0,next_attempt=0 WHERE id=?", (ident,)); audit(db, u, 'service.media.retried', ident)
    return {'ok': True}
