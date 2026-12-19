"""Self-service password reset (Blueprint V1.0 WS-02).

The response is identical for known and unknown addresses. Tokens are stored
only as digests, expire after 30 minutes, work once and are delivered through
the existing encrypted email outbox. Completing a reset revokes every session.
"""
import json
import secrets
import time

from fastapi import HTTPException, Request
from pydantic import Field, SecretStr

from .agent_api import Input
from .db import audit, one, transaction, uid
from .main import email
from .security import digest, hash_password, limit
from .service_api import router

RESET_SECONDS = 30 * 60


class ResetRequest(Input):
    email: str = Field(min_length=3, max_length=254)


class ResetComplete(Input):
    token: SecretStr
    password: SecretStr


@router.post('/api/auth/password-reset', status_code=202)
def request_reset(data: ResetRequest, request: Request):
    from .email_verification import configuration
    from .service_oauth import cipher
    _, origin = configuration()
    address = email(data.email.strip())
    with transaction() as db:
        limit(db, 'reset-ip:' + digest(request.client.host), 10, 3600)
        limit(db, 'reset-address:' + digest(address), 3, 3600)
    with transaction() as db:
        # Provider accounts and inactive or unverified members are not eligible.
        # One reset per identity; it is filed under one active membership (ADR-001). Provider identities are excluded.
        account = one(db, """SELECT u.id,i.email FROM identities i JOIN users u ON u.identity_id=i.id
            WHERE i.email=? AND u.active=1 AND u.tenant_id IS NOT NULL AND u.role<>'provider'
            AND NOT EXISTS (SELECT 1 FROM users p WHERE p.identity_id=i.id AND p.tenant_id IS NULL)
            ORDER BY u.created_at,u.id LIMIT 1""", (address,))
        if account:
            db.execute('DELETE FROM password_resets WHERE user_id IN (SELECT id FROM users WHERE identity_id=(SELECT id FROM identities WHERE email=?)) AND user_id<>?', (address, account['id']))
        if account:
            token = secrets.token_urlsafe(32)
            clock = int(time.time())
            db.execute('INSERT INTO password_resets(user_id,token_hash,expires_at,created_at) VALUES(?,?,?,?) '
                       'ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at,created_at=excluded.created_at',
                       (account['id'], digest(token), clock + RESET_SECONDS, clock))
            db.execute("UPDATE email_jobs SET state='superseded',ciphertext='' WHERE user_id=? AND kind='password_reset' AND state IN ('pending','retry','local')", (account['id'],))
            message = {'to': account['email'], 'url': origin + '/reset-password#' + token}
            db.execute("INSERT INTO email_jobs(id,user_id,ciphertext,created_at,kind) VALUES(?,?,?,?,'password_reset')",
                       (uid(), account['id'], cipher().encrypt(json.dumps(message).encode()).decode(), clock))
    return {'status': 'reset_requested_if_eligible'}


@router.post('/api/auth/password-reset/complete')
def complete_reset(data: ResetComplete, request: Request):
    token = data.token.get_secret_value()
    if not 32 <= len(token) <= 128:
        raise HTTPException(409, 'reset_expired_or_used')
    encoded = hash_password(data.password.get_secret_value())
    with transaction() as db:
        limit(db, 'reset-complete:' + digest(request.client.host), 20, 900)
    clock = int(time.time())
    with transaction() as db:
        row = one(db, "SELECT r.user_id,u.tenant_id,u.identity_id FROM password_resets r JOIN users u ON u.id=r.user_id WHERE r.token_hash=? AND r.expires_at>? AND u.active=1",
                  (digest(token), clock))
        # Deleting the row is the single-use claim; a concurrent replay deletes nothing.
        if not row or db.execute('DELETE FROM password_resets WHERE user_id=? AND token_hash=? AND expires_at>?',
                                 (row['user_id'], digest(token), clock)).rowcount != 1:
            raise HTTPException(409, 'reset_expired_or_used')
        from .identity import set_password
        set_password(db, row['identity_id'], encoded)
        db.execute("UPDATE email_jobs SET ciphertext='',state='used' WHERE user_id=? AND kind='password_reset'", (row['user_id'],))
        audit(db, {'id': row['user_id'], 'tenant_id': row['tenant_id']}, 'auth.password_reset', row['user_id'])
    return {'status': 'password_reset', 'next': '/login'}
