"""Shared workspace access policy (Blueprint V1.0 P1b: WS-07, WS-08, WS-11).

One place decides which service tickets a member may see and who may be
assigned to them, so list, detail, stream, search, assignment and mentions
cannot drift apart.

* Channel grants (WS-08): an unrestricted channel account stays open to every
  inbox role, which preserves existing workspaces. Once an admin saves grants,
  the account is restricted: only workspace admins and the granted users or team
  members can reach it, even after every granted member has left.
* Team managers (WS-07): a supervisor who manages at least one team sees the
  tickets routed to those teams, tickets assigned to their members, and their
  own. A supervisor who manages no team keeps the tenant-wide view.
"""
import time
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import HTTPException

from .db import one, postgres, rows, uid, now, tenant_zone

UNRESTRICTED = {'admin', 'provider'}
INBOX_ROLES = ('admin', 'supervisor', 'sales')


def _grant_clause(account, user_param='?'):
    # An account is restricted once an admin saved grants for it; it stays restricted (admins only)
    # even if every granted member later leaves, until an admin clears the restriction.
    return (f"(NOT EXISTS (SELECT 1 FROM service_accounts ra WHERE ra.id={account} AND ra.grants_restricted=1)"
            f" OR EXISTS (SELECT 1 FROM workspace_channel_grants g WHERE g.account_id={account} AND"
            f" ((g.subject_type='user' AND g.subject_id={user_param}) OR (g.subject_type='team' AND g.subject_id IN"
            f" (SELECT team_id FROM workspace_team_members WHERE user_id={user_param})))))")


def channel_scope(u, account='a'):
    """Restrict account labels and activity, including accounts with no tickets."""
    if u['role'] in UNRESTRICTED:
        return '', []
    return ' AND ' + _grant_clause(account + '.id'), [u['id'], u['id']]


def managed_team_scope(u, ticket='t'):
    """Team restriction for supervisors, applied in addition to channel grants."""
    sql, args = '', []
    if u['role'] == 'supervisor':
        sql += (f" AND (NOT EXISTS (SELECT 1 FROM workspace_teams mt WHERE mt.manager_id=? AND mt.tenant_id={ticket}.tenant_id)"
                f" OR {ticket}.assignee_id=?"
                f" OR {ticket}.team IN (SELECT name FROM workspace_teams WHERE manager_id=? AND tenant_id={ticket}.tenant_id)"
                f" OR {ticket}.assignee_id IN (SELECT m.user_id FROM workspace_team_members m JOIN workspace_teams w ON w.id=m.team_id"
                f" WHERE w.manager_id=? AND w.tenant_id={ticket}.tenant_id))")
        args += [u['id']] * 4
    return sql, args


def ticket_scope(u, ticket='t', account='a'):
    """SQL fragment (starting with AND) restricting tickets to the member's policy scope."""
    channels, channel_args = channel_scope(u, account)
    teams, team_args = managed_team_scope(u, ticket)
    return channels + teams, channel_args + team_args


def require_ticket(db, u, ticket_id):
    """Raise 404 when the ticket exists but is outside the member's channel/team scope."""
    sql, args = ticket_scope(u)
    if not sql:
        return
    found = db.execute('SELECT t.id FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id '
                       'JOIN service_accounts a ON a.id=i.account_id WHERE t.id=? AND t.tenant_id=?' + sql,
                       (ticket_id, u['tenant_id'], *args)).fetchone()
    if not found:
        raise HTTPException(404, 'record_not_found')


def can_use_account(db, user_id, role, account_id):
    if role in UNRESTRICTED:
        return True
    return db.execute('SELECT 1 WHERE ' + _grant_clause('?', '?'),
                      (account_id, account_id, user_id, user_id)).fetchone() is not None


def require_identity_access(db, u, identity):
    """Consent is identity-wide. Check the live channel and assignment or managed team."""
    if identity['tenant_id'] != u['tenant_id'] or not can_use_account(
            db, u['id'], u['role'], identity['account_id']):
        raise HTTPException(404, 'record_not_found')
    args = (u['tenant_id'], identity['id'])
    query = 'SELECT 1 FROM service_tickets t WHERE t.tenant_id=? AND t.identity_id=?'
    if u['role'] == 'sales':
        if not db.execute(query + ' AND t.assignee_id=?', (*args, u['id'])).fetchone():
            raise HTTPException(403, 'identity_not_assigned')
    elif u['role'] == 'supervisor':
        scope, params = managed_team_scope(u)
        if not db.execute(query + scope, (*args, *params)).fetchone():
            raise HTTPException(404, 'record_not_found')


def ticket_account(db, ticket_id):
    row = one(db, 'SELECT i.account_id FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id WHERE t.id=?', (ticket_id,))
    return row['account_id'] if row else None


def open_load(db, user_id):
    if postgres():
        db.execute('SELECT id FROM users WHERE id=? FOR UPDATE', (user_id,))
    return db.execute("SELECT count(*) FROM service_tickets WHERE assignee_id=? AND status NOT IN ('closed','resolved')", (user_id,)).fetchone()[0]


def member_limit(member, max_active):
    """R11: a member's own conversation limit lowers the organization's maximum, never raises it."""
    own = member.get('conversation_limit') or 0
    return min(max_active, own) if own > 0 else max_active


def route_to_team(db, tenant_id, team, account_id, max_active):
    """Pick an eligible member of a routing team, or None (ticket stays unassigned).

    The team row is locked so concurrent routings advance the round-robin
    cursor one at a time; each candidate's load is re-read under its own lock.
    """
    if postgres():
        db.execute('SELECT id FROM workspace_teams WHERE id=? FOR UPDATE', (team['id'],))
        team = one(db, 'SELECT * FROM workspace_teams WHERE id=?', (team['id'],))
    if not team['accepts_chats'] or team['routing'] not in {'round_robin', 'least_loaded'}:
        return None
    members = rows(db, """SELECT u.id,u.role,u.conversation_limit,COUNT(t.id) load FROM workspace_team_members m
        JOIN users u ON u.id=m.user_id AND u.tenant_id=? AND u.active=1 AND u.accepting=1 AND u.role IN ('admin','supervisor','sales')
        LEFT JOIN service_tickets t ON t.assignee_id=u.id AND t.status NOT IN ('closed','resolved')
        WHERE m.team_id=? AND m.available=1 GROUP BY u.id,u.role,u.conversation_limit ORDER BY u.id""", (tenant_id, team['id']))
    if team['routing'] == 'least_loaded':
        members.sort(key=lambda m: (m['load'], m['id']))
    else:
        after = [m for m in members if m['id'] > team['rr_cursor']]
        members = after + [m for m in members if m['id'] <= team['rr_cursor']]
    for member in members:
        if not can_use_account(db, member['id'], member['role'], account_id):
            continue
        if open_load(db, member['id']) >= member_limit(member, max_active):
            continue
        if team['routing'] == 'round_robin':
            db.execute('UPDATE workspace_teams SET rr_cursor=? WHERE id=?', (member['id'], team['id']))
        return member['id']
    return None


def team_for(db, tenant_id, name):
    return one(db, 'SELECT * FROM workspace_teams WHERE tenant_id=? AND name=?', (tenant_id, name))


# ---- WS-11 notifications ------------------------------------------------
def _quiet(pref, clock, zone='Asia/Riyadh'):
    start, end = pref['quiet_start'], pref['quiet_end']
    if start is None or end is None:
        return False
    hour = datetime.fromtimestamp(clock, ZoneInfo(zone)).hour
    return (start <= hour < end) if start < end else (hour >= start or hour < end)


def notify(db, user_id, title, entity_id, kind='general', dedupe_key=None):
    """Store one notification per (user, dedupe_key).

    Mute and quiet hours mark it silent: it is still stored and counted as
    unread, but clients do not raise an alert for it. Returns True if stored.
    """
    clock = int(time.time())
    pref = one(db, 'SELECT * FROM inbox_preferences WHERE user_id=?', (user_id,))
    zone = 'Asia/Riyadh'
    if pref and pref['quiet_start'] is not None:   # quiet hours are wall-clock hours in the member's organization
        member = one(db, 'SELECT tenant_id FROM users WHERE id=?', (user_id,))
        if member and member['tenant_id']:
            zone = tenant_zone(db, member['tenant_id'])
    silent = bool(pref and (pref.get('muted_until', 0) > clock or _quiet(pref, clock, zone)))
    result = db.execute('INSERT INTO notifications(id,user_id,title,entity_id,read,created_at,kind,dedupe_key,silent) VALUES(?,?,?,?,0,?,?,?,?)'
                        ' ON CONFLICT(user_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING',
                        (uid(), user_id, title, entity_id, now(), kind, dedupe_key, int(silent)))
    return result.rowcount == 1


def alert_channel_reauthorization(db, account_id):
    """SU-01: tell the workspace admins once a day per account that a channel lost its authorization.
    The title names the account label only; no token, provider payload or customer content."""
    account = one(db, 'SELECT tenant_id,label FROM service_accounts WHERE id=?', (account_id,))
    if not account:
        return 0
    day = str(int(time.time()) // 86400)
    admins = rows(db, "SELECT id FROM users WHERE tenant_id=? AND role='admin' AND active=1", (account['tenant_id'],))
    title = 'قناة تحتاج إعادة التفويض / Channel needs reauthorization: ' + (account['label'] or '')[:80]
    return sum(notify(db, admin['id'], title, account_id, 'channel', 'channel-reauth:' + account_id + ':' + day) for admin in admins)
