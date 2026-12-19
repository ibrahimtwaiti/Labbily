"""CA-02..CA-06 / T24: campaign launch, durable per-recipient sends, sequences with stop-on-reply, cancel, retry and reporting.

A launch snapshots the segment into recipient rows. Eligibility (consent, opt-out, block, channel identity) is checked
at the snapshot and again for every send. Each send goes through the service outbox and its channel policy with a
deterministic request key, so a retried tick never sends twice. Counts are derived from recipient and message rows.
"""
import json
import re
import time
from typing import Literal
from fastapi import Depends, HTTPException
from pydantic import Field
from . import service
from .agent_api import Input
from .customer_workspace import Filters, _directory_query
from .db import audit, one, postgres, rows, transaction, uid, message_id
from .main import user
from .security import permit
from .service_api import get, router
from .service_templates import components as build

BATCH = 25
MAX_STEPS = 5
MIN_GAP, MAX_GAP = 3600, 30 * 86400
OPEN_STATES = ('pending',)
# Pre-dispatch refusals a person can fix and retry; consent, block and template problems are not retried.
RETRYABLE = {'monthly_message_quota_exceeded', 'sending_paused', 'channel_requires_connection_check', 'token_expired_reauthorize',
             'channel_credentials_missing', 'rate_limited', 'provider_unavailable', 'dispatch_outcome_unknown', 'meta_onboarding_incomplete'}
VARIABLES = {'{{contact.name}}': 'name', '{{contact.phone}}': 'phone'}


class Step(Input):
    template: str = Field(min_length=1, max_length=120)
    language: str = Field(min_length=2, max_length=20)
    # Positional values in order, or named values by name (Meta parameter_format "named"). A value is literal text
    # or one of VARIABLES, read from the recipient's contact at send time.
    parameters: list[str] | dict[str, str] = Field(default_factory=list, max_length=10)
    delay_seconds: int = Field(default=0, ge=0, le=MAX_GAP)


class Launch(Input):
    revision: int = Field(ge=1)
    account_id: str = Field(min_length=1, max_length=120)
    steps: list[Step] = Field(min_length=1, max_length=MAX_STEPS)
    stop_on_reply: bool = True
    launch_at: int = Field(default=0, ge=0)


def _eligibility(db, tid, contact_id, identity_id):
    contact = one(db, """SELECT c.marketing_consent,COALESCE(p.blocked,0) AS blocked FROM contacts c
                       LEFT JOIN contact_profiles p ON p.contact_id=c.id WHERE c.id=? AND c.tenant_id=?""", (contact_id, tid))
    if not contact:
        return 'contact_deleted'
    if not contact['marketing_consent']:
        return 'no_marketing_consent'
    if contact['blocked']:
        return 'contact_blocked'
    if not identity_id:
        return 'no_channel_identity'
    if not one(db, "SELECT id FROM service_consents WHERE identity_id=? AND tenant_id=? AND purpose='template_messages' AND revoked_at IS NULL", (identity_id, tid)):
        return 'template_consent_required'
    return ''


def _values(parameters, contact):
    resolve = lambda v: contact[VARIABLES[v]] or '-' if v in VARIABLES else v
    if isinstance(parameters, dict):
        return {k: resolve(v) for k, v in parameters.items()}
    return [resolve(v) for v in parameters]


def _template(db, account_id, step):
    t = one(db, "SELECT components FROM service_templates WHERE account_id=? AND name=? AND language=? AND status='APPROVED'",
            (account_id, step['template'], step['language']))
    if not t:
        raise HTTPException(409, 'approved_recent_template_required')
    return json.loads(t['components'])


def _preview(components, values):
    body = next((c.get('text', '') for c in components if c.get('type') == 'BODY'), '')
    for key, v in (values.items() if isinstance(values, dict) else enumerate(values, 1)):
        body = body.replace('{{%s}}' % key, v)
    return body[:4000] or '-'


@router.post('/api/v2/campaigns/{ident}/launch')
def launch(ident: str, data: Launch, u=Depends(user)):
    permit(u, 'settings')
    tid, clock = u['tenant_id'], int(time.time())
    steps = [s.model_dump() for s in data.steps]
    if steps[0]['delay_seconds']:
        raise HTTPException(422, 'first_step_has_no_delay')
    if any(not MIN_GAP <= s['delay_seconds'] <= MAX_GAP for s in steps[1:]):
        raise HTTPException(422, 'sequence_gap_out_of_range')
    if data.launch_at and not clock - 60 <= data.launch_at <= clock + MAX_GAP:
        raise HTTPException(422, 'launch_time_out_of_range')
    with transaction() as db:
        c = get(db, 'workspace_campaigns', ident, u, True)
        if c['revision'] != data.revision:
            raise HTTPException(409, 'campaign_changed_reload')
        if c['run_state'] != 'draft':
            raise HTTPException(409, 'campaign_already_launched')
        if c['channel'] != 'whatsapp':
            # Messenger and Instagram cannot start conversations outside the customer's window with templates.
            raise HTTPException(409, 'campaign_channel_requires_templates')
        a = get(db, 'service_accounts', data.account_id, u)
        if a['provider_id'].startswith('z:'):
            raise HTTPException(409, 'external_broadcast_disabled')
        if a['channel'] != c['channel'] or a['state'] != 'verified':
            raise HTTPException(409, 'channel_requires_connection_check')
        for s in steps:
            # P10.8: refuse at launch what every recipient's send would refuse (wrong or missing values, a header or
            # link that needs per-message values campaigns cannot supply) instead of failing each recipient.
            sample = _values(s['parameters'], {'name': '-', 'phone': '-'})
            build(db, _template(db, a['id'], s), {'parameters': sample, 'header_parameters': [], 'button_parameters': {}}, {'tenant_id': tid, 'id': ''})
        if not c['segment_id']:
            raise HTTPException(422, 'campaign_segment_required')
        segment = get(db, 'contact_segments', c['segment_id'], u)
        sql, args = _directory_query(Filters(**json.loads(segment['filters'])), tid)
        due = max(clock, data.launch_at or clock)
        eligible = 0
        for contact in rows(db, sql + ' ORDER BY c.id', args):
            identity = one(db, 'SELECT id FROM service_identities WHERE tenant_id=? AND account_id=? AND customer_id=? ORDER BY created_at LIMIT 1',
                           (tid, a['id'], contact['id']))
            reason = _eligibility(db, tid, contact['id'], identity and identity['id'])
            eligible += not reason
            db.execute('INSERT INTO campaign_recipients(id,tenant_id,campaign_id,contact_id,identity_id,name,state,reason,due_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
                       (uid(), tid, ident, contact['id'], identity and identity['id'], contact['name'] or '', 'skipped' if reason else 'pending', reason, due, clock))
        if not eligible:
            raise HTTPException(422, 'empty_audience')
        db.execute("""UPDATE workspace_campaigns SET account_id=?,steps=?,stop_on_reply=?,run_state=?,launch_at=?,launched_at=?,launched_by=?,
                      state='planned',revision=revision+1 WHERE id=?""",
                   (a['id'], json.dumps(steps), int(data.stop_on_reply), 'scheduled' if due > clock else 'processing', due, clock, u['id'], ident))
        audit(db, u, 'campaign.launched', ident, '%d eligible' % eligible)
        from .report_facts import campaign_event
        campaign_event(db, ident)
    return {'eligible': eligible, 'run_state': 'scheduled' if due > clock else 'processing'}


def _ticket(db, tid, identity_id, account, campaign, clock):
    t = one(db, 'SELECT * FROM service_tickets WHERE identity_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 1' + (' FOR UPDATE' if postgres() else ''), (identity_id, tid))
    if t and t['status'] not in ('closed', 'resolved'):
        return t
    ident = uid()
    db.execute("""INSERT INTO service_tickets(id,tenant_id,identity_id,status,category,team,source,last_customer_at,created_at,updated_at,campaign)
                  VALUES(?,?,?,'waiting_customer','general','support',?,0,?,?,?)""", (ident, tid, identity_id, account['channel'], clock, clock, campaign['name']))
    from .report_facts import ticket_event
    ticket_event(db, tid, ident, actor_type='campaign')
    return one(db, 'SELECT * FROM service_tickets WHERE id=?', (ident,))


def _send(db, r, c, clock):
    """One step for one recipient, in the caller's transaction. Returns the recipient's new state."""
    tid = r['tenant_id']
    if c['run_state'] == 'cancelled':
        return 'cancelled', 'campaign_cancelled'
    reason = _eligibility(db, tid, r['contact_id'], r['identity_id'])
    if reason:
        return 'skipped', reason
    steps = json.loads(c['steps'])
    step = steps[r['step']]
    a = one(db, 'SELECT * FROM service_accounts WHERE id=? AND tenant_id=?', (c['account_id'], tid))
    contact = one(db, 'SELECT name,phone FROM contacts WHERE id=?', (r['contact_id'],))
    values = _values(step['parameters'], contact)
    payload = {'kind': 'template', 'template': step['template'], 'language': step['language'], 'attachment_id': '', 'parameters': values,
               'header_parameters': [], 'header_attachment_id': '', 'button_parameters': {}, 'campaign_id': c['id']}
    try:
        if not a:
            raise HTTPException(409, 'channel_requires_connection_check')
        components = _template(db, a['id'], step)
        ticket = _ticket(db, tid, r['identity_id'], a, c, clock)
        service.policy(db, a, ticket, payload)
        from .saas import consume_message
        consume_message(db, tid)
    except HTTPException as e:
        return 'failed', str(e.detail)
    key = 'campaign:%s:%d:%d' % (r['id'], r['step'], r['attempt'])
    if one(db, 'SELECT id FROM service_outbox WHERE tenant_id=? AND request_key=?', (tid, key)):
        return None, ''
    mid = message_id()
    db.execute("""INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,body,status,author_id,occurred_at,created_at,kind)
                  VALUES(?,?,?,?,'out',?,'queued',?,?,?,'template')""", (mid, tid, ticket['id'], a['id'], _preview(components, values), c['launched_by'], clock, clock))
    db.execute('INSERT INTO service_outbox(id,tenant_id,message_id,request_key,payload_hash,payload,state,created_at) VALUES(?,?,?,?,?,?,?,?)',
               (uid(), tid, mid, key, key, json.dumps(payload), 'queued', clock))
    db.execute('INSERT INTO campaign_sends(id,tenant_id,recipient_id,step,attempt,message_id,created_at) VALUES(?,?,?,?,?,?,?)',
               (uid(), tid, r['id'], r['step'], r['attempt'], mid, clock))
    db.execute('UPDATE service_tickets SET campaign=?,updated_at=? WHERE id=?', (c['name'], clock, ticket['id']))
    db.execute('UPDATE campaign_recipients SET message_id=? WHERE id=?', (mid, r['id']))
    if r['step'] + 1 < len(steps):
        db.execute('UPDATE campaign_recipients SET step=step+1,due_at=?,updated_at=? WHERE id=?', (clock + steps[r['step'] + 1]['delay_seconds'], clock, r['id']))
        return 'pending', ''
    return 'sent', ''


def _settle(db, campaign_id):
    c = one(db, 'SELECT run_state FROM workspace_campaigns WHERE id=?', (campaign_id,))
    if c['run_state'] not in ('scheduled', 'processing'):
        return
    counts = {r['state']: r['n'] for r in rows(db, 'SELECT state,COUNT(*) n FROM campaign_recipients WHERE campaign_id=? GROUP BY state', (campaign_id,))}
    if counts.get('pending'):
        return
    sent = counts.get('sent', 0) + counts.get('replied', 0)
    final = 'failed' if not sent else 'partial' if counts.get('failed') else 'completed'
    db.execute('UPDATE workspace_campaigns SET run_state=? WHERE id=?', (final, campaign_id))
    from .report_facts import campaign_event
    campaign_event(db, campaign_id)


def process_campaigns(clock=None):
    """Worker task: send due steps in small batches. Provider throughput is handled by the outbox (Retry-After)."""
    clock = clock or int(time.time())
    with transaction() as db:
        due = rows(db, """SELECT r.* FROM campaign_recipients r JOIN workspace_campaigns c ON c.id=r.campaign_id
                         WHERE r.state='pending' AND r.due_at<=? AND c.run_state IN ('scheduled','processing','cancelled')
                         ORDER BY r.due_at,r.id LIMIT ?""" + (' FOR UPDATE OF r SKIP LOCKED' if postgres() else ''), (clock, BATCH))
        touched = set()
        for r in due:
            c = one(db, 'SELECT * FROM workspace_campaigns WHERE id=?', (r['campaign_id'],))
            if c['run_state'] == 'scheduled':
                db.execute("UPDATE workspace_campaigns SET run_state='processing' WHERE id=?", (c['id'],))
                c['run_state'] = 'processing'
            state, reason = _send(db, r, c, clock)
            if state and state != 'pending':
                db.execute('UPDATE campaign_recipients SET state=?,reason=?,updated_at=? WHERE id=? AND state=?', (state, reason, clock, r['id'], 'pending'))
            touched.add(c['id'])
        for ident in touched:
            _settle(db, ident)
    return bool(due)


def on_reply(db, tid, identity_id):
    """CA-04: a reply cancels the remaining sequence steps for that contact, atomically with the inbound message."""
    db.execute("""UPDATE campaign_recipients SET state='replied',reason='customer_replied',updated_at=?
                  WHERE tenant_id=? AND identity_id=? AND state='pending' AND step>0
                  AND campaign_id IN (SELECT id FROM workspace_campaigns WHERE tenant_id=? AND stop_on_reply=1)""", (int(time.time()), tid, identity_id, tid))


@router.post('/api/v2/campaigns/{ident}/cancel')
def cancel(ident: str, u=Depends(user)):
    """CA-06: stops sends not yet handed to the outbox; messages already queued or sent are reported as they are."""
    permit(u, 'settings')
    with transaction() as db:
        c = get(db, 'workspace_campaigns', ident, u, True)
        if c['run_state'] not in ('scheduled', 'processing'):
            raise HTTPException(409, 'campaign_not_running')
        stopped = db.execute("UPDATE campaign_recipients SET state='cancelled',reason='campaign_cancelled',updated_at=? WHERE campaign_id=? AND state='pending'",
                             (int(time.time()), ident)).rowcount
        db.execute("UPDATE workspace_campaigns SET run_state='cancelled',revision=revision+1 WHERE id=?", (ident,))
        audit(db, u, 'campaign.cancelled', ident, '%d unsent' % stopped)
        from .report_facts import campaign_event
        campaign_event(db, ident)
    return {'cancelled': stopped}


@router.post('/api/v2/campaign-recipients/{ident}/retry')
def retry(ident: str, u=Depends(user)):
    """CA-06: retry one failed recipient with a new attempt key. Consent, block and template refusals are final."""
    permit(u, 'settings')
    with transaction() as db:
        r = get(db, 'campaign_recipients', ident, u, True)
        c = one(db, 'SELECT run_state FROM workspace_campaigns WHERE id=?', (r['campaign_id'],))
        last = one(db, """SELECT s.step,m.status,o.error FROM campaign_sends s JOIN service_messages m ON m.id=s.message_id
                         JOIN service_outbox o ON o.message_id=m.id WHERE s.recipient_id=? ORDER BY s.created_at DESC,s.id DESC LIMIT 1""", (ident,))
        if c['run_state'] == 'cancelled':
            raise HTTPException(409, 'campaign_cancelled')
        if r['state'] == 'failed' and r['reason'] in RETRYABLE:
            step = r['step']
        elif last and last['status'] in ('failed', 'blocked', 'unknown') and (last['error'] or '') in RETRYABLE:
            step = last['step']
        else:
            raise HTTPException(409, 'recipient_not_retryable')
        db.execute("UPDATE campaign_recipients SET state='pending',reason='',step=?,attempt=attempt+1,due_at=?,updated_at=? WHERE id=?",
                   (step, int(time.time()), int(time.time()), ident))
        db.execute("UPDATE workspace_campaigns SET run_state='processing' WHERE id=?", (r['campaign_id'],))
        audit(db, u, 'campaign.recipient.retried', ident)
        from .report_facts import campaign_event
        campaign_event(db, r['campaign_id'])
    return {'ok': True}


@router.get('/api/v2/campaigns/{ident}/report')
def report(ident: str, limit: int = 200, u=Depends(user)):
    """CA-05: every number comes from recipient rows and the latest message status; nothing is estimated."""
    permit(u, 'settings')
    with transaction() as db:
        c = get(db, 'workspace_campaigns', ident, u)
        recipients = rows(db, """SELECT r.id,r.name,r.state,r.reason,r.step,r.attempt,r.due_at,r.updated_at,COALESCE(m.status,'') AS delivery,COALESCE(o.error,'') AS error
                                FROM campaign_recipients r LEFT JOIN service_messages m ON m.id=r.message_id LEFT JOIN service_outbox o ON o.message_id=r.message_id
                                WHERE r.campaign_id=? AND r.tenant_id=? ORDER BY r.updated_at DESC,r.id LIMIT ?""", (ident, u['tenant_id'], max(1, min(limit, 500))))
        states = {r['state']: r['n'] for r in rows(db, 'SELECT state,COUNT(*) n FROM campaign_recipients WHERE campaign_id=? GROUP BY state', (ident,))}
        delivery = {r['status']: r['n'] for r in rows(db, """SELECT m.status,COUNT(*) n FROM campaign_sends s JOIN service_messages m ON m.id=s.message_id
                                                            WHERE s.recipient_id IN (SELECT id FROM campaign_recipients WHERE campaign_id=?) GROUP BY m.status""", (ident,))}
        reasons = {r['reason']: r['n'] for r in rows(db, "SELECT reason,COUNT(*) n FROM campaign_recipients WHERE campaign_id=? AND reason!='' GROUP BY reason", (ident,))}
    return {'id': ident, 'name': c['name'], 'run_state': c['run_state'], 'steps': json.loads(c['steps']), 'stop_on_reply': bool(c['stop_on_reply']),
            'launch_at': c['launch_at'], 'account_id': c['account_id'], 'total': sum(states.values()), 'states': states, 'delivery': delivery,
            'reasons': reasons, 'recipients': recipients, 'retryable': sorted(RETRYABLE)}


@router.get('/api/v2/campaign-templates')
def templates(account_id: str, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        a = get(db, 'service_accounts', account_id, u)
        found = rows(db, "SELECT name,language,components FROM service_templates WHERE account_id=? AND tenant_id=? AND status='APPROVED' ORDER BY name,language", (a['id'], u['tenant_id']))
    for t in found:
        t['components'] = json.loads(t['components'])
        body = next((x.get('text', '') for x in t['components'] if x.get('type') == 'BODY'), '')
        t['body'] = body
        t['parameters'] = len(set(re.findall(r'\{\{([a-z_]+|\d+)\}\}', body)))
    return found
