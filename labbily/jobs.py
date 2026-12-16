"""Fair, bounded durable-job ticks for HTTP triggers and the container worker."""
import time
from .db import transaction
from .operation_metrics import measured_tick


@measured_tick
def tick(max_jobs=20,max_seconds=18):
    from .worker import process_one
    from .service import process_event,send_outbox
    from .service_media import process_media,sweep_uploads
    from .email_verification import process_email
    from .privacy import process_deletion
    from .meta_data import process_lead
    from .page_posts import process_post
    from .agent_jobs import process_job
    from .agent_retrieval import process_knowledge
    from .flow_runtime import process_flow
    from .developer import deliver_webhooks
    from .campaign_delivery import process_campaigns
    from .graph_runtime import process_graph
    from .task_engine import process_tasks
    from .google_calendar import process_calendar
    from .followup_dispatch import process_due
    tasks=[('workflows',process_flow),('graphs',process_graph),('agents',process_job),('knowledge',process_knowledge),('inbound',process_event),('outbound',send_outbox),('media',process_media),('uploads',sweep_uploads),('legacy',process_one),('email',process_email),('deletions',process_deletion),('leads',process_lead),('page_posts',process_post),('webhooks',deliver_webhooks),('campaigns',process_campaigns),('tasks',process_tasks),('calendar',process_calendar),('followups',process_due)]
    result={name:0 for name,_ in tasks};end=time.monotonic()+max_seconds;empty=0
    # Rotate the starting queue once per tick. Queue claims still use their own
    # transactional locks, including when scheduled invocations overlap.
    with transaction() as db:
        # Expiry is checked on access. Coalesce physical cleanup across
        # overlapping triggers and commit it with the cursor reservation.
        clock = int(time.time())
        due = db.execute("INSERT INTO worker_cursors VALUES('security_cleanup',?) "
                         "ON CONFLICT(name) DO UPDATE SET position=excluded.position "
                         "WHERE worker_cursors.position<=? RETURNING position", (clock+60, clock)).fetchone()
        if due:
            _cleanup(db, clock)
        start=db.execute("INSERT INTO worker_cursors VALUES('durable_jobs',1) ON CONFLICT(name) DO UPDATE SET position=worker_cursors.position+1 RETURNING position").fetchone()[0]-1
    next_position = start + 1
    for offset in range(max_jobs+len(tasks)):
        # Reserve a complete provider timeout before beginning another operation.
        if time.monotonic() >= end or max_jobs <= 0:
            break
        if sum(result.values()) and (sum(result.values())>=max_jobs or end-time.monotonic()<15):break
        name,fn=tasks[(start+offset)%len(tasks)]
        if fn():
            result[name]+=1;empty=0
            next_position = start + offset + 1
            if name in {'email','deletions','media','agents','knowledge','webhooks','calendar'}:break # Multipart network work uses its own bounded timeouts.
        else:
            empty+=1
            if empty>=len(tasks):break
    if next_position != start + 1:
        with transaction() as db:
            # Leave any newer overlapping tick's reservation intact.
            db.execute("UPDATE worker_cursors SET position=? WHERE name='durable_jobs' AND position=?",
                       (next_position,start+1))
    return {'processed':sum(result.values()),'queues':result}

def cleanup_expired_security_metadata():
    clock=int(time.time())
    with transaction() as db:
        _cleanup(db, clock)


def _cleanup(db, clock):
    for table in ['meta_signup_sessions','meta_page_sessions','meta_data_sessions','service_oauth_states','calendar_oauth_states']:
        db.execute('DELETE FROM '+table+' WHERE state_hash IN (SELECT state_hash FROM '+table+' WHERE expires_at<=? LIMIT 500)',(clock,))
    db.execute('DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at<=? LIMIT 500)',(clock,))
    db.execute('DELETE FROM rate_limits WHERE key IN (SELECT key FROM rate_limits WHERE expires_at<=? LIMIT 500)',(clock,))
    db.execute("UPDATE email_verifications SET token_hash='' WHERE user_id IN "
               "(SELECT user_id FROM email_verifications WHERE verified_at IS NULL "
               "AND token_hash<>'' AND expires_at<=? LIMIT 500) AND expires_at<=?", (clock, clock))
