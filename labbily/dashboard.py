"""Role-scoped operational views sharing report scope, clock and observations."""
import json
import time
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from statistics import median
from typing import Literal

from fastapi import Depends, HTTPException
from pydantic import Field

from . import agent_engine, service
from .agent_api import Input
from .db import one, rows, transaction, postgres
from .main import user
from .report_metrics import Report, distribution, pct
from .report_reader import Snapshot, bounded
from .security import PERMISSIONS, permit
from .service_api import router


class Selection(Input):
    view: Literal['executive','operations','crm','automation']='executive'
    start: str = Field('',max_length=10)
    end: str = Field('',max_length=10)
    channel_id: str = Field('',max_length=120)
    user_id: str = Field('',max_length=120)
    team_id: str = Field('',max_length=120)


class Widget(Input):
    key: str = Field(max_length=40)
    hidden: bool = False
    size: Literal['half','full']='half'


class Settings(Input):
    view: Literal['executive','operations','crm','automation']
    revision: int = Field(ge=0)
    widgets: list[Widget] = Field(max_length=12)


def views(u):
    grants = PERMISSIONS[u['role']]
    result = {'executive':['volume','actions','channels','workload','insights']}
    if 'inbox' in grants:
        result['operations']=['volume','actions','aging','workload','channels','peak','latency','insights']
        if u['role']=='admin':
            result['operations'].append('staff')
    if 'crm' in grants:
        result['crm']=['journey','growth','sources','archive','followups']
        result['executive'].append('journey')
    if 'settings' in grants:
        result['automation']=['outcomes','workflows','usage']
        result['executive'].append('outcomes')
    return result


def preferences(db,u):
    row = one(db,'SELECT settings,revision FROM report_preferences WHERE tenant_id=? AND user_id=?',
              (u['tenant_id'],u['id']))
    return (json.loads(row['settings']),row['revision']) if row else ({},0)


def layout(u,view,prefs):
    keys = views(u).get(view)
    if not keys:
        raise HTTPException(403,'view_unavailable')
    result = [w for w in prefs.get(view,[]) if w['key'] in keys]
    existing = {w['key'] for w in result}
    return result+[dict(key=k,hidden=False,size='full' if k in ('volume','peak','journey','growth','outcomes','latency') else 'half')
                   for k in keys if k not in existing]


@router.put('/api/v2/dashboard/preferences')
def save(data: Settings,u=Depends(user)):
    permit(u,'reports')
    valid = views(u).get(data.view)
    if not valid:
        raise HTTPException(403,'view_unavailable')
    keys = [w.key for w in data.widgets]
    if len(set(keys))!=len(keys) or set(keys)-set(valid):
        raise HTTPException(422,'invalid_widget')
    with transaction() as db:
        prefs,revision = preferences(db,u)
        if data.revision!=revision:
            raise HTTPException(409,'revision_conflict')
        prefs[data.view] = [w.model_dump() for w in data.widgets]
        ident = (u['tenant_id'],u['id'])
        args = (json.dumps(prefs),revision+1,*ident)
        if revision:
            change = db.execute("""UPDATE report_preferences SET settings=?,revision=?
                WHERE tenant_id=? AND user_id=? AND revision=?""",(*args,revision))
        else:
            change = db.execute("""INSERT INTO report_preferences(settings,revision,tenant_id,user_id)
                VALUES(?,?,?,?) ON CONFLICT(tenant_id,user_id) DO NOTHING""",args)
        if change.rowcount!=1:
            raise HTTPException(409,'revision_conflict')
        return dict(revision=revision+1,widgets=layout(u,data.view,prefs))


def insight(current,prior):
    if min(current,prior)<20 or abs(current-prior)*5<prior:
        return None
    return dict(current=current,prior=prior,change=pct(current-prior,prior))


def queue(s,clock,view):
    sql = """SELECT t.id,t.status,t.team,t.assignee_id,t.created_at,t.first_human_at,t.last_customer_at,
             a.id account_id,r.score FROM service_tickets t """+s.joins+"""
             LEFT JOIN service_ratings r ON r.ticket_id=t.id AND r.tenant_id=t.tenant_id
             WHERE t.tenant_id=? AND ((t.created_at>=? AND t.created_at<?) OR t.status NOT IN ('closed','resolved')
             OR EXISTS (SELECT 1 FROM report_ticket_events e WHERE e.tenant_id=t.tenant_id AND e.ticket_id=t.id
             AND e.kind='closed' AND e.occurred_at>=? AND e.occurred_at<?))"""
    dates = (s.tid,s.previous,s.end,s.start,s.end)
    items = bounded(s.db,sql+s.scope,(*dates,*s.scope_args))
    current = [r for r in items if s.start<=r['created_at']<s.end]
    prior = sum(s.previous<=r['created_at']<s.start for r in items)
    pending = [r for r in items if r['status'] not in ('closed','resolved')]
    config = service.settings(s.db,s.tid)
    overdue = sum(not r['first_human_at'] and bool(r['last_customer_at']) and
                  service.business_seconds(r['created_at'],clock,config)>config['sla_minutes']*60 for r in pending)
    first = [r['first_human_at']-r['created_at'] for r in current if r['first_human_at'] and r['first_human_at']>=r['created_at']]
    ratings = [r['score'] for r in current if r['score'] is not None]
    closed = rows(s.db,"""SELECT e.ticket_id,MIN(e.occurred_at) stamp FROM report_ticket_events e
             JOIN service_tickets t ON t.tenant_id=e.tenant_id AND t.id=e.ticket_id"""+s.joins+"""
             WHERE e.tenant_id=? AND e.kind='closed' AND e.occurred_at>=? AND e.occurred_at<?"""+
                  s.scope+' GROUP BY e.ticket_id',(s.tid,s.start,s.end,*s.scope_args))
    trend = Report(s).series_for('volume',('created','resolved'))
    comparable = clock>=s.end and s.previous>=s.since
    if comparable:
        prior_days = Counter(s.day(r['created_at']) for r in items if s.previous<=r['created_at']<s.start)
        for day,bucket in trend.items():
            prev = (date.fromisoformat(day)-timedelta(days=len(trend))).isoformat()
            bucket['previous_created'] = prior_days[prev]
    for r in current:
        trend[s.day(r['created_at'])]['created'] += 1
    for r in closed:
        trend[s.day(r['stamp'])]['resolved'] += 1
    workload = Counter(s.people.get(r['assignee_id'],'—') for r in pending)
    result = dict(created=len(current),prior=prior,resolved=len(closed),active=len(pending),
                  unassigned=sum(not r['assignee_id'] for r in pending),overdue=overdue,trend=trend,
                  first_median=median(first) if first else None,first_samples=len(first),
                  csat=pct(sum(v>=4 for v in ratings),len(ratings)),csat_samples=len(ratings),
                  channels=Counter(s.accounts[r['account_id']]['label'] for r in current),workload=dict(workload.most_common()),
                  comparable=comparable,waiting=sum(r['status'] in ('waiting_internal','waiting_customer') for r in pending),
                  insight=insight(len(current),prior) if comparable else None)
    if view=='operations':
        starts={r['id']:r['created_at'] for r in items}
        elapsed=[r['stamp']-starts[r['ticket_id']] for r in closed if starts.get(r['ticket_id'],s.end)<=r['stamp']]
        result.update(first_distribution=distribution(first),resolution_distribution=distribution(elapsed),
                      sla=config['sla_minutes'],team_load=dict(Counter(r['team'] or '—' for r in pending).most_common())
                      if s.user['role']=='admin' else None)
        result['aging']=distribution([clock-r['created_at'] for r in pending])
        result['peak']=[[0]*24 for _ in range(7)]
        source=""" FROM service_messages m JOIN service_tickets t
            ON t.id=m.ticket_id AND t.tenant_id=m.tenant_id"""+s.joins+"""
            WHERE m.tenant_id=? AND m.direction='in' AND m.account_id=a.id AND m.occurred_at>=? AND m.occurred_at<?"""+s.scope
        params=(s.tid,s.start,s.end,*s.scope_args)
        if postgres():
            buckets=rows(s.db,"""SELECT extract(isodow FROM local_time)::int-1 AS weekday,
                extract(hour FROM local_time)::int AS hour,sum(volume)::bigint AS n
                FROM (SELECT date_trunc('hour',to_timestamp(m.occurred_at) AT TIME ZONE ?) AS local_time,
                      count(*) AS volume"""+source+" GROUP BY 1) scoped GROUP BY 1,2",(s.zone,*params))
            for bucket in buckets:
                result['peak'][bucket['weekday']][bucket['hour']]=bucket['n']
        else:
            for event in bounded(s.db,'SELECT m.occurred_at'+source,params):
                local=datetime.fromtimestamp(event['occurred_at'],s.tz)
                result['peak'][local.weekday()][local.hour]+=1
    return result


def crm(s,clock,details):
    report = Report(s)
    events = s.contact_events()
    cohort = report.series_for('contacts',('entrants','won','lost','new_contacts'))
    report.lifecycle(events,cohort)
    new = {}
    for e in events:
        if e['kind']=='created' and e['occurred_at']>=s.start:
            new.setdefault(e['contact_id'],e)
    for e in new.values():
        cohort[s.day(e['occurred_at'])]['new_contacts'] += 1
    conversion = report.metrics['conversion']
    entrants,won,lost = conversion['denominator'],conversion['numerator'],report.metrics['churn']['numerator']
    result = dict(journey=report.groups['journey'],conversion=conversion,new_contacts=len(new),cohort=cohort,
                  funnel=dict(entrants=entrants,won=won,lost=lost,undecided=entrants-won-lost),
                  prior_conversion=report.metrics['prior_conversion'] if s.previous>=s.since and clock>=s.end else None)
    if details:
        result.update(sources=Counter(e['source'] or 'unknown' for e in new.values()),
                      archive=report.groups['archive_distribution'],wins=report.groups['user_performance'])
        tasks = bounded(s.db,"""SELECT due_at FROM tasks WHERE tenant_id=? AND owner_id=? AND status='open'
                        ORDER BY due_at,id""",(s.tid,s.user['id']))
        result['followups'] = dict(open=len(tasks),overdue=sum(datetime.fromisoformat(r['due_at']).timestamp()<clock for r in tasks),
                                   due=[r['due_at'] for r in tasks[:5]])
    return result


def automation(s,details):
    iso = lambda v: datetime.fromtimestamp(v,timezone.utc).isoformat()
    handled = bounded(s.db,"""SELECT r.ticket_id,r.result,r.created_at FROM agent_runs r JOIN service_tickets t
        ON t.id=r.ticket_id AND t.tenant_id=r.tenant_id"""+s.joins+"""
        WHERE r.tenant_id=? AND r.created_at>=? AND r.created_at<?"""+s.scope,
        (s.tid,iso(s.start),iso(s.end),*s.scope_args))
    result = dict(handled=len({r['ticket_id'] for r in handled}),
                  handovers=len({r['ticket_id'] for r in handled if r['result']=='handover'}))
    if details:
        if s.previous>=s.since and s.end<=time.time():
            result['prior_runs']=one(s.db,"""SELECT count(*) n FROM agent_runs r JOIN service_tickets t
                ON t.id=r.ticket_id AND t.tenant_id=r.tenant_id"""+s.joins+"""
                WHERE r.tenant_id=? AND r.created_at>=? AND r.created_at<?"""+s.scope,
                (s.tid,iso(s.previous),iso(s.start),*s.scope_args))['n']
        result['runs']=len(handled)
        trend = Report(s).series_for('runs',('runs','transfers','succeeded','failed','cancelled'))
        for row in handled:
            point = trend[s.day(datetime.fromisoformat(row['created_at']).timestamp())]
            point['runs'] += 1
            point['transfers'] += int(row['result']=='handover')
        states = bounded(s.db,"""SELECT state,finished_at FROM workflow_runs WHERE tenant_id=? AND
            finished_at>=? AND finished_at<?""",(s.tid,s.start,s.end))
        counts = Counter()
        for row in states:
            if row['state'] in ('succeeded','failed','cancelled'):
                counts[row['state']] += 1
                trend[s.day(row['finished_at'])][row['state']] += 1
        result['run_trend']=trend
        success,failed=counts.get('succeeded',0),counts.get('failed',0)
        result.update(workflows=counts,success=pct(success,success+failed),
            agents=one(s.db,"SELECT COUNT(*) n FROM ai_agents WHERE tenant_id=? AND state='published'",(s.tid,))['n'],
            flows=one(s.db,'SELECT COUNT(*) n FROM workspace_flows WHERE tenant_id=? AND active_trigger IS NOT NULL',(s.tid,))['n'],
            usage=agent_engine.monthly_usage(s.db,s.tid)['runs'],limit=agent_engine.limits(s.db,s.tid)['monthly_runs'])
    return result


@router.post('/api/v2/dashboard/summary')
def dashboard(data:Selection,u=Depends(user)):
    permit(u,'reports')
    with transaction() as db:
        prefs,revision=preferences(db,u)
        widgets=layout(u,data.view,prefs)
        s=Snapshot(db,u,data.model_dump())
        if (s.end-s.start)>90*86400+7200:
            raise HTTPException(422,'dashboard_period_limit')
        team_view=data.view in ('operations','executive')
        if (not team_view and (data.user_id or data.team_id)) or (data.view=='automation' and data.channel_id):
            raise HTTPException(422,'invalid_widget_filters')
        teams = rows(db,'SELECT id,name FROM workspace_teams WHERE tenant_id=? ORDER BY name,id',(s.tid,)) if u['role']=='admin' else []
        if data.team_id:
            team=next((row for row in teams if row['id']==data.team_id),None)
            if not team:
                raise HTTPException(404,'team_unavailable')
            s.scope+=' AND t.team=?'
            s.scope_args.append(team['name'])
        if s.actor:
            s.scope+=' AND t.assignee_id=?'
            s.scope_args.append(s.actor)
        clock=int(time.time())
        result=dict(view=data.view,views=list(views(u)),widgets=widgets,revision=revision,timezone=s.zone,
                    start=s.day(s.start),end=s.day(s.end-1),as_of=clock,coverage_start=s.since,
                    comparable=s.previous>=s.since and clock>=s.end,partial=s.start<s.since or s.end>clock,accounts=s.options['accounts'],teams=teams,
                    people=s.options['people'] if team_view else [])
        if team_view:
            result.update(queue(s,clock,data.view))
        if 'journey' in views(u)[data.view] and not (s.actor or data.team_id):
            result.update(crm(s,clock,data.view=='crm'))
        if 'outcomes' in views(u)[data.view]:
            result.update(automation(s,data.view=='automation'))
        return result
