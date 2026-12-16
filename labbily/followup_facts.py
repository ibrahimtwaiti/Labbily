"""Small additive facts. One association per trusted event, most recent eligible run wins."""
import json
import re
from .db import rows
from .security import digest


def fact(db,tenant,run,step,kind,reason,key,at):
    safe=reason if re.fullmatch('[A-Z_]{1,60}',reason) else 'POLICY'
    db.execute("""INSERT INTO followup_facts VALUES(?,?,?,?,?,?,?)
        ON CONFLICT DO NOTHING""",(tenant,run,step,kind,safe,digest(json.dumps(key)),at))


def attribute(db,tid,identity,event,stamp,clock,goal):
    if not event or stamp>clock:
        return
    matches=rows(db,"""SELECT r.id,v.spec,MAX(o.accepted_at) AS last_sent
        FROM followup_runs r JOIN followup_versions v ON v.tenant_id=r.tenant_id AND v.account_id=r.account_id
        AND v.sequence_id=r.sequence_id AND v.revision=r.version
        LEFT JOIN followup_occurrences o ON o.tenant_id=r.tenant_id AND o.run_id=r.id AND o.accepted_at<?
        WHERE r.tenant_id=? AND r.identity_id=? AND r.created_at<=? AND r.expires_at>?
        AND (r.state IN ('active','completed') OR (r.state='stopped' AND r.reason='REPLIED' AND r.updated_at>=?))
        GROUP BY r.id,v.spec,r.created_at ORDER BY COALESCE(MAX(o.accepted_at),0) DESC,r.created_at DESC,r.id""",
        (stamp,tid,identity,stamp,stamp,stamp))
    for row in matches:
        if goal=='reply':
            if not row['last_sent']:
                continue
            fact(db,tid,row['id'],-1,'reply','REPLIED',[identity,event],stamp)
        if json.loads(row['spec'])['goal']==goal:
            fact(db,tid,row['id'],-1,'goal','GOAL_REACHED',[identity,goal,event],stamp)
            break
        if goal=='reply':
            break
