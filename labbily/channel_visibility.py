"""Which channel providers each company is offered. Hiding blocks new connections only: existing accounts keep working."""
from fastapi import HTTPException
from .db import rows, audit, now
from .runtime_configuration import value

MODES = ('all', 'selected', 'none')
KEYS = {'meta': ('LABBILY_META_VISIBILITY', 'LABBILY_META_VISIBLE_TENANTS', 'all'),
        'zernio': ('LABBILY_ZERNIO_VISIBILITY', 'LABBILY_ZERNIO_VISIBLE_TENANTS', 'selected')}


def mode(provider):
    key, _, default = KEYS[provider]
    current = value(key, default)
    return current if current in MODES else default


def listed(provider):
    return [t for t in (x.strip() for x in value(KEYS[provider][1]).split(',')) if t]


def meta_visible(tenant_id):
    current = mode('meta')
    return current == 'all' or (current == 'selected' and tenant_id in listed('meta'))


def require_meta(tenant_id):
    if not meta_visible(tenant_id):
        raise HTTPException(403, 'meta_hidden')


def store(db, key, text):
    from .service_oauth import cipher
    db.execute('INSERT INTO provider_configuration VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET '
               'ciphertext=excluded.ciphertext,updated_at=excluded.updated_at', (key, cipher().encrypt(text.encode()).decode(), now()))


def settings(db):
    from . import simulation
    enabled = [r['tenant_id'] for r in rows(db, 'SELECT tenant_id FROM channel_profiles WHERE enabled=1 ORDER BY tenant_id')]
    return {'meta': {'mode': mode('meta'), 'tenants': listed('meta')},
            'zernio': {'mode': mode('zernio'), 'tenants': enabled, 'available': simulation.allowed()}}


def choice(data, known):
    if not isinstance(data, dict) or set(data) - {'mode', 'tenants'} or data.get('mode') not in MODES:
        raise HTTPException(422, 'invalid_visibility')
    tenants = data.get('tenants', [])
    if not isinstance(tenants, list) or any(not isinstance(t, str) or t not in known for t in tenants):
        raise HTTPException(422, 'invalid_visibility_tenants')
    return data['mode'], sorted(set(tenants)) if data['mode'] == 'selected' else []


def save(db, actor, data):
    if not isinstance(data, dict) or not data or set(data) - set(KEYS):
        raise HTTPException(422, 'invalid_visibility')
    known = {r['id'] for r in rows(db, 'SELECT id FROM tenants')}
    plan = {p: choice(data[p], known) for p in data}
    if 'zernio' in plan:
        from .zernio import local_only
        local_only()
    for provider, (selected_mode, tenants) in plan.items():
        key, list_key, _ = KEYS[provider]
        store(db, key, selected_mode)
        store(db, list_key, ','.join(tenants))
        audit(db, actor, 'provider.channel_visibility', provider, selected_mode + ':' + ','.join(tenants))
    if 'zernio' in plan:
        from .zernio import apply
        selected_mode, tenants = plan['zernio']
        current = {r['tenant_id']: bool(r['enabled']) for r in rows(db, 'SELECT tenant_id,enabled FROM channel_profiles')}
        for tid in sorted(known):
            wanted = selected_mode == 'all' or tid in tenants
            if current.get(tid) != wanted and (wanted or tid in current):
                apply(db, actor, tid, wanted)
    return plan
