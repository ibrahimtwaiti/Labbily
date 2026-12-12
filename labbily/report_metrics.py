"""Version 1 report definitions. All inputs come from an already scoped Snapshot."""
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from statistics import mean

from fastapi import HTTPException

from .db import rows
from .report_facts import turns

FAILURES = {'failed','blocked','dead'}
BINS = ('<1m','1–5m','5–15m','15–60m','≥60m')


def average(values):
    return mean(values) if values else None


def pct(n, total):
    return 100*n/total if total else None


def metric(value, unit='count', n=None, total=None):
    return dict(value=value, unit=unit, numerator=n, denominator=total, samples=total,
                status='unavailable' if value is None else 'observed')


def rate(n, total):
    return metric(pct(n,total),'percent',n,total)


def duration(values):
    return metric(average(values),'seconds',sum(values),len(values))


def distribution(values):
    counts = dict.fromkeys(BINS,0)
    for v in values:
        counts[BINS[sum(v >= b for b in (60,300,900,3600))]] += 1
    return counts


def group(items, key):
    groups = defaultdict(list)
    for item in items:
        groups[item[key]].append(item)
    return groups


def logical_messages(items):
    """Only one attempt per recipient step. Keep the successful attempt across stale failures."""
    result = {}
    for item in items:
        key = (item['recipient_id'],item['step']) if item['recipient_id'] else item['id']
        old = result.get(key)
        if old and (old['status'] not in FAILURES, old['attempt'] or 0) >= (
                item['status'] not in FAILURES, item['attempt'] or 0):
            continue
        result[key] = item
    return sorted(result.values(), key=lambda m:(m['occurred_at'],m['id']))


def delivery(items):
    sent = [m for m in items if m['accepted']]
    eligible = [m for m in items if m['channel'] in ('whatsapp','messenger')
                and (m['accepted'] or m['status'] in FAILURES)]
    finished = [m for m in items if m['accepted'] or m['status'] in FAILURES]
    count=lambda group: sum(m.get('weight',1) for m in group)
    delivered = count(m for m in eligible if m['status'] in ('read','delivered'))
    read = count(m for m in eligible if m['status']=='read')
    failed = count(m for m in finished if m['status'] in FAILURES)
    replied = count(m for m in sent if m['replied'])
    sent_n,eligible_n,finished_n=count(sent),count(eligible),count(finished)
    return {'sent':metric(sent_n), 'delivered':metric(delivered if eligible else None),
            'read':metric(read if eligible else None), 'failed':metric(failed), 'replied':metric(replied),
            'delivery_rate':rate(delivered,eligible_n), 'read_rate':rate(read,eligible_n),
            'failure_rate':rate(failed,finished_n), 'reply_rate':rate(replied,sent_n)}


def failure_row(report,m):
    return dict(time=m['occurred_at'],origin=m['origin'],user=report.person(m['author_id']),
                contact='•••'+m['customer_id'][-4:] if m['customer_id'] else None,account=report.account(m['account_id']),
                kind=m['kind'],content='•••',error=m['status'],ticket=m['ticket_id'])


class FailureRows:
    """Keep the numbered API. Seek by (time,id) for the default descending order.
    For arbitrary jumps derive the pivot in the same authorized statement.
    User-selected sorts use only the masked display values, never raw contacts.
    """
    def __init__(self,report,total):
        self.report,self.total=report,total

    def __len__(self):
        return self.total

    def __iter__(self):
        if self.total>5000:
            raise HTTPException(422,'report_export_empty_or_too_large')
        data=self.fetch(0,5001)
        if len(data)>5000:
            raise HTTPException(422,'report_export_empty_or_too_large')
        return iter(data)

    def fetch(self,offset,size,sort='',descending=False):
        s=self.report.s
        base,args=s.logical_source(outgoing=True)
        order='occurred_at DESC,id DESC'
        columns={'time':'occurred_at','origin':'origin','kind':'kind','error':'status',
                 'ticket':'ticket_id','content':None,
                 'contact':"CASE WHEN customer_id<>'' THEN right(customer_id,4) END"}
        if sort and (not self.total or sort not in (*columns,'account','user')):
            raise HTTPException(422,'invalid_report_sort')
        if offset>=self.total:
            return []
        source=base+""", failures AS (
            SELECT id,occurred_at,origin,author_id,customer_id,account_id,kind,status,ticket_id
            FROM logical WHERE direction='out' AND status IN ('failed','blocked','dead'))
            SELECT * FROM failures """
        if sort in ('user','account'):
            import json
            names=s.people if sort=='user' else {k:v['label'] for k,v in s.accounts.items()}
            key='author_id' if sort=='user' else 'account_id'
            columns[sort]="coalesce(?::jsonb ->> "+key+",'—')"
            args=(*args,json.dumps(names))
        if columns.get(sort):
            order=columns[sort]+(' DESC NULLS FIRST,' if descending else ' ASC NULLS LAST,')+order
        elif offset:
            source+='WHERE (occurred_at,id)<(SELECT occurred_at,id FROM failures ORDER BY occurred_at DESC,id DESC OFFSET ? LIMIT 1) '
            args=(*args,offset-1)
            offset=0
        data=rows(s.db,source+'ORDER BY '+order+' LIMIT ? OFFSET ?',(*args,size,offset))
        return [failure_row(self.report,m) for m in data]


def episodes(events, messages):
    """Do not assign a legacy closure to an invented opening."""
    timeline = group(messages,'ticket_id')
    for ticket, changes in group(events,'ticket_id').items():
        spans = []
        current = None
        for change in changes:
            kind, at = change['kind'], change['occurred_at']
            if kind in ('opened','reopened'):
                current = dict(opened=at, closed=None, closer=None, first=change['assignee_id'],
                               last=change['assignee_id'], ticket=ticket, channel=change['channel'],
                               account=change['account_id'], contact=change['customer_id'], messages=[])
                spans.append(current)
            elif current:
                if change['assignee_id']:
                    current['last'] = change['assignee_id']
                    current['first'] = current['first'] or current['last']
                if kind == 'closed':
                    if at >= current['opened']:
                        current.update(closed=at, closer=change['actor_id'])
                    current = None
            elif kind == 'closed':
                spans.append(dict(opened=None, closed=at, closer=change['actor_id'], first=None,
                                  last=change['assignee_id'], ticket=ticket, channel=change['channel'],
                                  account=change['account_id'], contact=change['customer_id'], messages=[]))
        pos = 0
        for msg in timeline.get(ticket, []):
            if not spans:
                break
            at = msg['occurred_at']
            while pos+1 < len(spans) and (spans[pos+1]['opened'] or spans[pos+1]['closed']) <= at:
                pos += 1
            span = spans[pos]
            if span['opened'] is not None and span['opened'] <= at and (span['closed'] is None or at <= span['closed']):
                span['messages'].append(msg)
        for span in spans:
            span['turns'] = list(turns(span['messages']))
            yield span


class Report:
    def __init__(self, snap):
        self.s = snap
        self.metrics, self.groups, self.tables, self.series = {}, {}, {}, {}
        self.reasons = []

    def account(self, ident):
        return self.s.accounts.get(ident,{}).get('label') or '—'

    def person(self, ident):
        return self.s.people.get(ident) or '—'

    def series_for(self, name, keys):
        current = date.fromisoformat(self.s.day(self.s.start))
        stop = date.fromisoformat(self.s.day(self.s.end))
        data = {}
        while current < stop:
            data[current.isoformat()] = dict.fromkeys(keys, 0)
            current += timedelta(days=1)
        self.series[name] = data
        return data

    def lifecycle(self, events=None, cohort=None):
        s = self.s
        if events is None:
            events = s.contact_events()
        stages = ['new','interested','payment']
        custom = rows(s.db,'SELECT id,name FROM contact_stages WHERE tenant_id=? ORDER BY position,id',(s.tid,))
        stages += [r['id'] for r in custom] + ['customer','uninterested']
        labels = {r['id']:r['name'] for r in custom}
        visits, moved, losses = defaultdict(set), defaultdict(set), defaultdict(set)
        dwell, destinations = defaultdict(list), defaultdict(Counter)
        users, ends, buckets = Counter(), Counter(), Counter()
        for start, end, prefix in [(s.start,s.end,''),(s.previous,s.start,'prior_')]:
            entrants, archived = 0, []
            outcomes = defaultdict(list)
            for cid, history in group(events,'contact_id').items():
                window = [e for e in history if start<=e['occurred_at']<end]
                entries = [e for e in window if e['stage']=='new']
                terminal = [e for e in window if e['stage'] in ('customer','uninterested')]
                if s.actor and not any(e['assignee_id']==s.actor for e in window):
                    continue
                if entries:
                    entrants += 1
                    first = entries[0]['occurred_at']
                    result = next((e for e in terminal if e['occurred_at']>=first),None)
                    if result and (not s.actor or result['assignee_id']==s.actor):
                        outcomes[result['stage']].append(result['occurred_at']-first)
                    if cohort is not None and not prefix:
                        bucket = cohort[s.day(first)]
                        bucket['entrants'] += 1
                        if result and (not s.actor or result['assignee_id']==s.actor):
                            bucket['won' if result['stage']=='customer' else 'lost'] += 1
                archive = next((e for e in window if e['kind']=='archive' and
                                (not s.actor or s.actor==e['assignee_id'])),None)
                if archive:
                    age = archive['occurred_at']-int(datetime.fromisoformat(archive['created_at']).timestamp())
                    if age>=0:
                        archived.append(age)
                if prefix:
                    continue
                if terminal and (not s.actor or terminal[0]['assignee_id']==s.actor):
                    winner = terminal[0]
                    ends[winner['stage']] += 1
                    if winner['stage']=='customer' and winner['assignee_id'] in s.people:
                        users[winner['assignee_id']] += 1
                last = None
                for event in window:
                    stage = event['stage']
                    if not stage:
                        continue
                    if not s.actor or event['assignee_id']==s.actor:
                        visits[stage].add(cid)
                        if last:
                            src = last['stage']
                            dwell[src].append(event['occurred_at']-last['occurred_at'])
                            if src in stages and stages.index(src)+1<len(stages) and stages[stages.index(src)+1]==stage:
                                moved[src].add(cid)
                            if stage=='uninterested':
                                losses[src].add(cid)
                                destinations[src][stage] += 1
                        if stage=='uninterested':
                            day = date.fromisoformat(s.day(event['occurred_at']))
                            mode = s.filters.get('grouping')
                            if mode=='week':
                                day -= timedelta(days=day.weekday())
                            if mode=='month':
                                day = day.replace(day=1)
                            buckets[day.isoformat()] += 1
                    last = event
            for key, values in [('conversion',outcomes['customer']), ('churn',outcomes['uninterested'])]:
                self.metrics[prefix+key] = rate(len(values),entrants)
                self.metrics[prefix+key+'_time'] = duration(values)
            self.metrics[prefix+'archive_count'] = metric(len(archived))
            self.metrics[prefix+'archive_mean'] = duration(archived)
            if not prefix:
                self.groups['archive_distribution'] = distribution(archived)
        self.groups.update(user_performance={self.person(k):v for k,v in users.most_common()},outcomes=ends,
                           journey={labels.get(k,k):len(visits[k]) for k in stages},loss_stages=dict(sorted(buckets.items())))
        self.tables['stages'] = [dict(stage=labels.get(k,k), next_rate=pct(len(moved[k]),len(visits[k]))
                                     if k not in ('customer','uninterested') else None,
                                     dwell=average(dwell[k]), churn=pct(len(losses[k]),len(visits[k])),
                                     destination=destinations[k].most_common(1)[0][0] if destinations[k] else None)
                                for k in stages]

    def conversations(self):
        self.activity('conversations')

    def responses(self):
        self.activity('responses')

    def users(self):
        self.activity('users')

    def activity(self, report):
        s = self.s
        messages=s.activity_messages(responses_only=report=='responses')
        if messages is None:
            messages=logical_messages(s.messages(history=True))
        spans = episodes(s.ticket_events(),messages)
        series = self.series_for('trend',('opened','closed'))
        opened, closed, wins = Counter(), Counter(), defaultdict(set)
        opened_by, closed_by = Counter(), Counter()
        reply, first = defaultdict(list), defaultdict(list)
        previous, previous_first, means = [], [], []
        details = []
        for ep in spans:
            op, cl = ep['opened'], ep['closed']
            started = op is not None and s.start<=op<s.end and (not s.actor or s.actor==ep['first'])
            ended = cl is not None and s.start<=cl<s.end and (not s.actor or s.actor==ep['closer'])
            if started:
                series[s.day(op)]['opened'] += 1
                opened[ep['account']] += 1
                opened_by[ep['first']] += 1
            if ended:
                series[s.day(cl)]['closed'] += 1
                closed[ep['closer']] += 1
                closed_by[ep['last']] += 1
            samples = []
            for n, (user,at,seconds) in enumerate(ep['turns']):
                if s.actor and s.actor!=user:
                    continue
                if s.start<=at<s.end:
                    reply[user].append(seconds)
                    samples.append(seconds)
                    if n==0:
                        first[user].append(seconds)
                elif s.previous<=at<s.start:
                    previous.append(seconds)
                    if n==0:
                        previous_first.append(seconds)
            if samples:
                means.append(average(samples))
            if report=='users' or (not samples if report=='responses' else not (started or ended)):
                continue
            initial = ep['turns'][0] if ep['turns'] else None
            counts = Counter()
            for m in ep['messages']:
                counts[m['direction']] += m.get('weight',1)
            item = dict(contact='•••'+ep['contact'][-4:] if ep['contact'] else None,
                        account=self.account(ep['account']),opened_at=op,inbound=counts['in'],outbound=counts['out'],
                        first_seconds=initial[2] if initial else None,ticket=ep['ticket'])
            if report=='responses':
                item.update(responder=self.person(initial[0]) if initial else None, channel_type=ep['channel'],
                            mean_seconds=average(samples))
            else:
                item.update(state='closed' if cl else 'opened',closed_at=cl,closer=self.person(ep['closer']),
                            first_user=self.person(ep['first']),last_user=self.person(ep['last']),
                            resolution=cl-op if cl and op else None)
            details.append(item)
        if report=='users':
            for e in s.contact_events():
                if e['stage']=='customer' and e['occurred_at']>=s.start and e['assignee_id'] in s.people:
                    wins[e['assignee_id']].add(e['contact_id'])
            people = [dict(user=name, won=len(wins[ident]),first_count=len(first[ident]),
                           first_seconds=average(first[ident]),reply_count=len(reply[ident]),
                           mean_seconds=average(reply[ident]),opened=opened_by[ident],closed=closed_by[ident])
                      for ident,name in s.people.items() if not s.actor or ident==s.actor]
            self.tables['performance'] = people
            self.groups['reply_samples'] = {p['user']:p['reply_count'] for p in people if p['reply_count']}
            self.groups['conversions'] = {p['user']:p['won'] for p in sorted(people,key=lambda p:-p['won']) if p['won']}
            self.groups['reply_ranking'] = {p['user']:p['mean_seconds'] for p in
                sorted(people,key=lambda p:p['mean_seconds'] or 0) if p['reply_count']}
        elif report=='responses':
            all_first = sum(first.values(),[])
            self.metrics.update(first_mean=duration(all_first), prior_first_mean=duration(previous_first),
                                reply_mean=duration(sum(reply.values(),[])),prior_reply_mean=duration(previous))
            self.groups.update(first_distribution=distribution(all_first),episode_distribution=distribution(means))
            self.tables['responses'] = details
        else:
            self.metrics.update(opened=metric(sum(opened.values())),closed=metric(sum(closed.values())))
            self.groups.update(opened_by_channel={self.account(k):v for k,v in opened.items()},
                               closed_by_user={self.person(k):v for k,v in closed.items()})
            self.tables['conversations'] = details

    def messages(self):
        buckets=self.s.message_buckets()
        items=logical_messages(self.s.messages()) if buckets is None else buckets
        outbound=[m for m in items if m['direction']=='out']
        inbound=[m for m in items if m['direction']=='in']
        def counts(group,label):
            result=Counter()
            for m in group:
                result[label(m)]+=m.get('weight',1)
            return result
        self.metrics.update(inbound=metric(sum(m.get('weight',1) for m in inbound)),
                            outbound=metric(sum(m.get('weight',1) for m in outbound)),**delivery(outbound))
        self.groups.update(inbound=counts(inbound,lambda m:m['channel']),
                           channel=counts(outbound,lambda m:self.account(m['account_id'])),
                           origin=counts(outbound,lambda m:m['origin'] or 'unknown'),
                           kind=counts(outbound,lambda m:m['kind']),
                           subtype=counts(outbound,lambda m:m['category'] or m['template_name'] or m['kind']))
        templates=defaultdict(list)
        for m in outbound:
            if m['kind']=='template' and m['channel']=='whatsapp':
                templates[(m['template_name'],m['category'])].append(m)
        self.groups['template_categories']=counts((m for ms in templates.values() for m in ms),lambda m:m['category'] or 'unknown')
        self.tables['failures']=(FailureRows(self,self.metrics['failed']['value']) if buckets is not None else
                                  [failure_row(self,m) for m in reversed(outbound) if m['status'] in FAILURES])
        self.tables['templates']=[dict(template=k[0],category=k[1],
            sent=sum(m.get('weight',1)*m['accepted'] for m in ms),
            failed=sum(m.get('weight',1) for m in ms if m['status'] in FAILURES)) for k,ms in templates.items()]
        self.delivery_series(outbound)

    def delivery_series(self, messages):
        keys = ('sent','delivered','read','replied','failed')
        series = self.series_for('delivery', keys)
        daily = defaultdict(list)
        for m in messages:
            daily[self.s.day(m['occurred_at'])].append(m)
        for day in series:
            measures = delivery(daily[day])
            series[day] = {k:v['value'] for k,v in measures.items()}
            series[day]['eligible'] = measures['delivery_rate']['denominator']
            series[day]['finished'] = measures['failure_rate']['denominator']
        if any(m['channel'] not in ('whatsapp','messenger') for m in messages):
            self.reasons.append('unsupported_receipts')

    def campaigns(self):
        s = self.s
        sends = logical_messages(s.messages(campaigns=True))
        self.metrics.update(delivery(sends))
        self.metrics['recipients'] = metric(len({m['customer_id'] for m in sends if m['customer_id']}))
        self.groups['messages'] = Counter(self.account(m['account_id']) for m in sends)
        self.delivery_series(sends)
        self.tables['campaigns'] = []
        runs = s.runs()
        grouped = group(sends,'campaign_id')
        progress = s.progress(list(grouped)) if runs is not None else {}
        for ident, items in grouped.items():
            values = delivery(items)
            self.tables['campaigns'].append(dict(campaign=items[0]['campaign'],
                **{k:values[k]['value'] for k in ('sent','delivered','read','replied','reply_rate')},
                progress=progress.get(ident)))
        self.tables['recipients'] = [dict(campaign=m['campaign'],contact='•••'+m['customer_id'][-4:] if m['customer_id'] else None,
            phone='•••',state=m['status'],sent=m['accepted'],delivered=int(m['status'] in ('delivered','read')),
            read=int(m['status']=='read'),replied=m['replied'],ticket=m['ticket_id']) for m in sends]
        if runs is None:
            self.reasons.append('restricted_runs')
            self.metrics.update(completed=metric(None),failed_runs=metric(None))
            return
        trend = self.series_for('trend',('completed','failed_runs'))
        complete = []
        failed = 0
        for run in {r['id']:r for r in runs}.values():
            if run['state']=='partial':
                self.reasons.append('partial_campaign')
                continue
            if run['state']=='completed':
                complete.append(run)
            else:
                failed += 1
            trend[s.day(run['occurred_at'])]['completed' if run['state']=='completed' else 'failed_runs'] += 1
        self.metrics.update(completed=metric(len(complete)),failed_runs=metric(failed))
        self.groups.update(channel=Counter(self.account(c['account_id']) for c in complete),
                           sender=Counter(self.person(c['launched_by']) for c in complete))
