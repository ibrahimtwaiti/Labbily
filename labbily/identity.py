"""Platform identities and organization memberships (ADR-001, Blueprint D1).

An identity is the person: one email and one password for the platform.
Each row in ``users`` is a membership of that identity in one organization,
with its own role, active flag and id. Every tenant-scoped query keeps using
the membership row, so isolation rules did not change: a membership id never
belongs to two organizations. Sessions are bound to one membership; switching
organizations issues a new session for another membership of the same identity.
"""
from fastapi import HTTPException

from .db import now, one, rows, uid


def identity_by_email(db, address):
    return one(db, 'SELECT * FROM identities WHERE email=?', (address,))


def create_identity(db, address, name, password_hash):
    """Insert a new identity; returns its id, or None if the email is already registered."""
    ident = uid()
    inserted = db.execute('INSERT INTO identities(id,email,name,password_hash,created_at) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING',
                          (ident, address, name, password_hash, now())).rowcount
    return ident if inserted else None


def add_membership(db, identity_id, tenant_id, role, name, address, active=1, ident=None):
    """Create the membership row. The password lives only on the identity."""
    ident = ident or uid()
    inserted = db.execute('INSERT INTO users(id,tenant_id,email,name,password_hash,role,active,created_at,identity_id) VALUES(?,?,?,?,?,?,?,?,?) '
                          'ON CONFLICT(identity_id,tenant_id) DO NOTHING',
                          (ident, tenant_id, address, name, '', role, active, now(), identity_id)).rowcount
    if not inserted:
        raise HTTPException(409, 'already_a_member')
    return ident


def set_password(db, identity_id, password_hash):
    """Change the platform password and end every session of every membership."""
    db.execute('UPDATE identities SET password_hash=? WHERE id=?', (password_hash, identity_id))
    # Clear legacy per-row copies kept for rollback compatibility so no stale hash stays usable.
    db.execute("UPDATE users SET password_hash='' WHERE identity_id=?", (identity_id,))
    db.execute('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE identity_id=?)', (identity_id,))


def password_hash(db, user_row):
    found = one(db, 'SELECT password_hash FROM identities WHERE id=?', (user_row['identity_id'],))
    return found['password_hash'] if found else ''


def memberships(db, identity_id):
    return rows(db, """SELECT u.id,u.tenant_id,u.role,t.name AS workspace,t.status FROM users u JOIN tenants t ON t.id=u.tenant_id
        WHERE u.identity_id=? AND u.active=1 AND t.status IS NOT NULL AND t.status<>'suspended' ORDER BY t.name,u.tenant_id""", (identity_id,))


def login_membership(db, identity):
    """The membership a fresh login opens: the last used organization, else the oldest active one."""
    options = rows(db, """SELECT u.* FROM users u LEFT JOIN tenants t ON t.id=u.tenant_id
        WHERE u.identity_id=? AND u.active=1 AND (u.tenant_id IS NULL OR (t.status IS NOT NULL AND t.status<>'suspended'))
        ORDER BY CASE WHEN u.tenant_id=? THEN 0 ELSE 1 END, u.created_at, u.id""", (identity['id'], identity['last_tenant_id'] or ''))
    if options:
        return options[0]
    # Keep the existing behaviour for a suspended organization: login succeeds and requests answer 403.
    return one(db, 'SELECT * FROM users WHERE identity_id=? AND active=1 ORDER BY created_at,id LIMIT 1', (identity['id'],))


def retire_membership(db, user_id):
    """Detach a deleted membership from its person; drop the identity if nothing else uses it."""
    row = one(db, 'SELECT identity_id FROM users WHERE id=?', (user_id,))
    tombstone = uid()
    db.execute("INSERT INTO identities(id,email,name,password_hash,created_at) VALUES(?,?,'Deleted user','',?)",
               (tombstone, 'deleted-' + tombstone + '@invalid.example', now()))
    db.execute("UPDATE users SET identity_id=?,email=?,name='Deleted user',password_hash='',active=0 WHERE id=?",
               (tombstone, 'deleted-' + tombstone + '@invalid.example', user_id))
    if row and row['identity_id']:
        prune_identities(db, [row['identity_id']])


def prune_identities(db, identity_ids):
    for ident in set(i for i in identity_ids if i):
        if not one(db, 'SELECT id FROM users WHERE identity_id=? LIMIT 1', (ident,)):
            db.execute('DELETE FROM identities WHERE id=?', (ident,))


def create_account(db, ident, tenant_id, address, name, password_hash, role, created_at=None, active=1):
    """A new person with their first membership (signup, provider bootstrap, direct creation).

    The identity takes the membership id, as the migration did for existing users.
    Raises 409 when the email already belongs to an identity.
    """
    inserted = db.execute('INSERT INTO identities(id,email,name,password_hash,created_at) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING',
                          (ident, address, name, password_hash, created_at or now())).rowcount
    if not inserted:
        raise HTTPException(409, 'email_registered')
    db.execute('INSERT INTO users(id,tenant_id,email,name,password_hash,role,active,created_at,identity_id) VALUES(?,?,?,?,?,?,?,?,?)',
               (ident, tenant_id, address, name, '', role, active, created_at or now(), ident))
    return ident
