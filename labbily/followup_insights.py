"""Additive, aggregate-only reporting. Never turn cohort association into a causal claim."""
from datetime import datetime,timezone
import json
import time
from zoneinfo import ZoneInfo

from fastapi import Depends,HTTPException
from pydantic import Field

from .db import audit,one,rows,tenant_zone,transaction
from .followups import BASE,Strict,admin,get,router,user
from .report_facts import period
from .report_metrics import rate
from .security import digest,permit


class FollowupRange(Strict):
    start:str=Field('',max_length=10)
    end:str=Field('',max_length=10)
    channel:str=Field('',pattern='^[a-z_]{0,40}$')
    account:str=Field('',max_length=128)
    sequence:str=Field('',max_length=128)


class FollowupExport(FollowupRange):
    snapshot:str=Field(pattern='^[a-f0-9]{64}$')


def aggregate(db,u,filters,clock):
    tid=u['tenant_id']
    zone=tenant_zone(db,tid)
    _,start,stop=period(filters.start,filters.end,zone)
    args=[tid,start,stop]
    extra=''
    for key,value,table in [('a.channel',filters.channel,''),('r.account_id',filters.account,'service_accounts'),
                            ('r.sequence_id',filters.sequence,'followup_sequences')]:
        if value:
            if table:
                get(db,table,value,u)
            extra+=' AND '+key+'=?'
            args.append(value)
    cohort="""WITH cohort AS (SELECT r.* FROM followup_runs r JOIN service_accounts a
        ON r.tenant_id=a.tenant_id AND r.account_id=a.id
        WHERE r.tenant_id=? AND r.created_at>=? AND r.created_at<?"""+extra+"""),
        steps AS (SELECT o.run_id,o.state,o.message_id,o.accepted_at,o.due_at FROM followup_occurrences o
            JOIN cohort c ON o.tenant_id=c.tenant_id AND o.run_id=c.id),
        facts AS (SELECT f.run_id,f.kind,f.reason FROM followup_facts f
            JOIN cohort c ON f.tenant_id=c.tenant_id AND f.run_id=c.id) """
    result_rows=rows(db,cohort+""", runs AS (SELECT COUNT(*) AS enrolled,
        COUNT(*)+COALESCE(SUM(c.step),0) AS scheduled,
        COUNT(CASE WHEN expires_at<=? THEN 1 END) AS mature,
        COUNT(CASE WHEN expires_at<=? AND accepted>0 THEN 1 END) AS reached,
        COUNT(CASE WHEN expires_at<=? AND accepted>0 AND replied>0 THEN 1 END) AS replied,
        COUNT(CASE WHEN expires_at<=? AND converted>0 THEN 1 END) AS goals,
        COUNT(CASE WHEN state='stopped' AND reason IN ('CANCELLED','DISABLED','OPT_OUT','SEQUENCE_INACTIVE',
          'RECONCILED','DISCONNECTED','CONSENT_REVOKED') THEN 1 END) AS cancelled,
        COUNT(CASE WHEN state='active' AND due_at<=? AND NOT EXISTS (
          SELECT 1 FROM followup_occurrences o WHERE o.run_id=c.id AND o.tenant_id=c.tenant_id AND o.step=c.step)
          THEN 1 END) AS overdue
        FROM cohort c LEFT JOIN (
          SELECT run_id,COUNT(accepted_at) AS accepted FROM steps GROUP BY run_id
        ) s ON s.run_id=c.id LEFT JOIN (
          SELECT run_id,COUNT(CASE WHEN kind='reply' THEN 1 END) AS replied,
          COUNT(CASE WHEN kind='goal' THEN 1 END) AS converted FROM facts GROUP BY run_id
        ) f ON f.run_id=c.id),
        attempts AS (SELECT COUNT(*) AS reserved,COUNT(accepted_at) AS accepted,
        COUNT(CASE WHEN state IN ('read','delivered') AND accepted_at IS NOT NULL THEN 1 END) AS delivered,
        COUNT(CASE WHEN state IN ('failed','dead') THEN 1 END) AS failed,
        COUNT(CASE WHEN state='unknown' THEN 1 END) AS uncertain,
        COUNT(CASE WHEN state IN ('queued','retry','dispatching') THEN 1 END) AS queued
        FROM steps), blocks AS (SELECT reason,COUNT(*) AS total FROM facts WHERE kind='blocked' GROUP BY reason)
        SELECT runs.*,attempts.*,blocks.reason,blocks.total FROM runs CROSS JOIN attempts
        LEFT JOIN blocks ON 1=1 ORDER BY blocks.total DESC,blocks.reason""",(*args,*([clock]*5)))
    reasons=[dict(reason=row['reason'],total=row['total']) for row in result_rows if row['reason']]
    totals={k:v for k,v in result_rows[0].items() if k not in ('reason','total')}
    totals.update(eligible=totals['enrolled'],pending=totals['enrolled']-totals['mature'],
                  blocked=sum(x['total'] for x in reasons))
    def local(ts):
        return datetime.fromtimestamp(ts,timezone.utc).astimezone(ZoneInfo(zone)).date().isoformat()
    result=dict(start=local(start),end=local(stop-1),zone=zone,totals=totals,reasons=reasons,
                reply_rate=rate(totals['replied'],totals['reached']),goal_rate=rate(totals['goals'],totals['mature']),
                costs=dict(currency='USD',unit='micro',simulation=True,provider_estimate=0,meta_estimate=0,
                           provider_invoice=None,meta_invoice=None,external_spend=0))
    scope=filters.model_dump(exclude={'snapshot'})
    result['snapshot']=digest(json.dumps([tid,scope,result],sort_keys=True))
    return result


@router.post(BASE+'/insights')
def report(data:FollowupRange,u=Depends(user)):
    admin(u)
    permit(u,'reports')
    with transaction() as db:
        return aggregate(db,u,data,int(time.time()))


@router.post(BASE+'/insights/export')
def export(data:FollowupExport,u=Depends(user)):
    admin(u)
    permit(u,'reports')
    with transaction() as db:
        result=aggregate(db,u,data,int(time.time()))
        if result['snapshot']!=data.snapshot:
            raise HTTPException(409,'STALE_REPORT')
        audit(db,u,'report.export','followup',data.snapshot)
        return result
