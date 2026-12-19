"""Tenant-owned channel bindings. Only the local simulator can supply observations."""
from dataclasses import dataclass
import json
import os
import time

from fastapi import HTTPException

from . import simulation
from .access_policy import INBOX_ROLES, can_use_account
from .channel_capabilities import Decision, Scope, capability_view
from .db import audit, now, one, uid
from .entitlements import capacity

PRIVATE = frozenset({'dm.read', 'dm.reply'})
PUBLIC = frozenset({'public.read', 'public.reply'})
REGISTRY = {
    'whatsapp': PRIVATE | {'template', 'media'}, 'instagram': PRIVATE | {'media'},
    'messenger': PRIVATE, 'telegram': PRIVATE, 'tiktok': PRIVATE | PUBLIC,
    'x': PRIVATE | PUBLIC, 'googlebusiness': frozenset({'review.read', 'review.reply', 'review.delete'}),
}
PLATFORMS = {'x': 'twitter', 'messenger': 'facebook'}
RUNTIME_REF = 'LABBILY_ZERNIO_RUNTIME_KEY'


def local_only():
    if not simulation.allowed():
        raise HTTPException(403, 'simulation_only')


def configure(db, actor, enabled):
    local_only()
    if not actor.get('provider_delegated'):
        raise HTTPException(403, 'provider_required')
    if type(enabled) is not bool:
        raise HTTPException(422, 'invalid_flag')
    tid = actor['tenant_id']
    apply(db, actor, tid, enabled)
    from .channel_visibility import mode, store
    if not enabled and mode('zernio') == 'all':
        store(db, 'LABBILY_ZERNIO_VISIBILITY', 'selected')
    return {'enabled': enabled, 'mode': 'simulation'}


def apply(db, actor, tid, enabled):
    """Set one company's Zernio switch; pausing also pauses its phone links. Audited only when it changes."""
    from .saas import lock_tenant
    lock_tenant(db,tid)
    changed = db.execute("""INSERT INTO channel_profiles(tenant_id,workspace_id,profile_id,enabled)
        VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET enabled=excluded.enabled,
        revision=channel_profiles.revision+1 WHERE channel_profiles.enabled<>excluded.enabled""",
        (tid, 'simulation', uid(), int(enabled))).rowcount
    if not enabled:
        db.execute("UPDATE channel_phone_links SET health='paused' WHERE tenant_id=?",(tid,))
    if changed:
        # Only the provider switches Zernio (configure and the visibility save), so the company's log names it (WS-13).
        audit(db, {**actor, 'tenant_id': tid, 'provider_delegated': True}, 'zernio.enable' if enabled else 'zernio.pause', tid)


def ensure_enabled(db, tid):
    """Lazy backfill: mode 'all' reaches companies created after it was saved. Only a company without a row is
    touched (one indexed read; no configuration read), so a company switched off is never re-enabled."""
    if one(db, 'SELECT 1 FROM channel_profiles WHERE tenant_id=?', (tid,)):
        return
    from .channel_visibility import mode
    if mode('zernio') == 'all' and simulation.allowed():
        db.execute("""INSERT INTO channel_profiles(tenant_id,workspace_id,profile_id,enabled) VALUES(?,?,?,1)
            ON CONFLICT(tenant_id) DO NOTHING""", (tid, 'simulation', uid()))


@dataclass(frozen=True)
class Observation:
    workspace: str
    profile: str
    external: str
    channel: str
    permissions: frozenset[str]


def bind(db, actor, observed):
    """Called only from verified server callback, never deserialize this from client fields."""
    local_only()
    if actor['role'] != 'admin':
        raise HTTPException(403, 'admin_required')
    tid = actor['tenant_id']
    profile = one(db, 'SELECT * FROM channel_profiles WHERE tenant_id=? AND enabled=1', (tid,))
    if not profile or (profile['workspace_id'], profile['profile_id']) != (observed.workspace, observed.profile):
        raise HTTPException(409, 'profile_mismatch')
    if (not observed.external or observed.channel not in REGISTRY
            or not observed.permissions <= REGISTRY[observed.channel]):
        raise HTTPException(422, 'unsupported_grants')
    capacity(db, tid, 'channel', observed.channel)
    aid = uid()
    db.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at)
                  VALUES(?,?,?,?,?,?,?,?)""",
               (aid, tid, observed.channel, 'z:'+aid, observed.channel, 'v1', 'verified', now()))
    result = db.execute("""INSERT INTO channel_bindings
        (account_id,tenant_id,workspace_id,profile_id,external_account,grant_version,permissions,verified_at,status)
        VALUES(?,?,?,?,?,1,?,?,'active') ON CONFLICT(workspace_id,external_account) DO NOTHING""",
        (aid, tid, observed.workspace, observed.profile, observed.external,
         json.dumps(sorted(observed.permissions)), int(time.time())))
    if result.rowcount != 1:
        raise HTTPException(409, 'account_claimed')
    audit(db, actor, 'zernio.bound', aid)
    return aid


def binding(db, user, aid):
    if user['role'] not in INBOX_ROLES:
        raise HTTPException(403, 'inbox_required')
    entry = one(db, """SELECT b.*, a.channel, a.state, p.enabled, p.revision
        FROM channel_bindings b JOIN service_accounts a ON a.id=b.account_id AND a.tenant_id=b.tenant_id
        JOIN channel_profiles p ON p.tenant_id=b.tenant_id JOIN tenants t ON t.id=b.tenant_id
        WHERE b.tenant_id=? AND b.account_id=? AND t.status!='suspended'""", (user['tenant_id'], aid))
    if not entry or not can_use_account(db, user['id'], user['role'], aid):
        raise HTTPException(404, 'record_not_found')
    return entry


def decision(entry, op):
    if not simulation.allowed():
        return 'forbidden'
    if not entry['enabled'] or entry['state'] != 'verified' or entry['status'] != 'active':
        return 'expired' if entry['status'] == 'expired' else 'forbidden'
    if op not in REGISTRY.get(entry['channel'], ()) or op not in json.loads(entry['permissions']):
        return 'missing_grant'
    return 'eligible'


def snapshot(db, user, aid, lang):
    entry = binding(db, user, aid)
    actions = {}
    for op in sorted(REGISTRY[entry['channel']]):
        scope = Scope(user['tenant_id'], aid, entry['grant_version'], op)
        result = Decision(scope, decision(entry, op), entry['verified_at'])
        actions[op] = capability_view(scope, result, lang=lang, manage=user['role']=='admin')
    return {'account': aid, 'channel': entry['channel'], 'revision': entry['revision'],
            'grant': entry['grant_version'], 'actions': actions}


def request(account, method, suffix, payload):
    # Never forward a Meta URL, recipient, payload or credential to another provider.
    # Live transport remains unavailable even when local-only is unset.
    if os.getenv('LABBILY_LOCAL_ONLY') == '1' or simulation.preview():
        raise HTTPException(503, 'provider_disabled_locally')
    raise HTTPException(403, 'zernio_external_not_authorized')


def simulate_read(db, user, aid, operation, transport):
    local_only()
    entry = binding(db, user, aid)
    paths = {'dm.read': 'conversations', 'public.read': 'comments', 'review.read': 'reviews'}
    if operation not in paths or decision(entry, operation) != 'eligible':
        raise HTTPException(403, 'operation_denied')
    return transport('GET', '/v1/inbox/' + paths[operation],
                     {'accountId': entry['external_account'],
                      'platform': PLATFORMS.get(entry['channel'], entry['channel'])})


def current_snapshot(tenant, account, generation, requested_tenant, requested_generation, response):
    """Discard out-of-order completions before a settings or composer state transition."""
    if (tenant, account, generation) == (requested_tenant, response['account'], requested_generation):
        return response
    return None
