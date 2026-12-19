"""One local-only follow-up decision for preview, enrollment and final dispatch."""
from datetime import datetime, timedelta, timezone
import json
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException

from . import service, zernio
from .db import one
from .security import digest

DAY = 86400
TRIGGERS = {'manual','inbound','no_response','stage_changed','booking','workflow'}
CHANNELS = {'whatsapp','instagram','messenger','telegram','tiktok'}


def local_instant(wall,zone):
    """First valid minute at/after a local time. The first fold wins a repeated hour."""
    for _ in range(24*60+1):
        stamp = int(wall.replace(tzinfo=zone,fold=0).timestamp())
        if datetime.fromtimestamp(stamp,zone).replace(tzinfo=None)==wall:
            return stamp
        wall += timedelta(minutes=1)
    raise ValueError('invalid_local_time')


def next_open(at,zone):
    local = datetime.fromtimestamp(at,zone)
    if 9<=local.hour<20:
        return at
    day = local.date()+timedelta(days=int(local.hour>=20))
    return local_instant(datetime(day.year,day.month,day.day,9),zone)


def binding_key(db,account):
    row = one(db,"""SELECT b.grant_version,p.revision FROM channel_bindings b JOIN channel_profiles p
        ON b.tenant_id=p.tenant_id WHERE b.account_id=? AND b.tenant_id=?""",(account['id'],account['tenant_id']))
    return digest(json.dumps([account['provider_id'],account['channel'],account['token_ref'],row],sort_keys=True))


def consent(db,tid,identity,purpose,clock):
    proof = one(db,"""SELECT source,captured_at,revoked_at FROM service_consents
        WHERE tenant_id=? AND identity_id=? AND purpose=?
        ORDER BY captured_at DESC, CASE WHEN revoked_at IS NULL THEN 0 ELSE 1 END DESC LIMIT 1""",
        (tid,identity,purpose))
    if proof and proof['revoked_at'] is not None:
        return 'OPT_OUT'
    if not proof or not proof['source'].strip() or proof['captured_at']>clock:
        return 'CONSENT_REQUIRED'


def outcome(code,zone=None,at=None):
    return dict(reason=code,eligible=code=='ELIGIBLE',zone=zone,next_at=at)


GLOBAL_DAILY_LIMIT=10000


def reserve_slot(db):
    # A short transaction lock shared by all tenants, never held across transport.
    db.execute("""INSERT INTO worker_cursors VALUES('followup_quota',0) ON CONFLICT(name)
        DO UPDATE SET position=worker_cursors.position""")


def quota(db,tid,aid,identity,clock,limit,exclude):
    active="""(o.state IN ('queued','claimed','dispatching','retry','unknown') OR o.accepted_at>?)"""
    if one(db,"SELECT COUNT(*) AS used FROM followup_occurrences o WHERE o.id<>? AND "+active,
           (exclude,clock-DAY))['used']>=GLOBAL_DAILY_LIMIT:
        return 'BUDGET_EXCEEDED'
    usage=one(db,"""SELECT COUNT(*) AS total,COUNT(CASE WHEN r.account_id=? THEN 1 END) AS account_total,
        COUNT(CASE WHEN r.identity_id=? OR (i.customer_id IS NOT NULL AND i.verified_at IS NOT NULL AND
            i.customer_id=(SELECT customer_id FROM service_identities WHERE id=? AND tenant_id=? AND verified_at IS NOT NULL))
            THEN 1 END) AS contacts
        FROM followup_occurrences o JOIN followup_runs r ON o.run_id=r.id AND o.tenant_id=r.tenant_id
        JOIN service_identities i ON i.id=r.identity_id AND i.tenant_id=r.tenant_id
        WHERE o.tenant_id=? AND o.id<>? AND """+active,
        (aid,identity,identity,tid,tid,exclude,clock-DAY))
    if usage['contacts']:
        return 'FREQUENCY_CAP'
    if usage['total']>=limit or usage['account_total']>=50:
        return 'BUDGET_EXCEEDED'
    if one(db,"SELECT 1 FROM channel_cost_limits WHERE tenant_id=? AND suspended=1 AND period=?",
           (tid,datetime.fromtimestamp(clock,timezone.utc).strftime('%Y-%m'))):
        return 'BUDGET_EXCEEDED'


def assess(db,actor,account,ticket,step,at,expires,clock,*,binding=None,recipient=None,exclude=''):
    zernio.local_only()
    aid,tid,channel=account['id'],actor['tenant_id'],account['channel']
    if account['tenant_id']!=tid or ticket['tenant_id']!=tid or actor['role']!='admin':
        return outcome('ACCESS_DENIED')
    if channel not in CHANNELS:
        return outcome('X_MANUAL_ONLY' if channel=='x' else 'CAPABILITY_UNKNOWN')
    cfg=one(db,"""SELECT f.*,t.timezone FROM followup_settings f JOIN tenants t ON t.id=f.tenant_id
        WHERE f.tenant_id=? AND t.status!='suspended'""",(tid,))
    if not cfg or not cfg['enabled']:
        return outcome('DISABLED')
    zone=cfg['timezone']
    try:
        allowed=next_open(max(at,clock),ZoneInfo(zone))
    except (ZoneInfoNotFoundError,ValueError,TypeError):
        return outcome('INVALID_ZONE')
    def deny(code):
        return outcome(code,zone)
    if allowed>=expires:
        return deny('EXPIRED')
    if account['state']!='verified' or account['ai_paused'] or (account['expires_at'] and account['expires_at']<=allowed):
        return deny('ACCOUNT_DISCONNECTED')
    if binding and binding!=binding_key(db,account):
        return deny('STALE_GRANT')
    ident=ticket['identity_id']
    peer=one(db,"""SELECT i.*,p.blocked,c.marketing_consent FROM service_identities i
          LEFT JOIN contacts c ON c.tenant_id=i.tenant_id AND c.id=i.customer_id
          LEFT JOIN contact_profiles p ON p.contact_id=c.id
          WHERE i.tenant_id=? AND i.account_id=? AND i.id=?""",(tid,aid,ident))
    if not peer or not peer['provider_user_id'] or (recipient and digest(peer['provider_user_id'])!=recipient):
        return deny('RECIPIENT_CHANGED')
    if peer['blocked'] or (peer['customer_id'] and peer['marketing_consent'] is None):
        return deny('SUPPRESSED')
    if ticket['status'] in ('closed','resolved') or ticket['archived_at']:
        return deny('CLOSED')
    if ticket['assignee_id'] or ticket['automation_paused'] or ticket['snoozed_until']>clock:
        return deny('HUMAN_CONTROL')
    last=one(db,"""SELECT provider_id,occurred_at FROM service_messages WHERE tenant_id=? AND account_id=?
          AND ticket_id=? AND direction='in' ORDER BY occurred_at DESC,id DESC LIMIT 1""",(tid,aid,ticket['id']))
    if (not last or not last['provider_id'] or not 0<last['occurred_at']<=clock
            or last['occurred_at']!=ticket['last_customer_at']):
        return deny('WINDOW_UNVERIFIED')
    if account['provider_id'].startswith('z:'):
        bound=zernio.binding(db,actor,aid)
        if any(zernio.decision(bound,op)!='eligible' for op in ('dm.read','dm.reply')):
            return deny('CAPABILITY_UNKNOWN')
        current=one(db,"""SELECT c.status,o.owner FROM channel_items c LEFT JOIN channel_control o
            ON o.tenant_id=c.tenant_id AND o.account_id=c.account_id AND o.thread_id=c.thread_id
            WHERE c.tenant_id=? AND c.account_id=? AND c.surface='dm' AND c.direction='in'
            AND c.platform_id=? AND c.imported=0""",(tid,aid,last['provider_id']))
        if not current or current['owner'] not in (None,'app') or current['status']=='standby':
            return deny('HUMAN_CONTROL')
        if channel=='tiktok':
            from .zernio_tiktok import status
            held=''
            if exclude:
                job=one(db,"""SELECT j.payload FROM followup_occurrences o JOIN service_outbox j
                      ON o.message_id=j.message_id AND o.tenant_id=j.tenant_id WHERE o.tenant_id=? AND o.id=?""",(tid,exclude))
                if job:
                    import json
                    held=json.loads(job['payload']).get('tiktok_reply','')
            access=status(db,bound,ticket,allowed,exclude=held)
            if access['state']!='eligible' or access.get('automation_revoked'):
                return deny('WINDOW_CLOSED' if access['state']=='tiktok_window_closed' else
                            'FREQUENCY_CAP' if access['state']=='tiktok_capacity' else 'CAPABILITY_UNKNOWN')
            if step['purpose']!='service' or step['template'] or len(step['text'])>500:
                return deny('CAPABILITY_UNKNOWN')
        if channel=='whatsapp':
            from .zernio_sandbox import lookup
            from . import zernio_phone
            phone=zernio_phone.lookup(db,tid,aid)
            session=lookup(db,tid,aid)
            if phone:
                if not zernio_phone.active(phone,bound['grant_version'],allowed) or step['template']:
                    return deny('CAPABILITY_UNKNOWN')
            elif (not session or not session['activated_at'] or session['expires_at']<=allowed
                    or session['recipient']!=peer['provider_user_id'] or session['grant_version']!=bound['grant_version']):
                return deny('CAPABILITY_UNKNOWN')
    elif channel in ('telegram','tiktok'):
        return deny('CAPABILITY_UNKNOWN')
    reason=consent(db,tid,ident,'followup_'+step['purpose'],clock)
    if reason:
        return deny(reason)
    if step['purpose']=='marketing' and not peer['marketing_consent']:
        return deny('CONSENT_REQUIRED')
    if one(db,"""SELECT 1 FROM campaign_recipients WHERE tenant_id=? AND identity_id=?
            AND state IN ('pending','queued','dispatching')""",(tid,ident)):
        return deny('CAMPAIGN_ACTIVE')
    if not step['template']:
        from .agent_engine import render_variables
        if not render_variables(db,ticket,account,step['text']):
            return deny('VARIABLE_UNAVAILABLE')
    if step['template']:
        if channel!='whatsapp':
            return deny('TEMPLATE_UNAPPROVED')
        template=one(db,"""SELECT * FROM service_templates WHERE tenant_id=? AND account_id=? AND name=?
            AND language=? AND status='APPROVED' AND checked_at>? AND checked_at<=?""",
            (tid,aid,step['template'],step['language'],allowed-DAY,clock))
        category='MARKETING' if step['purpose']=='marketing' else 'UTILITY'
        if not template or template['category']!=category:
            return deny('TEMPLATE_UNAPPROVED')
        reason=consent(db,tid,ident,'template_messages',clock)
        if reason:
            return deny(reason)
    elif channel not in ('telegram','tiktok') and allowed-last['occurred_at']>=DAY:
        return deny('TEMPLATE_REQUIRED' if channel=='whatsapp' else 'WINDOW_CLOSED')
    try:
        service.policy(db,account,ticket,dict(kind='template' if step['template'] else 'text',
                       template=step['template'],language=step['language'],parameters=[]),clock=allowed)
    except (HTTPException,ValueError,TypeError,AttributeError,KeyError):
        return deny('TEMPLATE_UNAPPROVED' if step['template'] else 'CAPABILITY_UNKNOWN')
    reason=quota(db,tid,aid,ident,clock,cfg['daily_limit'],exclude)
    if reason:
        return deny(reason)
    return outcome('QUIET_HOURS' if allowed>max(at,clock) else 'ELIGIBLE',zone,allowed)
