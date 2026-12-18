"""Provider home: platform-wide aggregates for the service provider (counts and sums only, never payloads)."""
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from fastapi import Depends
from .db import transaction, rows, one
from .main import user, provider
from .service_api import router
from .service_health import platform_queue_counts

PERIODS = (7, 30, 90)
REVIEW_STATES = ('dead', 'failed', 'unknown', 'blocked', 'blocked_hold', 'rejected')
DAY = 86400


def _days(raw):
    try:
        days = int(raw)
    except (TypeError, ValueError):
        return 30
    return days if days in PERIODS else 30


def _series(counts, first, days):
    """counts: {day_index: value}; returns a list of `days` values ending today."""
    return [counts.get(first + i, 0) for i in range(days)]


def _iso_day(text):
    return int(datetime.fromisoformat(text[:10]).replace(tzinfo=timezone.utc).timestamp()) // DAY


def _money(value):
    return str(Decimal(value or 0).quantize(Decimal('0.01')))


@router.get('/api/admin/dashboard')
def dashboard(days: str = '30', u=Depends(user)):
    provider(u)
    days = _days(days)
    today = int(time.time()) // DAY
    first, before = today - days + 1, today - 2 * days + 1
    start_iso = datetime.fromtimestamp(before * DAY, timezone.utc).date().isoformat()
    with transaction() as db:
        tenants = rows(db, """SELECT t.id,t.name,t.status,t.created_at,s.status subscription,p.name plan,
            (SELECT max(m.created_at) FROM service_messages m WHERE m.tenant_id=t.id) last_activity
            FROM tenants t LEFT JOIN service_subscriptions s ON s.tenant_id=t.id LEFT JOIN service_plans p ON p.id=s.plan_id""")
        messages = rows(db, """SELECT created_at/86400 AS day,direction,count(*) AS count FROM service_messages
            WHERE created_at>=? AND direction IN ('in','out') GROUP BY created_at/86400,direction""", (before * DAY,))
        costs = rows(db, """SELECT substr(created_at,1,10) AS day,tenant_id,sum(CAST(NULLIF(estimated_usd,'') AS NUMERIC)) AS usd
            FROM agent_meter WHERE created_at>=? GROUP BY substr(created_at,1,10),tenant_id""", (start_iso,))
        channels = rows(db, 'SELECT DISTINCT tenant_id,channel FROM service_accounts')
        broken = rows(db, "SELECT DISTINCT a.tenant_id,t.name FROM service_accounts a JOIN tenants t ON t.id=a.tenant_id WHERE a.state='reauthorize' ORDER BY t.name")
        registrations = one(db, "SELECT count(*) AS count FROM service_registrations WHERE status='pending'")['count']
        support = one(db, "SELECT count(*) AS count FROM support_tickets WHERE status IN ('open','in_progress')")['count']
        queues = platform_queue_counts(db)

    names = {t['id']: t['name'] for t in tenants}
    created = {}
    for t in tenants:
        day = _iso_day(t['created_at'])
        created[day] = created.get(day, 0) + 1
    base = sum(n for d, n in created.items() if d < first)
    cumulative, running = [], base
    for i in range(days):
        running += created.get(first + i, 0)
        cumulative.append(running)
    new_now = sum(n for d, n in created.items() if d >= first)
    new_before = sum(n for d, n in created.items() if before <= d < first)

    inbound, outbound = {}, {}
    for m in messages:
        (inbound if m['direction'] == 'in' else outbound)[int(m['day'])] = m['count']
    totals = {d: inbound.get(d, 0) + outbound.get(d, 0) for d in set(inbound) | set(outbound)}
    msg_now = sum(n for d, n in totals.items() if d >= first)
    msg_before = sum(n for d, n in totals.items() if d < first)

    daily_cost, tenant_cost, cost_before = {}, {}, Decimal(0)
    for c in costs:
        usd, day = Decimal(str(c['usd'] or 0)), _iso_day(c['day'])
        if day >= first:
            daily_cost[day] = daily_cost.get(day, Decimal(0)) + usd
            tenant_cost[c['tenant_id']] = tenant_cost.get(c['tenant_id'], Decimal(0)) + usd
        else:
            cost_before += usd
    top = max((tid for tid, v in tenant_cost.items() if v > 0), key=tenant_cost.get, default=None)

    ring = {'trial': 0, 'paused': 0, 'none': 0, 'suspended': 0}
    for t in tenants:
        ring['suspended' if t['status'] == 'suspended' else (t['subscription'] or 'none')] += 1
    paused = sorted(t['name'] for t in tenants if t['subscription'] == 'paused' and t['status'] != 'suspended')

    by_tenant = {}
    for c in channels:
        by_tenant.setdefault(c['tenant_id'], []).append(c['channel'])
    ordered = sorted(tenants, key=lambda t: (t['last_activity'] or 0, t['created_at']), reverse=True)[:8]
    operations = sorted(({'queue': q, 'state': s, 'count': n} for q, states in queues.items()
                         for s, n in states.items() if s in REVIEW_STATES), key=lambda o: -o['count'])

    return {
        'period': {'days': days, 'start': datetime.fromtimestamp(first * DAY, timezone.utc).date().isoformat(),
                   'end': datetime.fromtimestamp(today * DAY, timezone.utc).date().isoformat()},
        'kpis': {
            'companies': {'value': sum(t['status'] == 'active' for t in tenants), 'total': len(tenants),
                          'previous': base, 'series': cumulative},
            'new_companies': {'value': new_now, 'previous': new_before, 'series': _series(created, first, days)},
            'messages': {'value': msg_now, 'previous': msg_before, 'series': _series(totals, first, days)},
            'ai_cost': {'value': _money(sum(daily_cost.values(), Decimal(0))), 'previous': _money(cost_before),
                        'series': [float(v) for v in _series(daily_cost, first, days)],
                        'top': {'id': top, 'name': names.get(top, '')} if top else None},
        },
        'trend': {'inbound': _series(inbound, first, days), 'outbound': _series(outbound, first, days), 'previous': msg_before},
        'subscriptions': ring,
        'attention': {
            'channels': {'count': len(broken), 'tenants': [b['name'] for b in broken][:3]},
            'failures': {'count': sum(o['count'] for o in operations)},
            'registrations': {'count': registrations},
            'support': {'count': support},
            'paused': {'count': len(paused), 'tenants': paused[:3]},
        },
        'companies': [{'id': t['id'], 'name': t['name'], 'status': t['status'], 'subscription': t['subscription'] or 'none',
                       'plan': t['plan'] or '', 'channels': sorted(by_tenant.get(t['id'], [])),
                       'last_activity': t['last_activity']} for t in ordered],
        'operations': operations[:6],
    }
