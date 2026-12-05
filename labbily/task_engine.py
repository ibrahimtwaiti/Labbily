"""P9-R5 advanced tasks: details, rich text, recurrence, reminders and task notifications.

Occurrences of a recurring task are ordinary rows in `tasks`, linked through task_details(series_id, occurrence_at),
which is unique: generating again after a retry or a worker restart never creates a duplicate. Reminders and overdue
notices are claimed with a conditional UPDATE and stored through access_policy.notify (dedupe key, quiet hours), from
the existing durable-job tick: no new worker and no polling from the browser.
"""
import json
import re
from datetime import datetime, timedelta, timezone
from html import escape
from html.parser import HTMLParser
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from .db import one, rows, uid, now
from .access_policy import notify

KINDS = ('todo', 'call', 'meeting', 'follow_up', 'email', 'visit')
REMINDER_CHOICES = (0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080)
MAX_REMINDERS = 5
HORIZON_DAYS = 90        # occurrences exist this far ahead; the tick extends the window
EXTEND_WITHIN_DAYS = 60
MAX_OCCURRENCES = 366
MAX_BODY = 20000


def utc_text(value):
    """Normalize any aware ISO time to one sortable UTC text form."""
    try:
        parsed = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        if parsed.tzinfo is None:
            raise ValueError
    except ValueError:
        raise HTTPException(422, 'التاريخ غير صالح') from None
    return parsed.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def clock_text(moment=None):
    return (moment or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def parse_utc(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


# ---- Rich text: a strict allowlist; everything else becomes text. ----------------------------------------------
ALLOWED = {'b', 'strong', 'i', 'em', 'u', 'a', 'ul', 'ol', 'li', 'p', 'br', 'div', 'span'}
VOID = {'br'}


class _Sanitizer(HTMLParser):
    def __init__(self, members):
        super().__init__(convert_charrefs=True)
        self.out, self.stack, self.members, self.mentions, self.skip = [], [], members, set(), 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'template', 'iframe', 'object', 'svg', 'math'):
            self.skip += 1
            return
        if self.skip or tag not in ALLOWED:
            return
        attrs = dict(attrs)
        extra = ''
        if tag == 'a':
            href = (attrs.get('href') or '').strip()
            if not re.match(r'^(https?://|mailto:)[^\s<>"]+$', href, re.I):
                return
            extra = f' href="{escape(href, quote=True)}" target="_blank" rel="noopener noreferrer nofollow"'
        if tag == 'span':
            member = attrs.get('data-mention') or ''
            if member not in self.members:
                return
            self.mentions.add(member)
            extra = f' data-mention="{escape(member, quote=True)}" class="mention"'
        self.out.append(f'<{tag}{extra}>')
        if tag not in VOID:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        if tag == 'br' and not self.skip:
            self.out.append('<br>')

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'template', 'iframe', 'object', 'svg', 'math'):
            self.skip = max(0, self.skip - 1)
            return
        if tag in self.stack:
            while self.stack:
                open_tag = self.stack.pop()
                self.out.append(f'</{open_tag}>')
                if open_tag == tag:
                    break

    def handle_data(self, data):
        if not self.skip:
            self.out.append(escape(data, quote=False))


def sanitize_rich(value, members):
    """Returns (html, mentioned user ids). `members` are the ids that may be mentioned (same organization)."""
    if not isinstance(value, str):
        raise HTTPException(422, 'يرجى التحقق من الحقل: body')
    if len(value) > MAX_BODY * 2:
        raise HTTPException(422, 'task_body_too_long')
    parser = _Sanitizer(set(members))
    parser.feed(value)
    parser.close()
    parser.out.extend(f'</{tag}>' for tag in reversed(parser.stack))
    clean = ''.join(parser.out).strip()
    if len(clean) > MAX_BODY:
        raise HTTPException(422, 'task_body_too_long')
    return clean, parser.mentions


# ---- Recurrence -------------------------------------------------------------------------------------------------
def parse_rule(data):
    """{"freq": daily|weekly|monthly, "interval": 1..30, "weekdays": [0..6] (Monday=0),
        "end": {"type": never|date|count, "date": "YYYY-MM-DD", "count": 1..366}}"""
    if not isinstance(data, dict):
        raise HTTPException(422, 'recurrence_invalid')
    freq = data.get('freq')
    if freq not in ('daily', 'weekly', 'monthly'):
        raise HTTPException(422, 'recurrence_invalid')
    interval = data.get('interval', 1)
    if not isinstance(interval, int) or not 1 <= interval <= 30:
        raise HTTPException(422, 'recurrence_invalid')
    weekdays = data.get('weekdays') or []
    if not isinstance(weekdays, list) or any(not isinstance(d, int) or not 0 <= d <= 6 for d in weekdays) or len(weekdays) > 7:
        raise HTTPException(422, 'recurrence_invalid')
    end = data.get('end') or {'type': 'never'}
    if not isinstance(end, dict) or end.get('type') not in ('never', 'date', 'count', 'before'):
        raise HTTPException(422, 'recurrence_invalid')
    clean_end = {'type': end['type']}
    if end['type'] == 'date':
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(end.get('date', ''))):
            raise HTTPException(422, 'recurrence_invalid')
        clean_end['date'] = end['date']
    if end['type'] == 'count':
        count = end.get('count')
        if not isinstance(count, int) or not 1 <= count <= MAX_OCCURRENCES:
            raise HTTPException(422, 'recurrence_invalid')
        clean_end['count'] = count
    if end['type'] == 'before':
        clean_end['before'] = utc_text(end.get('before'))
    return {'freq': freq, 'interval': interval, 'weekdays': sorted(set(weekdays)) if freq == 'weekly' else [], 'end': clean_end}


def _add_months(moment, months):
    month = moment.month - 1 + months
    year, month = moment.year + month // 12, month % 12 + 1
    days = [31, 29 if year % 4 == 0 and (year % 100 or year % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
    if moment.day > days:
        return None   # a monthly rule on the 31st skips shorter months rather than drifting
    return moment.replace(year=year, month=month)


def occurrences(rule, start_utc, until_utc, zone):
    """Occurrences from the series start up to `until`, in wall-clock time of the organization (so 09:00 stays 09:00)."""
    tz = ZoneInfo(zone)
    start = parse_utc(start_utc).astimezone(tz)
    until = parse_utc(until_utc).astimezone(tz)
    end = rule['end']
    if end['type'] == 'date':
        until = min(until, datetime.fromisoformat(end['date'] + 'T23:59:59').replace(tzinfo=tz))
    if end['type'] == 'before':
        until = min(until, parse_utc(end['before']).astimezone(tz) - timedelta(seconds=1))
    limit = end.get('count', MAX_OCCURRENCES * 5)
    found, step = [], 0
    while len(found) < limit and step < 5000:
        if rule['freq'] == 'daily':
            moments = [start + timedelta(days=step * rule['interval'])]
        elif rule['freq'] == 'weekly':
            week_start = start - timedelta(days=start.weekday()) + timedelta(weeks=step * rule['interval'])
            days = rule['weekdays'] or [start.weekday()]
            moments = [week_start + timedelta(days=d) for d in days]
        else:
            moment = _add_months(start, step * rule['interval'])
            moments = [moment] if moment else []
        step += 1
        for moment in moments:
            # Rebuild from the wall clock so a daylight-saving change keeps the local time.
            moment = moment.replace(tzinfo=None).replace(tzinfo=tz)
            if moment < start:
                continue
            if moment > until:
                return found
            found.append(clock_text(moment))
            if len(found) >= limit:
                return found
    return found


def tenant_zone(db, tenant_id):
    row = one(db, 'SELECT timezone FROM tenants WHERE id=?', (tenant_id,))
    zone = (row or {}).get('timezone') or 'Asia/Riyadh'
    try:
        ZoneInfo(zone)
    except Exception:
        zone = 'Asia/Riyadh'
    return zone


def _insert_task(db, tenant_id, template, due, series_id=None):
    ident = uid()
    db.execute('INSERT INTO tasks(id,tenant_id,owner_id,title,due_at,status,created_at,contact_id) VALUES(?,?,?,?,?,?,?,?)',
               (ident, tenant_id, template['owner_id'], template['title'], due, 'open', now(), template.get('contact_id')))
    inserted = db.execute('INSERT INTO task_details(task_id,tenant_id,kind,body,duration_minutes,series_id,occurrence_at) VALUES(?,?,?,?,?,?,?)'
                          ' ON CONFLICT(series_id,occurrence_at) DO NOTHING',
                          (ident, tenant_id, template.get('kind', 'todo'), template.get('body', ''), template.get('duration', 0),
                           series_id, due if series_id else None)).rowcount
    if not inserted:
        db.execute('DELETE FROM tasks WHERE id=?', (ident,))
        return None
    if template.get('priority', 'normal') != 'normal':
        db.execute('INSERT INTO task_priorities(task_id,priority) VALUES(?,?)', (ident, template['priority']))
    set_reminders(db, tenant_id, ident, due, template.get('reminders', []))
    return ident


def generate(db, series, horizon_utc):
    """Create the missing occurrences after `generated_until` and up to the horizon. Idempotent."""
    rule, template = json.loads(series['rule']), json.loads(series['template'])
    zone = tenant_zone(db, series['tenant_id'])
    all_found = occurrences(rule, series['starts_at'], horizon_utc, zone)
    created = []
    for due in all_found:
        if due <= series['generated_until']:
            continue
        ident = _insert_task(db, series['tenant_id'], template, due, series['id'])
        if ident:
            created.append(ident)
    finished = rule['end']['type'] != 'never' and (
        (rule['end']['type'] == 'count' and len(all_found) >= rule['end']['count'])
        or (rule['end']['type'] in ('date', 'before') and not occurrences(rule, series['starts_at'], clock_text(parse_utc(horizon_utc) + timedelta(days=400)), zone)[len(all_found):]))
    db.execute('UPDATE task_series SET generated_until=?,ended=? WHERE id=?', (max(horizon_utc, series['generated_until']), int(finished), series['id']))
    return created


def horizon(days=HORIZON_DAYS, base=None):
    """The window end: `days` after now, or after the series start when it begins later."""
    start = datetime.now(timezone.utc)
    if base:
        start = max(start, parse_utc(base))
    return clock_text(start + timedelta(days=days))


def create_series(db, u, rule, template, starts_at):
    ident = uid()
    db.execute('INSERT INTO task_series(id,tenant_id,rule,template,starts_at,generated_until,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)',
               (ident, u['tenant_id'], json.dumps(rule), json.dumps(template), starts_at, '0', u['id'], now()))
    series = one(db, 'SELECT * FROM task_series WHERE id=?', (ident,))
    created = generate(db, series, horizon(base=starts_at))
    return ident, created


def series_start(first_occurrence, new_due, zone):
    """The rebuilt series keeps the date of its first open occurrence and takes the time of day of the edited one."""
    tz = ZoneInfo(zone)
    day = parse_utc(first_occurrence).astimezone(tz).date()
    clock = parse_utc(new_due).astimezone(tz).timetz().replace(tzinfo=None)
    return clock_text(datetime.combine(day, clock).replace(tzinfo=tz))


def end_series_before(db, series_id, boundary):
    series = one(db, 'SELECT * FROM task_series WHERE id=?', (series_id,))
    rule = json.loads(series['rule'])
    rule['end'] = {'type': 'before', 'before': boundary}
    db.execute('UPDATE task_series SET rule=?,ended=1 WHERE id=?', (json.dumps(rule), series_id))


def open_occurrences(db, series_id, tenant_id, after=None):
    query = ("SELECT t.id,d.occurrence_at FROM tasks t JOIN task_details d ON d.task_id=t.id "
             "WHERE d.series_id=? AND t.tenant_id=? AND t.status='open'")
    params = [series_id, tenant_id]
    if after:
        query += ' AND d.occurrence_at>=?'
        params.append(after)
    return rows(db, query, params)


def delete_tasks(db, ids):
    for ident in ids:
        db.execute('DELETE FROM task_priorities WHERE task_id=?', (ident,))
        db.execute('DELETE FROM tasks WHERE id=?', (ident,))


# ---- Reminders and notifications -------------------------------------------------------------------------------
def parse_reminders(value):
    if value in (None, ''):
        return []
    if not isinstance(value, list) or len(value) > MAX_REMINDERS:
        raise HTTPException(422, 'reminders_invalid')
    clean = []
    for item in value:
        if not isinstance(item, int) or not 0 <= item <= 40320:
            raise HTTPException(422, 'reminders_invalid')
        clean.append(item)
    return sorted(set(clean))


def set_reminders(db, tenant_id, task_id, due, minutes):
    keep = set(minutes)
    for row in rows(db, 'SELECT minutes_before FROM task_reminders WHERE task_id=?', (task_id,)):
        if row['minutes_before'] not in keep:
            db.execute('DELETE FROM task_reminders WHERE task_id=? AND minutes_before=?', (task_id, row['minutes_before']))
    clock = clock_text()
    for m in keep:
        at = clock_text(parse_utc(due) - timedelta(minutes=m))
        sent = None if at > clock else clock   # a reminder already in the past is not sent late
        db.execute('INSERT INTO task_reminders(id,tenant_id,task_id,minutes_before,remind_at,sent_at) VALUES(?,?,?,?,?,?)'
                   ' ON CONFLICT(task_id,minutes_before) DO UPDATE SET remind_at=excluded.remind_at,sent_at=excluded.sent_at'
                   ' WHERE task_reminders.remind_at<>excluded.remind_at',
                   (uid(), tenant_id, task_id, m, at, sent))


def notify_assignment(db, task_id, owner, actor, title, revision):
    if owner and owner != actor:
        notify(db, owner, 'مهمة جديدة مسندة إليك / Task assigned to you: ' + title[:80], task_id, 'task', f'task-assign:{task_id}:{owner}:{revision}')


def notify_mentions(db, task_id, mentioned, actor, title):
    for member in mentioned:
        if member == actor:
            continue
        if db.execute('INSERT INTO task_mentions(task_id,user_id) VALUES(?,?) ON CONFLICT(task_id,user_id) DO NOTHING', (task_id, member)).rowcount:
            notify(db, member, 'أشار إليك زميل في مهمة / You were mentioned in a task: ' + title[:80], task_id, 'mention', f'task-mention:{task_id}:{member}')


def mentionable(db, tenant_id):
    return [r['id'] for r in rows(db, 'SELECT id FROM users WHERE tenant_id=? AND active=1', (tenant_id,))]


def process_tasks(batch=50):
    """One bounded step of the durable-job tick: due reminders, overdue notices, and the recurrence window."""
    from .db import transaction
    done = 0
    clock = clock_text()
    with transaction() as db:
        for r in rows(db, "SELECT r.id,r.task_id,r.remind_at,r.minutes_before,t.owner_id,t.title,t.status FROM task_reminders r "
                          "JOIN tasks t ON t.id=r.task_id WHERE r.sent_at IS NULL AND r.remind_at<=? ORDER BY r.remind_at LIMIT ?", (clock, batch)):
            if not db.execute('UPDATE task_reminders SET sent_at=? WHERE id=? AND sent_at IS NULL', (clock, r['id'])).rowcount:
                continue
            done += 1
            if r['status'] == 'open':
                notify(db, r['owner_id'], 'تذكير بمهمة / Task reminder: ' + r['title'][:80], r['task_id'], 'task', f"task-reminder:{r['id']}:{r['remind_at']}")
        for t in rows(db, "SELECT t.id,t.owner_id,t.title,t.due_at FROM tasks t JOIN task_details d ON d.task_id=t.id "
                          "WHERE t.status='open' AND d.overdue_notified=0 AND t.due_at<? ORDER BY t.due_at LIMIT ?", (clock, batch)):
            if not db.execute('UPDATE task_details SET overdue_notified=1 WHERE task_id=? AND overdue_notified=0', (t['id'],)).rowcount:
                continue
            done += 1
            notify(db, t['owner_id'], 'مهمة متأخرة / Task overdue: ' + t['title'][:80], t['id'], 'task', f"task-overdue:{t['id']}:{t['due_at']}")
        soon = horizon(EXTEND_WITHIN_DAYS)
        for series in rows(db, 'SELECT * FROM task_series WHERE ended=0 AND generated_until<? ORDER BY generated_until LIMIT 10', (soon,)):
            generate(db, series, horizon())
            done += 1
    return done


# ---- Payload helpers used by the task API ------------------------------------------------------------------------
def details_payload(db, u, data, current=None):
    """Validate the optional advanced fields. Returns a dict with only the fields that were sent."""
    out = {}
    if 'kind' in data:
        if data['kind'] not in KINDS:
            raise HTTPException(422, 'قيمة غير صالحة: kind')
        out['kind'] = data['kind']
    if 'duration_minutes' in data:
        value = data['duration_minutes']
        if not isinstance(value, int) or not 0 <= value <= 1440:
            raise HTTPException(422, 'قيمة غير صالحة: duration_minutes')
        out['duration'] = value
    if 'body' in data:
        out['body'], out['mentions'] = sanitize_rich(data['body'] or '', mentionable(db, u['tenant_id']))
    if 'reminders' in data:
        out['reminders'] = parse_reminders(data['reminders'])
    if data.get('recurrence'):
        out['rule'] = parse_rule(data['recurrence'])
    return out


def save_details(db, tenant_id, task_id, values):
    db.execute('INSERT INTO task_details(task_id,tenant_id) VALUES(?,?) ON CONFLICT(task_id) DO NOTHING', (task_id, tenant_id))
    sets = {k: values[k] for k in ('kind', 'body') if k in values}
    if 'duration' in values:
        sets['duration_minutes'] = values['duration']
    if sets:
        db.execute('UPDATE task_details SET ' + ','.join(k + '=?' for k in sets) + ' WHERE task_id=?', (*sets.values(), task_id))
