"""P15.4 A: channel health for the company admin (own tenant only; counts and times, never message bodies or provider ids)."""
import time
from .provider_companies import _source
from fastapi import Depends, HTTPException
from .db import transaction, rows, one, audit
from .main import user
from .security import permit
from .service_api import router
from . import simulation

DAY = 86400
WEEK = 7
HISTORY = 14          # days of history before the quiet window
QUIET_HOURS = 48
STEADY_DAYS = 12      # inbound on at least this many of the HISTORY days makes silence notable
BROKEN_GRANTS = ('invalid', 'expired')


def _status(account, inbound_days, last_in, clock):
    if account['state'] == 'reauthorize' or account['grant'] in BROKEN_GRANTS:
        return 'broken'
    if account['state'] == 'unverified':
        return 'pending'
    if inbound_days >= STEADY_DAYS and (last_in is None or last_in < clock - QUIET_HOURS * 3600):
        return 'quiet'
    return 'ok'


@router.get('/api/v2/channel-health')
def channel_health(u=Depends(user)):
    permit(u, 'settings')
    tid, clock = u['tenant_id'], int(time.time())
    today = clock // DAY
    history_start = clock - QUIET_HOURS * 3600 - HISTORY * DAY
    week_start = (today - WEEK + 1) * DAY
    with transaction() as db:
        accounts = rows(db, """SELECT a.id,a.channel,a.label,a.state,a.provider_id,g.health AS grant_health
            FROM service_accounts a LEFT JOIN meta_grants g ON g.account_id=a.id AND g.tenant_id=a.tenant_id
            WHERE a.tenant_id=? AND a.state<>'disconnected' ORDER BY a.created_at,a.id""", (tid,))
        last = rows(db, """SELECT account_id,direction,MAX(occurred_at) AS at FROM service_messages
            WHERE tenant_id=? AND direction IN ('in','out') GROUP BY account_id,direction""", (tid,))
        # The day bucket is computed once in a subquery: PostgreSQL does not match two bound copies of the same expression.
        week = rows(db, """SELECT account_id,d,count(*) AS n FROM (SELECT account_id,(occurred_at-?)/86400 AS d FROM service_messages
            WHERE tenant_id=? AND direction IN ('in','out') AND occurred_at>=?) w GROUP BY account_id,d""",
                    (week_start, tid, week_start))
        steady = rows(db, """SELECT account_id,count(DISTINCT (occurred_at-?)/86400) AS days FROM service_messages
            WHERE tenant_id=? AND direction='in' AND occurred_at>=? AND occurred_at<? GROUP BY account_id""",
                      (history_start, tid, history_start, clock - QUIET_HOURS * 3600))
        tested = {r['entity_id'] for r in rows(db, "SELECT DISTINCT entity_id FROM audit WHERE tenant_id=? AND action='channel.test_message'", (tid,))}
    times = {(r['account_id'], r['direction']): int(r['at']) for r in last}
    series = {}
    for r in week:
        index = int(r['d'])
        if 0 <= index < WEEK:
            series.setdefault(r['account_id'], [0] * WEEK)[index] += int(r['n'])
    days = {r['account_id']: int(r['days']) for r in steady}
    summary = {'ok': 0, 'quiet': 0, 'broken': 0, 'pending': 0}
    result = []
    for a in accounts:
        last_in = times.get((a['id'], 'in'))
        status = _status({'state': a['state'], 'grant': a['grant_health']}, days.get(a['id'], 0), last_in, clock)
        summary[status] += 1
        points = series.get(a['id'], [0] * WEEK)
        result.append({'id': a['id'], 'channel': a['channel'], 'label': a['label'], 'status': status,
                       'source': _source({'provider_id': a['provider_id'] or '', 'channel': a['channel']}),
                       'last_inbound_at': last_in, 'last_outbound_at': times.get((a['id'], 'out')),
                       'week': points, 'week_total': sum(points),
                       # P15.4 C: the first-connection guide's last step. A simulated test message or any real inbound message.
                       'tested': a['id'] in tested or last_in is not None})
    return {'checked_at': clock, 'summary': summary, 'accounts': result, 'simulation': simulation.allowed()}


@router.post('/api/v2/channel-health/{account_id}/test')
def channel_test_message(account_id: str, u=Depends(user)):
    """Simulation only: confirms the path without sending anything to a provider or a customer."""
    permit(u, 'settings')
    with transaction() as db:
        account = one(db, "SELECT id FROM service_accounts WHERE id=? AND tenant_id=? AND state<>'disconnected'", (account_id, u['tenant_id']))
        if not account:
            raise HTTPException(404, 'account_not_found')
        if not simulation.allowed():
            raise HTTPException(409, 'simulation_only')
        audit(db, u, 'channel.test_message', account_id, 'simulated')
    return {'ok': True, 'simulated': True, 'at': int(time.time())}
