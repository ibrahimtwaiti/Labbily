"""One authorized, bounded snapshot for each report, table or export."""
from collections import Counter
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from fastapi import HTTPException

from .access_policy import channel_scope, ticket_scope
from .db import one, rows, tenant_zone, postgres
from .report_facts import period
from .service import capabilities

REPORTS = ('lifecycle','users','messages','conversations','responses','campaigns')
LIMIT = 20000
FILTERS = {'start','end','channel_type','channel_id','user_id','source','campaign_name','sent_by','grouping'}
SOURCES = ('manual','import','api','channel','lead_form','wa_widget')


def bounded(db, sql, args):
    data = rows(db, sql + f' LIMIT {LIMIT + 1}', args)
    if len(data) > LIMIT:
        raise HTTPException(422, 'narrow_report_range')
    return data


def registry(db, user):
    tid = user['tenant_id']
    grants, args = channel_scope(user)
    accounts = rows(db, """SELECT a.id,a.label,a.channel,a.state FROM service_accounts a
        WHERE a.tenant_id=?""" + grants + ' ORDER BY a.label,a.id', (tid,*args))
    types = {a['channel']: capabilities(a['channel']) for a in accounts}
    for a in accounts:
        a['messaging'] = types[a['channel']]['messaging']
    people = rows(db, """SELECT id,name,active FROM users WHERE tenant_id=?
        AND role IN ('admin','supervisor','sales','marketing','services') ORDER BY name,id""", (tid,))
    if user['role'] == 'supervisor':
        managed = rows(db, """SELECT w.id,m.user_id FROM workspace_teams w LEFT JOIN workspace_team_members m
            ON w.id=m.team_id WHERE w.tenant_id=? AND w.manager_id=?""", (tid,user['id']))
        if managed:
            allowed = {m['user_id'] for m in managed} | {user['id']}
            people = [u for u in people if u['id'] in allowed]
    # Labels form group keys. Never merge two members or accounts with identical names.
    for items,key in [(accounts,'label'),(people,'name')]:
        counts = Counter(r[key] for r in items)
        seen = set(counts)
        for i,row in enumerate(items,1):
            if counts[row[key]]>1:
                base = row[key]
                while f'{base} ({i})' in seen:
                    i += 1
                row[key] = f'{base} ({i})'
                seen.add(row[key])
    return {'accounts': accounts, 'types': types, 'people': people, 'sources': SOURCES,
            'export': user['role']=='admin'}


class Snapshot:
    def __init__(self, db, user, filters):
        self.db, self.user, self.tid = db, user, user['tenant_id']
        self.zone = tenant_zone(db, self.tid)
        self.tz = ZoneInfo(self.zone)
        self.previous, self.start, self.end = period(filters.get('start'), filters.get('end'), self.zone)
        self.filters = {k:v.strip() for k,v in filters.items() if v and k in FILTERS}
        self.options = registry(db, user)
        self.people = {r['id']:r['name'] for r in self.options['people']}
        self.accounts = {a['id']:a for a in self.options['accounts']}
        self.actor = self.filters.get('user_id')
        self.sender = self.filters.get('sent_by')
        self.source = self.filters.get('source')
        self.name = self.filters.get('campaign_name','').casefold()
        channel, account = self.filters.get('channel_type'), self.filters.get('channel_id')
        if any(i and i not in self.people for i in (self.actor,self.sender)) or (
                channel and channel not in self.options['types']) or (account and account not in self.accounts):
            raise HTTPException(404, 'report_filter_unavailable')
        if (account and channel and self.accounts[account]['channel'] != channel or
                self.source and self.source not in SOURCES or len(self.name)>100 or
                self.filters.get('grouping','day') not in ('day','week','month')):
            raise HTTPException(422, 'invalid_report_filters')
        self.channels, self.args = '', []
        for field, value in [('a.channel', channel), ('a.id',account)]:
            if value:
                self.channels += ' AND ' + field + '=?'
                self.args.append(value)
        self.scope, self.scope_args = ticket_scope(user)
        self.scope += self.channels
        self.scope_args.extend(self.args)
        self.source_filter = ''
        if self.source:
            self.source_filter = """ AND EXISTS (SELECT 1 FROM report_contact_events src
                WHERE src.tenant_id=t.tenant_id AND src.contact_id=i.customer_id
                AND src.kind='created' AND src.source=?)"""
            self.scope_args.append(self.source)
        self.scope += self.source_filter
        self.joins = """ JOIN service_identities i ON i.id=t.identity_id AND i.tenant_id=t.tenant_id
                         JOIN service_accounts a ON a.id=i.account_id AND a.tenant_id=t.tenant_id """
        applied = one(db,'SELECT applied_at FROM schema_migrations WHERE version=38')
        stamp = datetime.fromisoformat(str(applied['applied_at']))
        self.since = int((stamp if stamp.tzinfo else stamp.replace(tzinfo=timezone.utc)).timestamp())

    def day(self, stamp):
        return datetime.fromtimestamp(stamp,self.tz).date().isoformat()

    def contact_events(self):
        # An unlinked contact is an organization-level CRM fact. Scoped readers never infer it.
        fallback = self.user['role']=='admin' and not self.channels
        sql = """SELECT e.contact_id,e.kind,e.stage,e.previous_stage,e.occurred_at,e.assignee_id,
                   e.account_id,e.source,c.created_at FROM report_contact_events e
                 JOIN contacts c ON c.id=e.contact_id AND c.tenant_id=e.tenant_id
                 LEFT JOIN service_tickets t ON t.id=e.ticket_id AND t.tenant_id=e.tenant_id
                 LEFT JOIN service_identities i ON i.id=t.identity_id AND i.tenant_id=e.tenant_id
                 LEFT JOIN service_accounts a ON a.id=i.account_id AND a.tenant_id=e.tenant_id
                 WHERE e.tenant_id=? AND e.occurred_at>=? AND e.occurred_at<?
                 AND ((t.id IS NOT NULL AND e.account_id=a.id"""
        scope, args = ticket_scope(self.user)
        sql += scope + self.channels + ')'
        if fallback:
            sql += ' OR (e.ticket_id IS NULL AND e.account_id IS NULL)'
        sql += ')'
        params = [self.tid,self.previous,self.end,*args,*self.args]
        if self.source:
            sql += ' AND e.source=?'
            params.append(self.source)
        return bounded(self.db,sql+' ORDER BY e.occurred_at,e.recorded_at,e.id',params)

    def ticket_events(self):
        sql = """SELECT e.*,a.channel,a.id account_id,i.customer_id FROM report_ticket_events e
                 JOIN service_tickets t ON t.id=e.ticket_id AND t.tenant_id=e.tenant_id""" + self.joins
        sql += """ WHERE e.tenant_id=? AND e.occurred_at<? AND (e.occurred_at>=? OR
            EXISTS (SELECT 1 FROM service_messages m WHERE m.tenant_id=e.tenant_id AND m.ticket_id=e.ticket_id
            AND m.occurred_at>=? AND m.occurred_at<?) OR EXISTS (SELECT 1 FROM report_ticket_events z
            WHERE z.ticket_id=e.ticket_id AND z.tenant_id=e.tenant_id AND z.occurred_at>=? AND z.occurred_at<?))"""
        return bounded(self.db,sql+self.scope+' ORDER BY e.ticket_id,e.revision',
                       (self.tid,self.end,self.previous,self.previous,self.end,self.previous,self.end,*self.scope_args))

    def message_source(self, history=False, campaigns=False):
        sql = """SELECT m.id,m.ticket_id,m.account_id,m.author_id,m.direction,m.kind,m.status,m.occurred_at,
                 a.channel,CASE WHEN r.id IS NULL THEN i.customer_id ELSE r.contact_id END customer_id,d.origin,d.template_name,d.category,d.accepted_at,
                 s.recipient_id,s.step,s.attempt,c.id campaign_id,c.name campaign,c.launched_by,
                 CASE WHEN m.provider_id IS NOT NULL AND m.provider_id<>'' THEN 1 ELSE 0 END accepted,
                 CASE WHEN m.direction='out' AND EXISTS (SELECT 1 FROM service_messages b WHERE b.tenant_id=m.tenant_id
                    AND b.account_id=m.account_id AND b.reply_to_id=m.id AND b.direction='in'
                    AND b.occurred_at>=m.occurred_at AND b.ticket_id=m.ticket_id) THEN 1 ELSE 0 END replied
                 FROM service_messages m JOIN service_tickets t ON t.id=m.ticket_id AND t.tenant_id=m.tenant_id"""
        sql += self.joins + """
                 LEFT JOIN report_dispatch d ON d.message_id=m.id AND d.tenant_id=m.tenant_id
                 LEFT JOIN campaign_sends s ON s.message_id=m.id AND s.tenant_id=m.tenant_id
                 LEFT JOIN campaign_recipients r ON r.id=s.recipient_id AND r.tenant_id=m.tenant_id
                 LEFT JOIN workspace_campaigns c ON c.id=r.campaign_id AND c.tenant_id=m.tenant_id
                 WHERE m.tenant_id=? AND m.account_id=a.id AND m.direction IN ('in','out') AND m.occurred_at<?"""
        params = [self.tid,self.end]
        if history:
            sql += """ AND (m.occurred_at>=? OR EXISTS (SELECT 1 FROM service_messages z
                WHERE z.tenant_id=m.tenant_id AND z.ticket_id=m.ticket_id AND z.occurred_at>=? AND z.occurred_at<?)
                OR EXISTS (SELECT 1 FROM report_ticket_events e WHERE e.tenant_id=m.tenant_id AND e.ticket_id=m.ticket_id
                AND e.occurred_at>=? AND e.occurred_at<?))"""
            params.extend([self.previous,self.previous,self.end,self.previous,self.end])
        else:
            sql += ' AND m.occurred_at>=?'
            params.append(self.start)
        if campaigns:
            sql += ' AND c.id IS NOT NULL'
            if self.sender:
                sql += ' AND c.launched_by=?'
                params.append(self.sender)
        if self.actor and not history:
            sql += ' AND m.author_id=?'
            params.append(self.actor)
        return sql+self.scope, (*params,*self.scope_args)

    def logical_source(self, history=False, outgoing=False):
        base, args = self.message_source(history)
        if outgoing:
            base+=" AND m.direction='out'"
        if history and outgoing:
            base = ("SELECT id,ticket_id,direction,author_id,origin,occurred_at,accepted_at,"
                    "recipient_id,step,attempt,status FROM (" + base + ") activity")
        # Preserve the oracle's stable first attempt on equal ranks. Recipient-less
        # rows remain singleton partitions. Apply grants and time bounds first.
        return """WITH ranked AS (
            SELECT src.*,row_number() OVER (
                PARTITION BY CASE WHEN recipient_id IS NULL OR recipient_id='' THEN id END,
                recipient_id,step ORDER BY (status IN ('failed','blocked','dead')),
                coalesce(attempt,0) DESC, occurred_at,id) AS preference
            FROM (""" + base + """) src
        ), logical AS (SELECT * FROM ranked WHERE preference=1) """, args

    def message_buckets(self):
        if not postgres():
            return None
        source,args=self.logical_source(outgoing=True)
        # Incoming messages have no campaign send attempts. Their only grouping
        # dimension is the authorized channel, so avoid sorting inbound payloads.
        sql=source+"""SELECT (to_timestamp(occurred_at) AT TIME ZONE ?)::date AS day,
            direction,channel,account_id,origin,kind,template_name,category,status,accepted,replied,
            count(*) AS weight,min(occurred_at) AS occurred_at,min(id) AS first_id
            FROM logical GROUP BY 1,2,3,4,5,6,7,8,9,10,11
            UNION ALL
            SELECT NULL,'in',a.channel,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,count(*),NULL,NULL
            FROM service_messages m JOIN service_tickets t ON t.id=m.ticket_id AND t.tenant_id=m.tenant_id""" + self.joins + """
            WHERE m.tenant_id=? AND m.account_id=a.id AND m.direction='in'
            AND m.occurred_at>=? AND m.occurred_at<?""" + self.scope
        params=(*args,self.zone,self.tid,self.start,self.end,*self.scope_args)
        if self.actor:
            sql+=' AND m.author_id=?'
            params+= (self.actor,)
        return bounded(self.db,sql+' GROUP BY a.channel ORDER BY occurred_at,first_id',params)

    def activity_messages(self, responses_only=False):
        if not postgres():
            return None
        base, args = self.logical_source(True, outgoing=True)
        # Ranking still sees every retry. Only activity fields need to cross the
        # materialization boundary (no message bodies or delivery subqueries).
        eligible = ''
        if responses_only:
            base += """, qualifying AS (
                SELECT DISTINCT ticket_id FROM logical WHERE origin='human'
                AND author_id IS NOT NULL AND accepted_at>=? AND accepted_at<?)"""
            args = (*args, self.previous, self.end)
            eligible = " AND t.id IN (SELECT ticket_id FROM qualifying)"

        # Sort only episode and human-acceptance boundaries. At second precision
        # an open starts a range at its timestamp, a close or reply just after it.
        # The first range extends into history so pending turns keep their clock.
        # width_bucket assigns each inbound timestamp to the interval whose
        # lower bound is inclusive. Collapse each run to its first time and weight.
        sql = base + """, visible AS MATERIALIZED (
            SELECT t.id ticket_id, t.tenant_id, a.id account_id
            FROM service_tickets t""" + self.joins + """
            WHERE t.tenant_id=?""" + self.scope + eligible + """
            AND (EXISTS (SELECT 1 FROM service_messages z WHERE z.tenant_id=t.tenant_id
                 AND z.ticket_id=t.id AND z.occurred_at>=? AND z.occurred_at<?)
              OR EXISTS (SELECT 1 FROM report_ticket_events e WHERE e.tenant_id=t.tenant_id
                 AND e.ticket_id=t.id AND e.occurred_at>=? AND e.occurred_at<?))
        ), edges AS (
            SELECT ticket_id, ?::bigint boundary FROM visible
            UNION
            SELECT ticket_id, accepted_at+1 FROM logical
                WHERE origin='human' AND author_id IS NOT NULL AND accepted_at<?
            UNION
            SELECT e.ticket_id, e.occurred_at + CASE WHEN e.kind='closed' THEN 1 ELSE 0 END
            FROM report_ticket_events e JOIN visible v
                ON e.tenant_id=v.tenant_id AND e.ticket_id=v.ticket_id
            WHERE e.occurred_at<? AND e.kind IN ('opened','reopened','closed')
        ), cutoffs AS (
            SELECT ticket_id, array_agg(boundary ORDER BY boundary) bounds
            FROM edges GROUP BY ticket_id
        )
        SELECT id,ticket_id,direction,author_id,origin,occurred_at,accepted_at,1 AS weight
            FROM logical""" + (" WHERE ticket_id = ANY(ARRAY(SELECT ticket_id FROM qualifying))" if responses_only else "") + """
        UNION ALL
        SELECT NULL,v.ticket_id,'in',NULL,NULL,min(m.occurred_at),NULL,count(*)
            FROM visible v JOIN cutoffs c ON c.ticket_id=v.ticket_id
            JOIN service_messages m ON m.tenant_id=v.tenant_id AND m.account_id=v.account_id
                AND m.ticket_id=v.ticket_id AND m.direction='in' AND m.occurred_at<?
            GROUP BY v.ticket_id, width_bucket(m.occurred_at,c.bounds)
        ORDER BY occurred_at,id"""
        window = (self.previous, self.end, self.previous, self.end)
        return bounded(self.db, sql, (*args, self.tid, *self.scope_args, *window, self.end, self.end, self.end, self.end))

    def messages(self, history=False, campaigns=False):
        sql, args = self.message_source(history,campaigns)
        data = bounded(self.db, sql+' ORDER BY m.occurred_at,m.id',args)
        return [m for m in data if not self.name or self.name in (m['campaign'] or '').casefold()]

    def runs(self):
        grants, params = channel_scope(self.user)
        sql = """SELECT c.id,c.name,c.launched_by,c.account_id,e.state,e.occurred_at
                 FROM report_campaign_events e JOIN workspace_campaigns c ON c.id=e.campaign_id AND c.tenant_id=e.tenant_id
                 JOIN service_accounts a ON a.id=c.account_id AND a.tenant_id=c.tenant_id
                 WHERE c.tenant_id=? AND e.occurred_at>=? AND e.occurred_at<?
                 AND e.state IN ('completed','failed','partial')""" + grants + self.channels
        args = [self.tid,self.start,self.end,*params,*self.args]
        if self.sender:
            sql += ' AND c.launched_by=?'
            args.append(self.sender)
        if self.user['role'] == 'supervisor':
            # Run totals concern a whole audience, which can cross team boundaries.
            if one(self.db,'SELECT id FROM workspace_teams WHERE tenant_id=? AND manager_id=? LIMIT 1',
                   (self.tid,self.user['id'])):
                return None
        return [r for r in bounded(self.db,sql+' ORDER BY e.revision',args) if self.name in r['name'].casefold()]

    def progress(self, ids):
        # Only IDs returned by the scoped send query. Team-limited readers cannot see run-wide totals.
        if not ids:
            return {}
        result = {}
        for offset in range(0,len(ids),500):
            part = ids[offset:offset+500]
            marks = ','.join('?'*len(part))
            groups = rows(self.db,f'''SELECT campaign_id,COUNT(*) planned,
                SUM(CASE WHEN state='pending' THEN 0 ELSE 1 END) processed
                FROM campaign_recipients WHERE tenant_id=? AND campaign_id IN ({marks})
                GROUP BY campaign_id''',(self.tid,*part))
            result.update({g['campaign_id']:100*g['processed']/g['planned'] for g in groups})
        return result
