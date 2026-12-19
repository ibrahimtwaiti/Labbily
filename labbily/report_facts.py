"""Report observations written inside the owning transaction. No message bodies or provider payloads."""
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from .db import now, one, rows, uid

CLOSED = {'closed', 'resolved'}


def period(first, last, zone):
    """Inclusive local date labels, half-open UTC timestamps, equal preceding calendar days."""
    try:
        tz = ZoneInfo(zone)
        stop = date.fromisoformat(last) if last else datetime.now(tz).date()
        start = date.fromisoformat(first) if first else stop - timedelta(days=29)
        days = (stop - start).days + 1
        if not 1 <= days <= 366 or start.year < 1971 or stop.year > 9998:
            raise ValueError
        def midnight(day):
            return int(datetime.combine(day, datetime.min.time(), tz).timestamp())
        return midnight(start - timedelta(days=days)), midnight(start), midnight(stop + timedelta(days=1))
    except (ValueError, OverflowError):
        raise HTTPException(422, 'invalid_report_period') from None


def ticket_event(db, tenant, ident, before=None, actor=None, actor_type='system', stamp=None):
    after = one(db, """SELECT version,status,assignee_id,team,source,updated_at FROM service_tickets
                       WHERE tenant_id=? AND id=?""", (tenant, ident))
    if not after:
        return
    if before is None:
        kind = 'opened'
    elif (before['status'] in CLOSED) != (after['status'] in CLOSED):
        kind = 'closed' if after['status'] in CLOSED else 'reopened'
    elif (before['assignee_id'], before['team']) != (after['assignee_id'], after['team']):
        kind = 'assigned'
    else:
        return
    db.execute("""INSERT INTO report_ticket_events
        (tenant_id,ticket_id,revision,kind,occurred_at,actor_id,assignee_id,team,actor_type,source)
        VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(ticket_id,revision) DO NOTHING""",
        (tenant, ident, after['version'], kind, stamp if stamp is not None else after['updated_at'],
         actor, after['assignee_id'], after['team'], 'human' if actor else actor_type, after['source']))


def contact_event(db, tenant, contact, kind, stage=None, previous=None, actor=None, source=None, event_id=None):
    # Never infer a channel or a historical owner when multiple conversations could be responsible.
    linked = rows(db, """SELECT t.id,t.assignee_id,i.account_id FROM service_identities i JOIN service_tickets t
        ON t.identity_id=i.id AND t.tenant_id=i.tenant_id WHERE i.tenant_id=? AND i.customer_id=? LIMIT 2""",
        (tenant, contact))
    context = linked[0] if len(linked) == 1 else {}
    if not source:
        first = one(db, """SELECT source FROM report_contact_events
            WHERE tenant_id=? AND contact_id=? AND kind='created'""", (tenant, contact))
        source = first and first['source']
    recorded = now()
    db.execute("""INSERT INTO report_contact_events
        (id,tenant_id,contact_id,kind,previous_stage,stage,source,ticket_id,account_id,actor_id,assignee_id,occurred_at,recorded_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? FROM contacts WHERE tenant_id=? AND id=?
        ON CONFLICT(id) DO NOTHING""",
        (event_id or uid(), tenant, contact, kind, previous, stage, source, context.get('id'),
         context.get('account_id'), actor, context.get('assignee_id'), int(datetime.fromisoformat(recorded).timestamp()),
         recorded, tenant, contact))


def stage_change(db, tenant, contact, previous, stage, actor=None):
    ident = uid()
    db.execute('INSERT INTO contact_stage_history VALUES(?,?,?,?)', (ident, contact, stage, now()))
    contact_event(db, tenant, contact, 'stage', stage, previous, actor, event_id=ident)


def archive_contact(db, tenant, contact, archived, actor):
    last = one(db, """SELECT kind FROM report_contact_events WHERE tenant_id=? AND contact_id=?
        AND kind IN ('archive','restore') ORDER BY recorded_at DESC,id DESC LIMIT 1""", (tenant, contact))
    if bool(last and last['kind'] == 'archive') == archived:
        return False
    contact_event(db, tenant, contact, 'archive' if archived else 'restore', actor=actor)
    return True


def dispatch(db, message, payload):
    origin = next((name for key, name in [('followup_id','followup'), ('campaign_id','campaign'), ('flow_run_id','workflow'),
                  ('agent_id','ai')] if key in payload), 'human' if message['author_id'] else 'system')
    template = payload.get('template') or None
    meta = template and one(db, """SELECT category FROM service_templates
        WHERE tenant_id=? AND account_id=? AND name=? AND language=?""",
        (message['tenant_id'], message['account_id'], template, payload.get('language')))
    db.execute("""INSERT INTO report_dispatch(message_id,tenant_id,origin,template_name,category)
        VALUES(?,?,?,?,?) ON CONFLICT(message_id) DO NOTHING""",
        (message['id'], message['tenant_id'], origin, template, meta and meta['category']))


def campaign_event(db, ident):
    db.execute("""INSERT INTO report_campaign_events(tenant_id,campaign_id,revision,state,occurred_at)
        SELECT tenant_id,id,revision,run_state,? FROM workspace_campaigns WHERE id=?
        ON CONFLICT(campaign_id,revision,state) DO NOTHING""", (int(time.time()), ident))


def turns(messages):
    """Ordered public events of one episode. Consecutive inbound messages start just one clock."""
    pending = None
    # A queued response can be overtaken by another inbound message.
    def public_time(m):
        return m.get('accepted_at') if m.get('accepted_at') is not None else m['occurred_at']
    for m in sorted(messages,key=lambda item:(public_time(item),item['direction']!='in')):
        if m['direction'] == 'in' and pending is None:
            pending = m['occurred_at']
        elif (pending is not None and m['direction'] == 'out' and m['origin'] == 'human'
              and m['author_id'] and m['accepted_at'] is not None and m['occurred_at'] >= pending):
            yield m['author_id'], m['accepted_at'], m['accepted_at'] - pending
            pending = None
