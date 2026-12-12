"""Blueprint V1.0 P1b endpoints: team availability and routing (WS-07),
channel grants (WS-08) and the tenant tag catalogue (WS-10).

Visibility and assignment rules live in access_policy so every reader shares them.
"""
import re
import time
from typing import Literal

from fastapi import Depends, HTTPException
from pydantic import Field

from .access_policy import route_to_team, ticket_account
from .tags import flow_references, rename_in_flows
from .agent_api import Input
from .db import audit, one, rows, transaction, uid
from .main import user
from .security import permit
from .service_api import get, router

MAX_TAGS = 500


def _admin(u):
    permit(u, 'settings')
    if not u['tenant_id']:
        raise HTTPException(403, 'هذه العملية للشركات')


# ---- WS-07 availability and routing ------------------------------------
class Availability(Input):
    user_id: str = Field(min_length=1, max_length=120)
    available: bool


@router.put('/api/v2/workspace/teams/{ident}/availability')
def availability(ident: str, data: Availability, u=Depends(user)):
    permit(u, 'inbox')
    with transaction() as db:
        team = get(db, 'workspace_teams', ident, u)
        # Members set their own availability; the team manager and admins may set anyone's.
        if data.user_id != u['id'] and u['role'] != 'admin' and team['manager_id'] != u['id']:
            raise HTTPException(403, 'team_manager_required')
        changed = db.execute('UPDATE workspace_team_members SET available=? WHERE team_id=? AND user_id=?',
                             (int(data.available), ident, data.user_id)).rowcount
        if not changed:
            raise HTTPException(404, 'record_not_found')
        audit(db, u, 'workspace.team.availability', ident, ('available:' if data.available else 'away:') + data.user_id)
    return {'ok': True}


class Route(Input):
    team_id: str = Field(min_length=1, max_length=120)
    version: int = Field(ge=0)


@router.post('/api/v2/tickets/{ident}/route')
def route_ticket(ident: str, data: Route, u=Depends(user)):
    permit(u, 'inbox')
    if u['role'] not in {'admin', 'supervisor'}:
        raise HTTPException(403, 'supervisor_assignment_required')
    with transaction() as db:
        ticket = get(db, 'service_tickets', ident, u, True)
        if ticket['version'] != data.version:
            raise HTTPException(409, 'ticket_changed_reload_before_action')
        team = get(db, 'workspace_teams', data.team_id, u)
        from . import service
        config = service.settings(db, u['tenant_id'])
        owner = route_to_team(db, u['tenant_id'], team, ticket_account(db, ident), config['max_active'])
        db.execute('UPDATE service_tickets SET team=?,assignee_id=?,automation_paused=?,version=version+1,updated_at=? WHERE id=?',
                   (team['name'], owner, 1 if owner else ticket['automation_paused'], int(time.time()), ident))
        from .flow_runtime import stop_ticket_runs
        if owner:
            stop_ticket_runs(db, ident, 'ticket_updated')
            from .access_policy import notify
            notify(db, owner, 'محادثة جديدة مسندة إليك / Conversation assigned to you', ident, 'assignment',
                   'assign:' + ident + ':' + str(ticket['version'] + 1))
        audit(db, u, 'service.ticket.routed', ident, team['id'] + ':' + (owner or 'unassigned'))
        from .report_facts import ticket_event
        ticket_event(db, u['tenant_id'], ident, ticket, u['id'])
    return {'ok': True, 'assignee_id': owner, 'team': team['name'], 'version': ticket['version'] + 1}


# ---- WS-08 channel grants ----------------------------------------------
class Grants(Input):
    users: list[str] = Field(default_factory=list, max_length=500)
    teams: list[str] = Field(default_factory=list, max_length=200)


@router.get('/api/v2/workspace/channel-grants')
def channel_grants(u=Depends(user)):
    _admin(u)
    with transaction() as db:
        accounts = rows(db, "SELECT id,channel,label,state,grants_restricted FROM service_accounts WHERE tenant_id=? AND state!='disconnected' ORDER BY channel,label", (u['tenant_id'],))
        grants = rows(db, 'SELECT account_id,subject_type,subject_id FROM workspace_channel_grants WHERE tenant_id=?', (u['tenant_id'],))
    for account in accounts:
        mine = [g for g in grants if g['account_id'] == account['id']]
        account['restricted'] = bool(account.pop('grants_restricted'))
        account['users'] = sorted(g['subject_id'] for g in mine if g['subject_type'] == 'user')
        account['teams'] = sorted(g['subject_id'] for g in mine if g['subject_type'] == 'team')
    return accounts


@router.put('/api/v2/workspace/channel-grants/{account_id}')
def save_channel_grants(account_id: str, data: Grants, u=Depends(user)):
    _admin(u)
    users, teams = set(data.users), set(data.teams)
    with transaction() as db:
        get(db, 'service_accounts', account_id, u, True)
        for ident in users:
            if not one(db, "SELECT id FROM users WHERE tenant_id=? AND id=? AND role IN ('admin','supervisor','sales')", (u['tenant_id'], ident)):
                raise HTTPException(422, 'grant_requires_inbox_member')
        for ident in teams:
            get(db, 'workspace_teams', ident, u)
        db.execute('DELETE FROM workspace_channel_grants WHERE account_id=? AND tenant_id=?', (account_id, u['tenant_id']))
        clock = int(time.time())
        for kind, ids in (('user', users), ('team', teams)):
            for ident in sorted(ids):
                db.execute('INSERT INTO workspace_channel_grants(id,tenant_id,account_id,subject_type,subject_id,created_at) VALUES(?,?,?,?,?,?)',
                           (uid(), u['tenant_id'], account_id, kind, ident, clock))
        db.execute('UPDATE service_accounts SET grants_restricted=? WHERE id=? AND tenant_id=?', (int(bool(users or teams)), account_id, u['tenant_id']))
        audit(db, u, 'workspace.channel_grants.saved', account_id, f'users:{len(users)} teams:{len(teams)}')
    return {'ok': True, 'restricted': bool(users or teams)}


# ---- WS-10 tag catalogue -----------------------------------------------
COLORS = Literal['neutral', 'blue', 'green', 'amber', 'red', 'navy']


class Tag(Input):
    name: str = Field(min_length=1, max_length=40)
    color: COLORS = 'neutral'
    position: int = Field(default=0, ge=0, le=10000)
    revision: int = Field(default=0, ge=0)


def _clean(name):
    value = re.sub(r'\s+', ' ', name).strip()
    if not value or ',' in value:
        raise HTTPException(422, 'tag_name_invalid')
    return value, value.casefold()


def _split(tags):
    return [part.strip() for part in (tags or '').split(',') if part.strip()]


def _rewrite(db, tenant_id, key, replacement):
    """Rename or drop one tag token on contacts; no other contact data is touched."""
    pattern = '%' + key.replace('!', '!!').replace('%', '!%').replace('_', '!_') + '%'
    changed = 0
    for contact in rows(db, "SELECT id,tags FROM contacts WHERE tenant_id=? AND LOWER(tags) LIKE ? ESCAPE '!'", (tenant_id, pattern)):
        current = _split(contact['tags'])
        updated, seen = [], set()
        for part in current:
            value = replacement if part.casefold() == key else part
            if value and value.casefold() not in seen:
                seen.add(value.casefold())
                updated.append(value)
        if updated != current:
            db.execute('UPDATE contacts SET tags=? WHERE id=? AND tenant_id=?', (', '.join(updated), contact['id'], tenant_id))
            changed += 1
    return changed


@router.get('/api/v2/workspace/tags')
def tags(u=Depends(user)):
    permit(u, 'contacts')
    with transaction() as db:
        catalogue = rows(db, 'SELECT id,name,color,position,revision FROM workspace_tags WHERE tenant_id=? ORDER BY position,name_key', (u['tenant_id'],))
        usage = {}
        for row in rows(db, "SELECT tags FROM contacts WHERE tenant_id=? AND tags<>''", (u['tenant_id'],)):
            for part in {p.casefold(): p for p in _split(row['tags'])}.items():
                usage.setdefault(part[0], [part[1], 0])[1] += 1
    known = set()
    for tag in catalogue:
        key = tag['name'].casefold()
        known.add(key)
        tag['contacts'] = usage.get(key, ['', 0])[1]
    unmanaged = sorted(({'name': v[0], 'contacts': v[1]} for k, v in usage.items() if k not in known), key=lambda x: (-x['contacts'], x['name']))
    return {'items': catalogue, 'unmanaged': unmanaged[:200]}


@router.post('/api/v2/workspace/tags', status_code=201)
def create_tag(data: Tag, u=Depends(user)):
    _admin(u)
    name, key = _clean(data.name)
    with transaction() as db:
        if db.execute('SELECT count(*) FROM workspace_tags WHERE tenant_id=?', (u['tenant_id'],)).fetchone()[0] >= MAX_TAGS:
            raise HTTPException(409, 'tag_limit_reached')
        ident = uid()
        inserted = db.execute('INSERT INTO workspace_tags(id,tenant_id,name,name_key,color,position,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant_id,name_key) DO NOTHING',
                              (ident, u['tenant_id'], name, key, data.color, data.position, int(time.time()))).rowcount
        if not inserted:
            raise HTTPException(409, 'tag_name_exists')
        audit(db, u, 'workspace.tag.created', ident)
    return {'id': ident}


@router.put('/api/v2/workspace/tags/{ident}')
def update_tag(ident: str, data: Tag, u=Depends(user)):
    _admin(u)
    name, key = _clean(data.name)
    with transaction() as db:
        tag = get(db, 'workspace_tags', ident, u, True)
        if tag['revision'] != data.revision:
            raise HTTPException(409, 'tag_changed_reload')
        clash = one(db, 'SELECT id FROM workspace_tags WHERE tenant_id=? AND name_key=? AND id<>?', (u['tenant_id'], key, ident))
        if clash:
            raise HTTPException(409, 'tag_name_exists')
        db.execute('UPDATE workspace_tags SET name=?,name_key=?,color=?,position=?,revision=revision+1 WHERE id=?',
                   (name, key, data.color, data.position, ident))
        renamed = _rewrite(db, u['tenant_id'], tag['name_key'], name) if name != tag['name'] else 0
        flows = rename_in_flows(db, u['tenant_id'], tag['name_key'], name) if name != tag['name'] else 0
        audit(db, u, 'workspace.tag.updated', ident, f'contacts:{renamed} workflows:{flows}')
    return {'ok': True, 'revision': tag['revision'] + 1, 'contacts_updated': renamed, 'workflows_updated': flows}


@router.delete('/api/v2/workspace/tags/{ident}')
def delete_tag(ident: str, u=Depends(user)):
    _admin(u)
    with transaction() as db:
        tag = get(db, 'workspace_tags', ident, u, True)
        # Deleting a tag a workflow still adds would let automation re-create it unmanaged.
        if flow_references(db, u['tenant_id'], tag['name_key']):
            raise HTTPException(409, 'tag_used_by_workflows')
        db.execute('DELETE FROM workspace_tags WHERE id=?', (ident,))
        removed = _rewrite(db, u['tenant_id'], tag['name_key'], None)
        audit(db, u, 'workspace.tag.deleted', ident, f'contacts:{removed}')
    return {'ok': True, 'contacts_updated': removed}
