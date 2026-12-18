"""P15.4 B: "Your day" on the company Home. Counts for the signed-in member only, never message bodies or task titles."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from fastapi import Depends
from .db import transaction, one, tenant_zone
from .main import user
from .security import permit
from .service_api import router

INBOX_ROLES = "('admin','supervisor','sales')"


def _utc(moment):
    return moment.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


@router.get('/api/v2/home/today')
def home_today(u=Depends(user)):
    permit(u, 'inbox')
    tid, me = u['tenant_id'], u['id']
    with transaction() as db:
        zone = tenant_zone(db, tid)
        local = datetime.now(ZoneInfo(zone))
        start = local.replace(hour=0, minute=0, second=0, microsecond=0)
        clock, day_end = _utc(local), _utc(start + timedelta(days=1))
        # The inbox's own "mine" and "not replied" filters: assigned to me, not archived, last non-note message inbound.
        waiting = one(db, """SELECT count(*) AS n, MIN(last_in) AS oldest FROM (
                SELECT (SELECT m.direction FROM service_messages m WHERE m.ticket_id=t.id AND m.direction<>'note'
                        ORDER BY m.occurred_at DESC,m.created_at DESC,m.id DESC LIMIT 1) AS last_direction,
                       (SELECT MAX(m.occurred_at) FROM service_messages m WHERE m.ticket_id=t.id AND m.direction='in') AS last_in
                FROM service_tickets t WHERE t.tenant_id=? AND t.assignee_id=? AND t.archived_at IS NULL) AS mine
            WHERE last_direction='in'""", (tid, me))
        # Disjoint: overdue = already past due; today = still ahead before the end of the local day; next = the first of those.
        tasks = one(db, """SELECT
                SUM(CASE WHEN due_at>=? AND due_at<? THEN 1 ELSE 0 END) AS today,
                SUM(CASE WHEN due_at<? THEN 1 ELSE 0 END) AS overdue,
                MIN(CASE WHEN due_at>=? AND due_at<? THEN due_at END) AS next_at
            FROM tasks WHERE tenant_id=? AND owner_id=? AND status='open'""", (clock, day_end, clock, clock, day_end, tid, me))
        unread = one(db, 'SELECT count(*) AS n FROM notifications WHERE user_id=? AND read=0', (me,))
        team = one(db, f"""SELECT count(*) AS total, SUM(CASE WHEN accepting=1 THEN 1 ELSE 0 END) AS available
            FROM users WHERE tenant_id=? AND active=1 AND role IN {INBOX_ROLES}""", (tid,))
    return {'date': start.date().isoformat(), 'zone': zone,
            'conversations': {'waiting': int(waiting['n'] or 0), 'oldest_at': int(waiting['oldest']) if waiting['oldest'] is not None else None},
            'tasks': {'today': int(tasks['today'] or 0), 'overdue': int(tasks['overdue'] or 0), 'next_at': tasks['next_at']},
            'notifications': {'unread': int(unread['n'])},
            'team': {'available': int(team['available'] or 0), 'total': int(team['total'])}}
