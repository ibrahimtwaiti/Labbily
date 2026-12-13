"""Tenant-scoped queue health; only aggregate counts leave this module."""
import time
from .db import transaction, rows, postgres
from .service import settings


def _sources():
    # Fixed projections only. No job body, failure message, account label or caller-supplied SQL.
    epoch = ("CAST(EXTRACT(EPOCH FROM CAST(created_at AS timestamptz)) AS bigint)"
             if postgres() else "unixepoch(created_at)")
    return {
        'agents': f"""SELECT state, {epoch} created, next_attempt, claimed_at, attempts
            FROM agent_jobs WHERE tenant_id=? AND state IN ('queued','running')""",
        'inbound': """SELECT e.state, e.received_at created, e.next_attempt, CAST(NULL AS bigint) claimed_at, e.attempts
            FROM service_events e JOIN service_accounts a ON a.id=e.account_id
            WHERE a.tenant_id=? AND e.state IN ('pending','dead')""",
        'outbound': """SELECT state, created_at created, next_attempt, claimed_at, attempts
            FROM service_outbox WHERE tenant_id=? AND state IN ('queued','retry','sending','unknown','dead','failed','blocked')""",
        'media': """SELECT j.state, m.created_at created, j.next_attempt, CAST(NULL AS bigint) claimed_at, j.attempts
            FROM service_media_jobs j JOIN service_messages m ON m.id=j.message_id AND m.tenant_id=j.tenant_id
            WHERE j.tenant_id=? AND j.state IN ('pending','dead','rejected')""",
        'email': """SELECT j.state, j.created_at created, j.next_attempt, j.claimed_at, j.attempts
            FROM email_jobs j JOIN users u ON u.id=j.user_id
            WHERE u.tenant_id=? AND j.state IN ('pending','retry','failed','sending')""",
        'deletions': """SELECT state, created_at created, next_attempt, CAST(NULL AS bigint) claimed_at, attempts
            FROM deletion_jobs WHERE tenant_id=? AND state!='completed'""",
        'leads': """SELECT state, created_at created, next_attempt, next_attempt-120 claimed_at, attempts
            FROM meta_lead_events WHERE tenant_id=? AND state!='done'""",
        'page_posts': """SELECT state, created_at created, next_attempt, claimed_at, attempts
            FROM meta_page_posts WHERE tenant_id=? AND state!='published'"""
    }


def queue_health(tenant_id, clock=None, max_age=300):
    clock = int(time.time()) if clock is None else clock
    if max_age < 1:
        raise ValueError('invalid queue age threshold')
    sources = _sources()
    # Each subquery emits exactly one row even for an empty queue. The oldest
    # retry is measured from its scheduled availability, never its initial wait.
    sql = ' UNION ALL '.join(f"""
        SELECT '{name}' AS queue,
               count(*) FILTER (WHERE waiting) AS pending,
               count(*) FILTER (WHERE waiting AND next_attempt<=?) AS due,
               count(*) FILTER (WHERE waiting AND (state='retry' OR attempts>0)) AS retrying,
               count(*) FILTER (WHERE state='dead') AS dead,
               min(CASE WHEN created>next_attempt THEN created ELSE next_attempt END)
                  FILTER (WHERE waiting AND next_attempt<=?) AS oldest,
               count(*) FILTER (WHERE state IN ('dead','unknown','failed','blocked','blocked_hold','rejected')) AS needs_review,
               count(*) FILTER (WHERE state IN ('sending','processing','running')
                                 AND (claimed_at IS NULL OR claimed_at<?)) AS stuck_sending
        FROM (SELECT q.*, state IN ('pending','queued','retry') AS waiting FROM ({source}) q) work
    """ for name, source in sources.items())
    with transaction() as db:
        paused = settings(db, tenant_id)['sending_paused']
        counts = rows(db, sql, (clock, clock, clock-300, tenant_id) * len(sources))
    result = {}
    for count in counts:
        name = count.pop('queue')
        oldest = count.pop('oldest')
        age = max(0, clock-oldest) if oldest is not None else 0
        is_paused = name == 'outbound' and paused
        healthy = not (count['needs_review'] or count['stuck_sending']) and (is_paused or age <= max_age)
        result[name] = {**count, 'oldest_due_seconds': age, 'paused': is_paused, 'healthy': healthy}
    return {'queues': result, 'healthy': all(q['healthy'] for q in result.values()),
            'threshold_seconds': max_age, 'measured_at': clock,
            'note': 'Queue state is not a worker heartbeat or proof of platform delivery.'}


def platform_queue_counts(db):
    """Aggregate persisted work without reading job payloads or credentials."""
    sources=(
        ('inbound','service_events','state'),('outbound','service_outbox','state'),
        ('media','service_media_jobs','state'),('email','email_jobs','state'),
        ('deletions','deletion_jobs','state'),('leads','meta_lead_events','state'),
        ('page_posts','meta_page_posts','state'),('agents','agent_jobs','state'),
        ('knowledge','agent_documents','index_state'),('workflows','workspace_flow_runs','state'),
        ('legacy_inbound','webhook_events','status')
    )
    query=' UNION ALL '.join(
        f"SELECT '{name}' AS queue,{column} AS state,count(*) AS count FROM {table} GROUP BY {column}"
        for name,table,column in sources
    )
    counts={name:{} for name,_,_ in sources}
    for item in rows(db,query):
        counts[item['queue']][item['state']]=item['count']
    return counts
