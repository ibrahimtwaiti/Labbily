"""One conversation owner, local knowledge only. Apply to a bound account, never direct Meta."""
import re
import time
from . import zernio
from .db import one

CONSENT='conversation_automation'


def scrub(text):
    text=re.sub(r'(?i)\b(?:bearer|token|password|secret)\s*[:= ]\s*\S+', '[private]',text)
    text=re.sub(r'\S+@\S+\.\S+', '[email]',text)
    return re.sub(r'(?<!\w)\+?\d[\d ()-]{6,}\d', '[phone]',text)


def access(db,t,manual=False):
    tid=t['tenant_id']
    row=one(db,"""SELECT b.*,p.enabled,a.channel,a.state,a.ai_paused,i.customer_id
        FROM service_identities i JOIN service_accounts a ON a.id=i.account_id AND a.tenant_id=i.tenant_id
        JOIN channel_bindings b ON b.account_id=a.id AND b.tenant_id=a.tenant_id
        JOIN channel_profiles p ON p.tenant_id=b.tenant_id
        WHERE i.id=? AND i.tenant_id=?""",(t['identity_id'],tid))
    if not row:
        return None
    if row['channel'] not in ('instagram','messenger','whatsapp','tiktok'):
        return 'human_only'
    if row['ai_paused'] or t['status'] in ('closed','resolved') or t['snoozed_until']>int(time.time()):
        return 'paused'
    if not manual and (t['automation_paused'] or t['assignee_id']):
        return 'human'
    if any(zernio.decision(row,op)!='eligible' for op in ('dm.read','dm.reply')):
        return 'grant'
    if one(db,'SELECT 1 FROM contact_profiles WHERE blocked=1 AND contact_id=?',(row['customer_id'],)):
        return 'blocked'
    if not one(db,"""SELECT id FROM service_consents WHERE tenant_id=? AND identity_id=?
               AND purpose=? AND revoked_at IS NULL""",(tid,t['identity_id'],CONSENT)):
        return 'consent'
    if one(db,'SELECT 1 FROM channel_sandbox WHERE tenant_id=? AND account_id=? AND expires_at>?',
           (tid,row['account_id'],int(time.time()))):
        return 'human_only'
    if row['channel']=='tiktok':
        from .zernio_tiktok import status
        return 'local' if status(db,row,t,int(time.time()))['state']=='eligible' else 'window'
    if row['channel']=='whatsapp':
        from . import zernio_phone
        phone=zernio_phone.lookup(db,tid,row['account_id'])
        if phone and not zernio_phone.active(phone,row['grant_version'],int(time.time())):
            return 'grant'
    latest=one(db,"""SELECT c.status,o.owner FROM service_messages m JOIN channel_items c
        ON c.tenant_id=m.tenant_id AND c.account_id=m.account_id AND c.platform_id=m.provider_id
        LEFT JOIN channel_control o ON o.tenant_id=c.tenant_id AND o.account_id=c.account_id AND o.thread_id=c.thread_id
        WHERE m.tenant_id=? AND m.ticket_id=? AND m.account_id=? AND m.direction='in' AND c.surface='dm'
        AND c.imported=0 ORDER BY m.occurred_at DESC,m.id DESC LIMIT 1""",(tid,t['id'],row['account_id']))
    if not latest or latest['owner'] not in (None,'app') or latest['status']=='standby':
        return 'standby'
    if int(time.time())-t['last_customer_at']>=86400:
        return 'window'
    return 'local'


def handoff(db,t,account):
    tid=t['tenant_id']
    decision=access(db,t)
    last=one(db,"""SELECT result FROM agent_runs WHERE tenant_id=? AND ticket_id=?
                ORDER BY created_at DESC,id DESC LIMIT 1""",(tid,t['id']))
    owner='human' if t['assignee_id'] or t['automation_paused'] else 'inbox'
    if decision=='standby':
        owner='external'
    elif decision=='local':
        from .agent_engine import deployment
        if one(db,"""SELECT id FROM workflow_runs WHERE tenant_id=? AND ticket_id=?
                AND state IN ('queued','running','waiting')""",(tid,t['id'])):
            owner='workflow'
        elif deployment(db,tid,account):
            owner='assistant'
    action=last['result'] if last else 'inbound'
    if owner=='human':
        if t['status']=='waiting_internal' and not t['assignee_id']:
            decision='human_requested'
        elif t['assignee_id']:
            action='manual'
    return {'owner':owner,'reason':decision,'last_action':action,
            'suggest':access(db,t,manual=True)=='local','revision':t['version']}


def control_changed(db,tid,aid,thread,owner):
    from .flow_runtime import stop_ticket_runs
    matches=db.execute("""SELECT DISTINCT m.ticket_id FROM channel_items c JOIN service_messages m
        ON m.provider_id=c.platform_id AND m.tenant_id=c.tenant_id AND m.account_id=c.account_id
        WHERE c.tenant_id=? AND c.account_id=? AND c.thread_id=? AND c.surface='dm'""",(tid,aid,thread))
    for record in matches.fetchall():
        ident=record['ticket_id']
        db.execute('UPDATE service_tickets SET version=version+1 WHERE tenant_id=? AND id=?',(tid,ident))
        if owner!='app':
            stop_ticket_runs(db,ident,'external_control')
