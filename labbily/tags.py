"""WS-10 tag consistency shared by contacts, the tag catalogue and workflows.

Tags stay a comma-separated text column on contacts (no data migration). Writers
pass through ``canonical`` so a tag that exists in the catalogue is stored with
the catalogue spelling, and the same tag never appears twice with different case.
"""
import json


def split(value):
    return [part.strip() for part in (value or '').split(',') if part.strip()]


def catalogue(db, tenant_id):
    return {row['name_key']: row['name'] for row in db.execute('SELECT name,name_key FROM workspace_tags WHERE tenant_id=?', (tenant_id,)).fetchall()}


def canonical(db, tenant_id, value, known=None):
    known = catalogue(db, tenant_id) if known is None else known
    result, seen = [], set()
    for part in split(value):
        key = part.casefold()
        if key not in seen:
            seen.add(key)
            result.append(known.get(key, part))
    return ', '.join(result)


def flow_references(db, tenant_id, key):
    """Workflows whose draft or published steps add this tag."""
    found = []
    for flow in db.execute('SELECT id,name,draft,published FROM workspace_flows WHERE tenant_id=?', (tenant_id,)).fetchall():
        for column in ('draft', 'published'):
            steps = json.loads(flow[column] or '[]')
            if any(step.get('action') == 'tag' and str(step.get('value', '')).strip().casefold() == key for step in steps):
                found.append(flow['name'])
                break
    return found


def rename_in_flows(db, tenant_id, key, name):
    """A catalogue rename is a reference rename: draft and published steps follow it."""
    changed = 0
    for flow in db.execute('SELECT id,draft,published FROM workspace_flows WHERE tenant_id=?', (tenant_id,)).fetchall():
        updates = {}
        for column in ('draft', 'published'):
            if not flow[column]:
                continue
            steps = json.loads(flow[column])
            touched = False
            for step in steps:
                if step.get('action') == 'tag' and str(step.get('value', '')).strip().casefold() == key:
                    step['value'] = name
                    touched = True
            if touched:
                updates[column] = json.dumps(steps, ensure_ascii=False)
        if updates:
            db.execute('UPDATE workspace_flows SET ' + ','.join(f'{c}=?' for c in updates) + ' WHERE id=? AND tenant_id=?',
                       (*updates.values(), flow['id'], tenant_id))
            changed += 1
    return changed
