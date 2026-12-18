"""Provider companies page: per-company aggregates (counts and sums only, never message bodies or secrets)."""
import json
import time
from datetime import datetime, timezone
from decimal import Decimal
from fastapi import Depends, HTTPException
from .db import transaction, rows, one
from .main import user, provider
from .service_api import router
from .channel_visibility import meta_visible
from .entitlements import DEFAULT, counts

DAY = 86400
DAYS = 30
META = ('whatsapp', 'instagram', 'messenger')
OPEN_SUPPORT = "('open','in_progress')"


def _money(value):
    return str(Decimal(value or 0).quantize(Decimal('0.01')))


def _window():
    today = int(time.time()) // DAY
    first = today - DAYS + 1
    since = datetime.fromtimestamp(first * DAY, timezone.utc).date().isoformat()
    return first, since


def _cost(db, since, tid=None):
    sql = "SELECT tenant_id,sum(CAST(NULLIF(estimated_usd,'') AS NUMERIC)) AS usd FROM agent_meter WHERE created_at>=?"
    args = (since,)
    if tid:
        sql, args = sql + ' AND tenant_id=?', (since, tid)
    return {r['tenant_id']: Decimal(str(r['usd'] or 0)) for r in rows(db, sql + ' GROUP BY tenant_id', args)}


@router.get('/api/admin/companies')
def companies(u=Depends(user)):
    provider(u)
    first, since = _window()
    month = datetime.now(timezone.utc).strftime('%Y-%m')
    with transaction() as db:
        tenants = rows(db, """SELECT t.id,t.name,t.status,t.created_at,s.status subscription,p.name plan,
            (SELECT max(m.created_at) FROM service_messages m WHERE m.tenant_id=t.id) last_activity
            FROM tenants t LEFT JOIN service_subscriptions s ON s.tenant_id=t.id LEFT JOIN service_plans p ON p.id=s.plan_id""")
        daily = rows(db, """SELECT tenant_id,created_at/86400 AS day,count(*) AS count FROM service_messages
            WHERE created_at>=? AND direction IN ('in','out') GROUP BY tenant_id,created_at/86400""", (first * DAY,))
        channels = rows(db, "SELECT DISTINCT tenant_id,channel FROM service_accounts WHERE state!='disconnected'")
        broken = {r['tenant_id'] for r in rows(db, "SELECT DISTINCT tenant_id FROM service_accounts WHERE state='reauthorize'")}
        users = {r['tenant_id']: r['count'] for r in rows(db, 'SELECT tenant_id,count(*) AS count FROM users WHERE active=1 AND tenant_id IS NOT NULL GROUP BY tenant_id')}
        support = {r['tenant_id']: r['count'] for r in rows(db, f'SELECT tenant_id,count(*) AS count FROM support_tickets WHERE status IN {OPEN_SUPPORT} GROUP BY tenant_id')}
        cost = _cost(db, since)

    series, by_channel = {}, {}
    for r in daily:
        series.setdefault(r['tenant_id'], {})[int(r['day'])] = r['count']
    for c in channels:
        by_channel.setdefault(c['tenant_id'], []).append(c['channel'])
    out = []
    for t in tenants:
        days = series.get(t['id'], {})
        attention = [code for code, hit in (('channels', t['id'] in broken), ('paused', t['subscription'] == 'paused'),
                                            ('support', bool(support.get(t['id'])))) if hit]
        out.append({'id': t['id'], 'name': t['name'], 'status': t['status'], 'created_at': t['created_at'],
                    'subscription': t['subscription'] or 'none', 'plan': t['plan'] or '',
                    'channels': sorted(by_channel.get(t['id'], [])), 'users': users.get(t['id'], 0),
                    'messages': sum(days.values()), 'series': [days.get(first + i, 0) for i in range(DAYS)],
                    'ai_cost': _money(cost.get(t['id'])), 'last_activity': t['last_activity'],
                    'attention': attention, 'support': support.get(t['id'], 0)})
    out.sort(key=lambda c: (c['last_activity'] or 0, c['created_at']), reverse=True)
    summary = {'total': len(out), 'active': sum(c['status'] == 'active' for c in out),
               'setup': sum(c['status'] == 'setup' for c in out), 'suspended': sum(c['status'] == 'suspended' for c in out),
               'attention': sum(bool(c['attention']) for c in out), 'new_month': sum(c['created_at'][:7] == month for c in out)}
    return {'summary': summary, 'companies': out}


def _source(account):
    if account['provider_id'].startswith('z:'):
        return 'zernio'
    return 'meta' if account['channel'] in META else 'direct'


@router.get('/api/admin/companies/{tid}')
def company(tid: str, u=Depends(user)):
    provider(u)
    first, since = _window()
    with transaction() as db:
        t = one(db, 'SELECT id,name,status,created_at FROM tenants WHERE id=?', (tid,))
        if not t:
            raise HTTPException(404, 'workspace_not_found')
        owner = one(db, "SELECT name FROM users WHERE tenant_id=? AND role='admin' ORDER BY created_at LIMIT 1", (tid,))
        sub = one(db, """SELECT s.status,s.snapshot,p.name plan,p.message_limit FROM service_subscriptions s
            JOIN service_plans p ON p.id=s.plan_id WHERE s.tenant_id=?""", (tid,))
        messages = one(db, """SELECT sum(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS now,
            sum(CASE WHEN created_at<? THEN 1 ELSE 0 END) AS before FROM service_messages
            WHERE tenant_id=? AND direction IN ('in','out') AND created_at>=?""", (first * DAY, first * DAY, tid, (first - DAYS) * DAY))
        month_start = int(datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0).timestamp())
        month_messages = one(db, "SELECT count(*) AS count FROM service_messages WHERE tenant_id=? AND direction IN ('in','out') AND created_at>=?",
                             (tid, month_start))['count']
        open_conversations = one(db, "SELECT count(*) AS count FROM service_tickets WHERE tenant_id=? AND status NOT IN ('resolved','closed')", (tid,))['count']
        accounts = rows(db, "SELECT id,channel,provider_id,label,state FROM service_accounts WHERE tenant_id=? AND state!='disconnected' ORDER BY created_at", (tid,))
        zernio = bool(one(db, 'SELECT 1 AS on_ FROM channel_profiles WHERE tenant_id=? AND enabled=1', (tid,)))
        used = counts(db, tid)
        from .agent_engine import limits, monthly_usage
        runs = {'used': monthly_usage(db, tid)['runs'], 'limit': limits(db, tid).get('monthly_runs', 0)}
        events = rows(db, """SELECT a.action,a.created_at,u.name actor_name FROM audit a LEFT JOIN users u ON u.id=a.actor_id
            WHERE (a.tenant_id IS NULL AND (a.entity_id=? OR a.detail=?
                   OR (a.action='provider.channel_visibility' AND ','||REPLACE(a.detail,':',',')||',' LIKE ?)))
               OR (a.tenant_id=? AND a.detail LIKE 'provider_delegated%')
            ORDER BY a.created_at DESC LIMIT 20""", (tid, tid, '%,' + tid + ',%', tid))
        cost = _cost(db, since, tid).get(tid)
    plan_limits = json.loads(sub['snapshot']).get('limits', {}) if sub else {}
    seats = {**DEFAULT, **plan_limits}['seats']
    return {
        'company': {**t, 'owner': owner['name'] if owner else ''},
        'subscription': {'status': sub['status'] if sub else 'none', 'plan': sub['plan'] if sub else '',
                         'message_limit': int(sub['message_limit']) if sub else 0},
        'kpis': {'messages': {'value': int(messages['now'] or 0), 'previous': int(messages['before'] or 0)},
                 'open_conversations': open_conversations, 'ai_cost': _money(cost), 'ai_runs': runs,
                 'seats': {'used': used['seats'], 'limit': seats}, 'month_messages': month_messages},
        'channels': [{'id': a['id'], 'channel': a['channel'], 'label': a['label'], 'state': a['state'], 'source': _source(a)} for a in accounts],
        'visibility': {'meta': meta_visible(tid), 'zernio': zernio},
        'events': events,
    }
