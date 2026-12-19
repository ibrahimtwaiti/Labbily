"""R11: the member profile shared by "My account" and an admin's member page.

- A member edits their own personal details (name, phone, job title, interface language) and their own availability.
  The email is the login identity and stays read-only here. A member never changes their own role, conversation
  limit, teams or channel access through this API.
- An organization admin edits another member's organization fields: details, conversation limit, default availability
  at login, teams and channel access. Supervisors may view a member's profile. Everything is scoped to one
  organization; a member's Google Calendar appears as safe status only (google_calendar.status_for).
- Ownership transfer does not exist in Labbily (admins are the organization's owners); it is not added here.
"""
import time
from typing import Literal

from fastapi import Depends, HTTPException
from pydantic import Field

from . import google_calendar, organization_profile as organization_options
from .agent_api import Input
from .db import audit, one, rows, transaction, uid
from .main import phone as e164, user
from .service_api import router

INBOX_ROLES = {'admin', 'supervisor', 'sales'}
LOCALES = {'', 'ar', 'en'}


class Personal(Input):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    phone_country: str | None = Field(default=None, max_length=2)
    job_title: str | None = Field(default=None, max_length=80)
    locale: Literal['', 'ar', 'en'] | None = None


class Organizational(Personal):
    conversation_limit: int | None = Field(default=None, ge=0, le=500)
    accept_on_login: Literal['keep', 'on', 'off'] | None = None
    teams: list[str] | None = Field(default=None, max_length=200)
    channels: list[str] | None = Field(default=None, max_length=200)
    primary_account_id: str | None = Field(default=None, max_length=120)


class Availability(Input):
    accepting: bool


class Login(Input):
    accept_on_login: Literal['keep', 'on', 'off']


def personal_changes(db, data, current):
    changes = {}
    if data.name is not None:
        name = ' '.join(data.name.split())
        if not name:
            raise HTTPException(422, 'name_required')
        changes['name'] = name
    if data.job_title is not None:
        changes['job_title'] = ' '.join(data.job_title.split())
    if data.locale is not None:
        changes['locale'] = data.locale
    if data.phone is not None:
        try:
            changes['phone'] = e164(data.phone) if data.phone.strip() else ''
        except HTTPException:
            raise HTTPException(422, 'invalid_phone') from None
    if data.phone_country is not None:
        code = data.phone_country.strip().upper()
        if code and code not in organization_options.COUNTRIES:
            raise HTTPException(422, 'invalid_phone_country')
        changes['phone_country'] = code
    if 'phone' in changes or 'phone_country' in changes:
        # Same rule as the organization phone (v36): the country must own the number's dialling code.
        number = changes.get('phone', current['phone'])
        country = changes.get('phone_country', current['phone_country'])
        if not number:
            changes['phone_country'] = ''
        elif country and not number.startswith('+' + organization_options.COUNTRIES[country]):
            raise HTTPException(422, 'phone_country_mismatch')
    return changes


def profile(db, tenant_id, member, viewer):
    own = member['id'] == viewer['id']
    teams = rows(db, 'SELECT t.id,t.name,(m.user_id IS NOT NULL) member FROM workspace_teams t '
                     'LEFT JOIN workspace_team_members m ON m.team_id=t.id AND m.user_id=? WHERE t.tenant_id=? ORDER BY t.name,t.id',
                 (member['id'], tenant_id))
    channels = rows(db, 'SELECT a.id,a.label,a.channel,a.grants_restricted restricted,'
                        "EXISTS(SELECT 1 FROM workspace_channel_grants g WHERE g.account_id=a.id AND g.subject_type='user' AND g.subject_id=?) granted,"
                        "EXISTS(SELECT 1 FROM workspace_channel_grants g JOIN workspace_team_members m ON m.team_id=g.subject_id "
                        "WHERE g.account_id=a.id AND g.subject_type='team' AND m.user_id=?) via_team "
                        "FROM service_accounts a WHERE a.tenant_id=? AND a.state<>'disconnected' ORDER BY a.channel,a.label,a.id",
                    (member['id'], member['id'], tenant_id))
    for item in teams:
        item['member'] = bool(item['member'])
    for item in channels:
        item.update(restricted=bool(item['restricted']), granted=bool(item['granted']), via_team=bool(item['via_team']))
    manager = viewer['role'] == 'admin'
    return {
        'id': member['id'], 'name': member['name'], 'email': member['email'], 'role': member['role'], 'active': bool(member['active']),
        'phone': member['phone'], 'phone_country': member['phone_country'], 'job_title': member['job_title'], 'locale': member['locale'],
        'conversation_limit': member['conversation_limit'], 'accepting': bool(member['accepting']), 'accept_on_login': member['accept_on_login'],
        'primary_account_id': member['primary_account_id'], 'assignable': member['role'] in INBOX_ROLES,
        'teams': teams, 'channels': channels, 'own': own,
        'can_edit_personal': own or manager, 'can_edit_organization': manager,
        'calendar': google_calendar.status_for(db, tenant_id, member['id'], own),
        'countries': [[code, dial] for code, dial in sorted(organization_options.COUNTRIES.items())],
    }


def target(db, ident, u):
    row = one(db, 'SELECT * FROM users WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
    if not row:
        raise HTTPException(404, 'record_not_found')
    return row


def tenant_member(u):
    if not u.get('tenant_id'):
        raise HTTPException(403, 'organization_member_required')


# ---- my account ----------------------------------------------------------------------------------------------
@router.get('/api/v2/me/profile')
def my_profile(u=Depends(user)):
    tenant_member(u)
    with transaction() as db:
        return profile(db, u['tenant_id'], target(db, u['id'], u), u)


@router.put('/api/v2/me/profile')
def save_my_profile(data: Personal, u=Depends(user)):
    tenant_member(u)
    with transaction() as db:
        current = target(db, u['id'], u)
        changes = personal_changes(db, data, current)
        if changes:
            db.execute('UPDATE users SET ' + ','.join(k + '=?' for k in changes) + ' WHERE id=? AND tenant_id=?', (*changes.values(), u['id'], u['tenant_id']))
            audit(db, u, 'member.profile.self', u['id'], ','.join(sorted(changes)))
        return profile(db, u['tenant_id'], target(db, u['id'], u), u)


@router.put('/api/v2/me/availability')
def my_availability(data: Availability, u=Depends(user)):
    tenant_member(u)
    if u['role'] not in INBOX_ROLES:
        raise HTTPException(403, 'role_does_not_receive_conversations')
    with transaction() as db:
        db.execute('UPDATE users SET accepting=? WHERE id=? AND tenant_id=?', (int(data.accepting), u['id'], u['tenant_id']))
        audit(db, u, 'member.availability', u['id'], 'accepting' if data.accepting else 'paused')
    return {'accepting': data.accepting}


@router.put('/api/v2/me/login-availability')
def my_login_availability(data: Login, u=Depends(user)):
    tenant_member(u)
    if u['role'] not in INBOX_ROLES:
        raise HTTPException(403, 'role_does_not_receive_conversations')
    with transaction() as db:
        db.execute('UPDATE users SET accept_on_login=? WHERE id=? AND tenant_id=?', (data.accept_on_login, u['id'], u['tenant_id']))
        audit(db, u, 'member.login_availability', u['id'], data.accept_on_login)
    return {'accept_on_login': data.accept_on_login}


# ---- an admin's member page ----------------------------------------------------------------------------------
@router.get('/api/v2/workspace/members/{ident}/profile')
def member_profile(ident: str, u=Depends(user)):
    tenant_member(u)
    if u['role'] not in {'admin', 'supervisor'} and ident != u['id']:
        raise HTTPException(403, 'member_profiles_for_managers')
    with transaction() as db:
        return profile(db, u['tenant_id'], target(db, ident, u), u)


@router.put('/api/v2/workspace/members/{ident}/profile')
def save_member_profile(ident: str, data: Organizational, u=Depends(user)):
    tenant_member(u)
    if u['role'] != 'admin':
        raise HTTPException(403, 'organization_admin_required')
    with transaction() as db:
        member = target(db, ident, u)
        changes = personal_changes(db, data, member)
        if data.conversation_limit is not None:
            changes['conversation_limit'] = data.conversation_limit
        if data.accept_on_login is not None:
            changes['accept_on_login'] = data.accept_on_login
        if data.primary_account_id is not None:
            if data.primary_account_id and not one(db, "SELECT id FROM service_accounts WHERE id=? AND tenant_id=? AND state<>'disconnected'", (data.primary_account_id, u['tenant_id'])):
                raise HTTPException(422, 'invalid_primary_channel')
            changes['primary_account_id'] = data.primary_account_id or None
        if changes:
            db.execute('UPDATE users SET ' + ','.join(k + '=?' for k in changes) + ' WHERE id=? AND tenant_id=?', (*changes.values(), ident, u['tenant_id']))
        if data.teams is not None:
            wanted = set(data.teams)
            known = {r['id'] for r in rows(db, 'SELECT id FROM workspace_teams WHERE tenant_id=?', (u['tenant_id'],))}
            if wanted - known:
                raise HTTPException(422, 'invalid_team')
            for team in known:
                if team in wanted:
                    db.execute('INSERT INTO workspace_team_members(team_id,user_id) VALUES(?,?) ON CONFLICT(team_id,user_id) DO NOTHING', (team, ident))
                else:
                    db.execute('DELETE FROM workspace_team_members WHERE team_id=? AND user_id=?', (team, ident))
        if data.channels is not None:
            wanted = set(data.channels)
            if wanted and member['role'] not in INBOX_ROLES:
                raise HTTPException(422, 'grant_requires_inbox_member')
            accounts = {r['id'] for r in rows(db, 'SELECT id FROM service_accounts WHERE tenant_id=?', (u['tenant_id'],))}
            if wanted - accounts:
                raise HTTPException(422, 'invalid_channel')
            for account in accounts:
                has = one(db, "SELECT id FROM workspace_channel_grants WHERE account_id=? AND subject_type='user' AND subject_id=?", (account, ident))
                if account in wanted and not has:
                    db.execute("INSERT INTO workspace_channel_grants(id,tenant_id,account_id,subject_type,subject_id,created_at) VALUES(?,?,?,'user',?,?)",
                               (uid(), u['tenant_id'], account, ident, int(time.time())))
                    # Same rule as the channel page: a channel with saved grants is restricted to them (and admins).
                    db.execute('UPDATE service_accounts SET grants_restricted=1 WHERE id=? AND tenant_id=?', (account, u['tenant_id']))
                elif account not in wanted and has:
                    db.execute('DELETE FROM workspace_channel_grants WHERE id=?', (has['id'],))
        audit(db, u, 'member.profile.updated', ident, ','.join(sorted([*changes, *(['teams'] if data.teams is not None else []), *(['channels'] if data.channels is not None else [])])))
        return profile(db, u['tenant_id'], target(db, ident, u), u)
