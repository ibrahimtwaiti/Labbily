"""Workspace contact directory, lifecycle and reviewed CSV imports."""
import csv
import io
import json
import time
from typing import Literal
from fastapi import Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import Field
from .agent_api import Input, Tiny
from .db import audit, now, one, rows, transaction, uid
from .main import email, phone, user
from .security import permit
from .service_api import get, router

from .report_facts import stage_change

STAGES = ('new', 'interested', 'payment', 'customer', 'uninterested')


class Filters(Input):
    q: str = Field(default='', max_length=100)
    stage: str = Field(default='', max_length=64)
    consent: Literal['', 'yes', 'no'] = ''


class Segment(Input):
    name: Tiny
    filters: Filters


class Stage(Input):
    name: Tiny


class StageEdit(Input):
    name: Tiny


class StageOrder(Input):
    ids: list[str] = Field(min_length=1, max_length=100)


class Profile(Input):
    custom: dict[str,str] = Field(default_factory=dict,max_length=100)
    blocked: bool | None = None
    stage: str = Field(max_length=64)
    email: str = Field(default='', max_length=254)
    tags: str = Field(default='', max_length=400)
    revision: int = Field(ge=0)


class ImportFile(Input):
    csv_text: str = Field(min_length=1, max_length=30000)
    apply: bool = False


def validate_stage(db, tenant, stage):
    if stage not in STAGES and not one(db, 'SELECT id FROM contact_stages WHERE tenant_id=? AND id=?', (tenant, stage)):
        raise HTTPException(422, 'unknown_contact_stage')


@router.get('/api/v2/crm/settings')
def settings(u=Depends(user)):
    permit(u, 'contacts')
    with transaction() as db:
        args = (u['tenant_id'],)
        stages = rows(db, 'SELECT id,name,position FROM contact_stages WHERE tenant_id=? ORDER BY position,name,id', args)
        segments = rows(db, 'SELECT id,name,filters FROM contact_segments WHERE tenant_id=? ORDER BY name', args)
        for segment in segments:
            segment['filters'] = json.loads(segment['filters'])
        return {'stages': stages, 'segments': segments}


@router.post('/api/v2/crm/stages', status_code=201)
def create_stage(data: Stage, u=Depends(user)):
    permit(u, 'settings')
    with transaction() as db:
        ident = uid()
        last = db.execute('SELECT COALESCE(MAX(position),0) FROM contact_stages WHERE tenant_id=?', (u['tenant_id'],)).fetchone()[0]
        if one(db, 'SELECT id FROM contact_stages WHERE tenant_id=? AND LOWER(name)=LOWER(?)', (u['tenant_id'], data.name.strip())):
            raise HTTPException(409, 'stage_name_exists')
        db.execute('INSERT INTO contact_stages(id,tenant_id,name,position) VALUES(?,?,?,?)', (ident, u['tenant_id'], data.name.strip(), last + 1))
        audit(db, u, 'contact.stage.created', ident)
        return {'id': ident}


def _custom_stage(db, u, ident):
    stage = one(db, 'SELECT * FROM contact_stages WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
    if not stage:
        raise HTTPException(404, 'record_not_found')
    return stage


@router.put('/api/v2/crm/stages/{ident}')
def rename_stage(ident: str, data: StageEdit, u=Depends(user)):
    """CRM-03: contacts keep the stage id, so a rename shows everywhere without touching them."""
    permit(u, 'settings')
    with transaction() as db:
        _custom_stage(db, u, ident)
        if one(db, 'SELECT id FROM contact_stages WHERE tenant_id=? AND LOWER(name)=LOWER(?) AND id<>?', (u['tenant_id'], data.name.strip(), ident)):
            raise HTTPException(409, 'stage_name_exists')
        db.execute('UPDATE contact_stages SET name=? WHERE id=? AND tenant_id=?', (data.name.strip(), ident, u['tenant_id']))
        audit(db, u, 'contact.stage.renamed', ident)
    return {'ok': True}


@router.put('/api/v2/crm/stages-order')
def order_stages(data: StageOrder, u=Depends(user)):
    """The shared pipeline order of custom stages; the list must name every custom stage once."""
    permit(u, 'settings')
    with transaction() as db:
        known = {r['id'] for r in rows(db, 'SELECT id FROM contact_stages WHERE tenant_id=?', (u['tenant_id'],))}
        if len(set(data.ids)) != len(data.ids) or set(data.ids) != known:
            raise HTTPException(409, 'stage_list_changed_reload')
        for position, ident in enumerate(data.ids, 1):
            db.execute('UPDATE contact_stages SET position=? WHERE id=? AND tenant_id=?', (position, ident, u['tenant_id']))
        audit(db, u, 'contact.stage.reordered', u['tenant_id'])
    return {'ok': True}


@router.delete('/api/v2/crm/stages/{ident}')
def delete_stage(ident: str, reassign_to: str = Query(..., max_length=64), u=Depends(user)):
    """Delete a custom stage after moving its contacts, so no contact is left on a missing stage."""
    permit(u, 'settings')
    with transaction() as db:
        _custom_stage(db, u, ident)
        if reassign_to == ident:
            raise HTTPException(422, 'choose_another_stage')
        validate_stage(db, u['tenant_id'], reassign_to)
        for flow in rows(db, 'SELECT name,draft,published FROM workspace_flows WHERE tenant_id=?', (u['tenant_id'],)):
            for column in ('draft', 'published'):
                if any(step.get('action') == 'stage' and step.get('value') == ident for step in json.loads(flow[column] or '[]')):
                    raise HTTPException(409, 'stage_used_by_workflows')
        for segment in rows(db, 'SELECT filters FROM contact_segments WHERE tenant_id=?', (u['tenant_id'],)):
            if json.loads(segment['filters']).get('stage') == ident:
                raise HTTPException(409, 'stage_used_by_segments')
        moved = rows(db, 'SELECT p.contact_id FROM contact_profiles p JOIN contacts c ON c.id=p.contact_id WHERE c.tenant_id=? AND p.stage=?', (u['tenant_id'], ident))
        clock = now()
        for row in moved:
            db.execute('UPDATE contact_profiles SET stage=?,revision=revision+1 WHERE contact_id=?', (reassign_to, row['contact_id']))
            stage_change(db, u['tenant_id'], row['contact_id'], ident, reassign_to, u['id'])
        db.execute('DELETE FROM contact_stages WHERE id=? AND tenant_id=?', (ident, u['tenant_id']))
        audit(db, u, 'contact.stage.deleted', ident, 'moved ' + str(len(moved)) + ' to ' + reassign_to)
    return {'moved': len(moved)}


@router.post('/api/v2/crm/segments', status_code=201)
def create_segment(data: Segment, u=Depends(user)):
    permit(u, 'crm')
    with transaction() as db:
        if data.filters.stage:
            validate_stage(db, u['tenant_id'], data.filters.stage)
        ident = uid()
        db.execute('INSERT INTO contact_segments VALUES(?,?,?,?)', (ident, u['tenant_id'], data.name, data.filters.model_dump_json()))
        return {'id': ident}


def _directory_query(filters, tenant_id):
    """CRM-01/06: one filter definition for the list and the export, so both return the same contacts."""
    sql = """SELECT c.*,COALESCE(p.stage,'new') AS stage,COALESCE(p.email,'') AS email,
             COALESCE(p.blocked,0) AS blocked,COALESCE(p.revision,0) AS revision FROM contacts c
             LEFT JOIN contact_profiles p ON p.contact_id=c.id WHERE c.tenant_id=?"""
    args = [tenant_id]
    if filters.stage:
        sql += " AND COALESCE(p.stage,'new')=?"
        args.append(filters.stage)
    if filters.consent:
        sql += ' AND c.marketing_consent=?'
        args.append(int(filters.consent == 'yes'))
    if filters.q:
        term = '%' + filters.q.lower().replace('!', '!!').replace('%', '!%').replace('_', '!_') + '%'
        sql += """ AND (LOWER(c.name) LIKE ? ESCAPE '!' OR c.phone LIKE ? ESCAPE '!'
                    OR LOWER(c.tags) LIKE ? ESCAPE '!' OR LOWER(p.email) LIKE ? ESCAPE '!')"""
        args.extend([term] * 4)
    return sql, args


@router.get('/api/v2/crm/contacts')
def directory(filters: Filters = Depends(), before: str = Query('', max_length=120), limit: int = Query(40, ge=1, le=100), u=Depends(user)):
    permit(u, 'contacts')
    sql, args = _directory_query(filters, u['tenant_id'])
    if u['role'] in ('admin','supervisor'):
        sql = sql.replace('SELECT c.*,', '''SELECT c.*,
            (SELECT e.kind FROM report_contact_events e WHERE e.tenant_id=c.tenant_id AND e.contact_id=c.id
             AND e.kind IN ('archive','restore') ORDER BY e.recorded_at DESC,e.id DESC LIMIT 1) AS archive_state,''',1)
    if before:
        timestamp, separator, ident = before.partition('|')
        if not separator or not timestamp or not ident:
            raise HTTPException(422, 'invalid_cursor')
        sql += ' AND (c.created_at,c.id)<(?,?)'
        args.extend([timestamp, ident])
    with transaction() as db:
        items = rows(db, sql + ' ORDER BY c.created_at DESC,c.id DESC LIMIT ?', (*args, limit + 1))
    last = items[limit-1] if len(items) > limit else None
    return {'items': items[:limit], 'next': last['created_at'] + '|' + last['id'] if last else None}


EXPORT_FIELDS = ('name', 'phone', 'email', 'stage', 'tags', 'marketing_consent', 'created_at')
EXPORT_LIMIT = 5000


def safe_cell(value):
    """CSV injection guard: a cell a spreadsheet would run as a formula starts with a quote."""
    text = '' if value is None else str(value)
    return "'" + text if text[:1] in ('=', '+', '-', '@', '\t', '\r', '\n') else text


@router.get('/api/v2/crm/contacts/export')
def export_directory(filters: Filters = Depends(), fields: str = Query(','.join(EXPORT_FIELDS), max_length=200), u=Depends(user)):
    """CRM-06: the current filters, the chosen columns, at most 5000 rows, audited, never cached."""
    permit(u, 'export')
    chosen = [f.strip() for f in fields.split(',') if f.strip()]
    if not chosen or len(set(chosen)) != len(chosen) or set(chosen) - set(EXPORT_FIELDS):
        raise HTTPException(422, 'unknown_export_field')
    sql, args = _directory_query(filters, u['tenant_id'])
    with transaction() as db:
        found = rows(db, sql + ' ORDER BY c.created_at DESC,c.id DESC LIMIT ?', (*args, EXPORT_LIMIT + 1))
        if len(found) > EXPORT_LIMIT:
            raise HTTPException(422, 'export_too_large_narrow_filters')
        names = {r['id']: r['name'] for r in rows(db, 'SELECT id,name FROM contact_stages WHERE tenant_id=?', (u['tenant_id'],))}
        audit(db, u, 'contacts.export.filtered', u['tenant_id'], str(len(found)) + ' rows; ' + ','.join(chosen))
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(chosen)
    for row in found:
        row['stage'] = names.get(row['stage'], row['stage'])
        writer.writerow([safe_cell(row[f]) for f in chosen])
    return Response('\ufeff' + output.getvalue(), media_type='text/csv; charset=utf-8',
                    headers={'Content-Disposition': 'attachment; filename="contacts.csv"', 'Cache-Control': 'private, no-store'})


class Note(Input):
    body: str = Field(min_length=1, max_length=4000)
    parent_id: str = Field(default='', max_length=120)


@router.get('/api/v2/crm/contacts/{ident}/notes')
def notes(ident: str, u=Depends(user)):
    """CRM-07: internal notes, never sent to the customer; replies go one level deep."""
    permit(u, 'contacts')
    with transaction() as db:
        get(db, 'contacts', ident, u)
        return rows(db, """SELECT n.id,n.parent_id,n.body,n.created_at,n.author_id,COALESCE(a.name,'') author FROM contact_notes n
                          LEFT JOIN users a ON a.id=n.author_id WHERE n.contact_id=? AND n.tenant_id=? ORDER BY n.created_at,n.id LIMIT 500""",
                    (ident, u['tenant_id']))


@router.post('/api/v2/crm/contacts/{ident}/notes', status_code=201)
def add_note(ident: str, data: Note, u=Depends(user)):
    permit(u, 'crm')
    with transaction() as db:
        get(db, 'contacts', ident, u)
        parent = data.parent_id or None
        if parent:
            top = one(db, 'SELECT parent_id FROM contact_notes WHERE id=? AND contact_id=? AND tenant_id=?', (parent, ident, u['tenant_id']))
            if not top:
                raise HTTPException(404, 'record_not_found')
            if top['parent_id']:
                raise HTTPException(422, 'replies_are_one_level')
        note = uid()
        db.execute('INSERT INTO contact_notes(id,tenant_id,contact_id,parent_id,author_id,body,created_at) VALUES(?,?,?,?,?,?,?)',
                   (note, u['tenant_id'], ident, parent, u['id'], data.body.replace('\x00', '').strip(), int(time.time() * 1000)))
        audit(db, u, 'contact.note.created', ident)
    return {'id': note}


@router.delete('/api/v2/crm/contacts/{ident}/notes/{note}')
def delete_note(ident: str, note: str, u=Depends(user)):
    permit(u, 'crm')
    with transaction() as db:
        found = one(db, 'SELECT author_id FROM contact_notes WHERE id=? AND contact_id=? AND tenant_id=?', (note, ident, u['tenant_id']))
        if not found:
            raise HTTPException(404, 'record_not_found')
        if found['author_id'] != u['id'] and u['role'] not in ('admin', 'supervisor'):
            raise HTTPException(403, 'note_belongs_to_another_member')
        db.execute('DELETE FROM contact_notes WHERE (id=? OR parent_id=?) AND tenant_id=?', (note, note, u['tenant_id']))
        audit(db, u, 'contact.note.deleted', ident, note)
    return {'ok': True}


@router.get('/api/v2/crm/contacts/{ident}/history')
def history(ident: str, u=Depends(user)):
    permit(u, 'contacts')
    with transaction() as db:
        get(db, 'contacts', ident, u)
        return rows(db, 'SELECT stage,changed_at FROM contact_stage_history WHERE contact_id=? ORDER BY changed_at DESC,id DESC LIMIT 50', (ident,))


@router.get('/api/v2/crm/contacts/{ident}/conversations')
def contact_conversations(ident: str, u=Depends(user)):
    permit(u, 'contacts')
    permit(u, 'inbox')
    with transaction() as db:
        get(db, 'contacts', ident, u)
        query = """SELECT t.id, t.updated_at, t.status, a.channel, m.name AS assignee
                   FROM service_tickets t
                   JOIN service_identities i ON i.id=t.identity_id AND i.tenant_id=t.tenant_id
                   JOIN service_accounts a ON a.id=i.account_id AND a.tenant_id=t.tenant_id
                   LEFT JOIN users m ON m.id=t.assignee_id AND m.tenant_id=t.tenant_id
                   WHERE t.tenant_id=? AND i.customer_id=?"""
        args = [u['tenant_id'], ident]
        from .access_policy import ticket_scope
        scope_sql, scope_args = ticket_scope(u)
        query += scope_sql
        args += scope_args
        if u['role'] == 'sales':
            query += ' AND t.assignee_id=?'
            args.append(u['id'])
        return rows(db, query + ' ORDER BY t.updated_at DESC,t.id DESC LIMIT 20', args)


@router.put('/api/v2/crm/contacts/{ident}')
def update_profile(ident: str, data: Profile, u=Depends(user)):
    permit(u, 'crm')
    address = email(data.email.strip())
    with transaction() as db:
        contact=get(db, 'contacts', ident, u, True)
        validate_stage(db, u['tenant_id'], data.stage)
        previous = one(db, 'SELECT stage,email,revision,blocked FROM contact_profiles WHERE contact_id=?', (ident,)) or {'stage': 'new', 'revision': 0}
        if data.revision != previous['revision']:
            raise HTTPException(409, 'contact_changed_reload')
        blocked=previous.get('blocked',0) if data.blocked is None else int(data.blocked)
        if blocked!=previous.get('blocked',0) and u['role'] not in ('admin','supervisor'):
            raise HTTPException(403,'manager_required_to_block_contact')
        db.execute("""INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,?,?,?,?) ON CONFLICT(contact_id)
                      DO UPDATE SET stage=excluded.stage,email=excluded.email,revision=excluded.revision,blocked=excluded.blocked""",
                   (ident, data.stage, address, data.revision + 1, blocked))
        from .tags import canonical
        db.execute('UPDATE contacts SET tags=? WHERE id=? AND tenant_id=?', (canonical(db, u['tenant_id'], data.tags), ident, u['tenant_id']))
        if previous['stage'] != data.stage:
            stage_change(db, u['tenant_id'], ident, previous['stage'], data.stage, u['id'])
        triggers=[]
        if previous['stage']!=data.stage:triggers.append('stage_changed')
        from .workspace_controls import store_values
        fields_changed=store_values(db,u['tenant_id'],ident,data.custom)
        if fields_changed or contact['tags']!=data.tags.strip() or previous.get('email','')!=address:triggers.append('field_changed')
        if triggers:
            from .flow_runtime import trigger
            # Use the latest linked conversation as the execution context.
            ticket=one(db,'''SELECT t.id FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id
                             WHERE i.customer_id=? AND t.tenant_id=? ORDER BY t.updated_at DESC,t.id DESC LIMIT 1''',(ident,u['tenant_id']))
            if ticket:
                for kind in triggers:trigger(db,u['tenant_id'],ticket['id'],kind,'contact-'+ident+'-'+str(data.revision+1))
        from .developer import emit
        emit(db, u['tenant_id'], 'contact.updated', ident, {'contact_id': ident, 'changed_fields': sorted(set(triggers) | ({'stage'} if previous['stage'] != data.stage else set()))})
        audit(db, u, 'contact.profile.updated', ident)
        return {'revision': data.revision + 1}


class StageMove(Input):
    stage: str = Field(max_length=64)
    revision: int = Field(ge=0)


@router.put('/api/v2/crm/contacts/{ident}/stage')
def move_stage(ident: str, data: StageMove, u=Depends(user)):
    """CRM-01 board move: stage only, guarded by the profile revision so a stale drag is refused."""
    permit(u, 'crm')
    with transaction() as db:
        get(db, 'contacts', ident, u, True)
        validate_stage(db, u['tenant_id'], data.stage)
        previous = one(db, 'SELECT stage,revision FROM contact_profiles WHERE contact_id=?', (ident,)) or {'stage': 'new', 'revision': 0}
        if data.revision != previous['revision']:
            raise HTTPException(409, 'contact_changed_reload')
        if previous['stage'] == data.stage:
            return {'revision': previous['revision']}
        db.execute("""INSERT INTO contact_profiles(contact_id,stage,email,revision,blocked) VALUES(?,?,'',?,0) ON CONFLICT(contact_id)
                      DO UPDATE SET stage=excluded.stage,revision=excluded.revision""", (ident, data.stage, data.revision + 1))
        stage_change(db, u['tenant_id'], ident, previous['stage'], data.stage, u['id'])
        ticket = one(db, """SELECT t.id FROM service_tickets t JOIN service_identities i ON i.id=t.identity_id
                            WHERE i.customer_id=? AND t.tenant_id=? ORDER BY t.updated_at DESC,t.id DESC LIMIT 1""", (ident, u['tenant_id']))
        if ticket:
            from .flow_runtime import trigger
            trigger(db, u['tenant_id'], ticket['id'], 'stage_changed', 'contact-' + ident + '-' + str(data.revision + 1))
        from .developer import emit
        emit(db, u['tenant_id'], 'contact.updated', ident, {'contact_id': ident, 'changed_fields': ['stage']})
        audit(db, u, 'contact.stage.moved', ident, previous['stage'] + '->' + data.stage)
    return {'revision': data.revision + 1}


@router.post('/api/v2/crm/import')
def import_contacts(data: ImportFile, u=Depends(user)):
    permit(u, 'settings')
    reader = csv.DictReader(io.StringIO(data.csv_text.lstrip('\ufeff')), strict=True)
    try:
        fields = reader.fieldnames or []
        if not {'name','phone'} <= set(fields) or set(fields) - {'name','phone','tags'} or len(fields) != len(set(fields)):
            raise HTTPException(422, 'csv_headers_name_phone_tags')
        records = list(reader)
    except csv.Error:
        raise HTTPException(422, 'invalid_csv')
    if not 1 <= len(records) <= 100:
        raise HTTPException(422, 'csv_requires_1_to_100_rows')
    with transaction() as db:
        seen, result = set(), []
        for n, row in enumerate(records, 2):
            name, tags = (row.get('name') or '').strip(), (row.get('tags') or '').strip()
            try:
                number = phone(row.get('phone') or '')
                if None in row or not 1 <= len(name) <= 200 or len(tags) > 400:
                    raise ValueError
            except (HTTPException, ValueError):
                result.append({'row': n, 'status': 'invalid'})
                continue
            exists = number in seen or one(db, 'SELECT id FROM contacts WHERE tenant_id=? AND phone=?', (u['tenant_id'], number))
            seen.add(number)
            result.append({'row': n, 'name': name, 'phone': number, 'tags': tags, 'status': 'duplicate' if exists else 'ready'})
        if not data.apply:
            return {'rows': result}
        if any(row['status'] == 'invalid' for row in result):
            raise HTTPException(422, 'correct_invalid_rows')
        added = 0
        from .tags import canonical, catalogue
        known = catalogue(db, u['tenant_id'])
        for row in result:
            row['tags'] = canonical(db, u['tenant_id'], row['tags'], known)
            if row['status'] == 'ready':
                ident=uid()
                inserted=db.execute("""INSERT INTO contacts(id,tenant_id,name,phone,tags,marketing_consent,created_at)
                                       VALUES(?,?,?,?,?,0,?) ON CONFLICT(tenant_id,phone) DO NOTHING""",
                                    (ident, u['tenant_id'], row['name'], row['phone'], row['tags'], now())).rowcount
                if inserted:
                    from .flow_runtime import on_contact_created
                    on_contact_created(db,u['tenant_id'],ident,'import')
                    added+=1
        audit(db, u, 'contacts.import', u['tenant_id'], str(added))
        return {'added': added, 'skipped': len(result)-added}
