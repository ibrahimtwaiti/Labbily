"""Durable graph workflow runtime (Blueprint spec 05, P4a).

A published graph is an immutable ``workflow_versions`` row. A run executes one node
step per worker claim. Claims take a lease and bump a fence counter; the step result is
written only when the fence still matches, so a slow worker that lost its lease cannot
overwrite the newer attempt (T11). Side effects are keyed by a stable intent id
(run, node, iteration) and recorded in ``workflow_effects`` inside the same transaction
as the effect itself, so a retry or a recovered step never repeats a send (T10/T11).
Runs are unique per (workflow, event key), so a duplicated inbound event starts one
run (T12). Graph cycles and recursive sub-workflows are refused at publish, and depth
and step budgets stop runtime recursion (T13). Sending requires the run to hold the
conversation's single reply-owner slot while no human, agent or other workflow
controls it (T16). No step sleeps in process; waits are rows with a due time.
"""
import hashlib
import json
import random
import re
import time

from fastapi import HTTPException

from .db import REQUEST_ID, audit, one, postgres, rows, transaction, uid
from . import service

MAX_NODES = 60
MAX_STEPS = 200          # node executions per run
MAX_DEPTH = 3            # nested sub-workflow calls
MAX_ATTEMPTS = 5
LEASE_SECONDS = 60
MAX_WAIT = 30 * 86400
MAX_CLAUSES = 20
MAX_CONDITION_DEPTH = 4

# Executable node types in this release, with their output ports. The full catalogue
# (contracts/node-registry.json) is enabled category by category in the builder (P4b).
TRIGGERS = {'new_conversation': 'opened', 'incoming_message': 'message', 'new_customer': 'contact_created',
            'conversation_status_changed': 'closed', 'manual_trigger': 'manual', 'sub_workflow_trigger': 'subflow'}
PORTS = {**{name: ('out',) for name in TRIGGERS},
         'if_else': ('true', 'false'), 'switch': None, 'filter': ('out',), 'stop_execution': (),
         'send_message': ('out',), 'wait_for_reply': ('reply', 'timeout'), 'delay': ('out',),
         'assign_conversation': ('out',), 'close_conversation': ('out',), 'human_handoff': ('out',),
         'add_tag': ('out',), 'remove_tag': ('out',), 'update_customer_status': ('out',),
         'create_note': ('out',), 'execute_sub_workflow': ('out',), 'return_result': ()}
CONVERSATION_NODES = {'send_message', 'wait_for_reply', 'assign_conversation', 'close_conversation', 'human_handoff', 'create_note'}
CONTACT_NODES = {'add_tag', 'remove_tag', 'update_customer_status'}


class Transient(Exception):
    """A failure worth retrying with backoff (provider timeout, lock contention)."""


class Permanent(Exception):
    """A failure that retrying cannot fix; routed to the node's error port or dead-lettered."""


# ---------------------------------------------------------------- condition DSL

STRING_OPS = {'eq', 'ne', 'contains', 'starts_with', 'ends_with', 'in'}
NUMBER_OPS = {'eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between'}
ARRAY_OPS = {'contains', 'contains_any', 'contains_all'}
PRESENCE_OPS = {'is_null', 'exists', 'is_true', 'is_false'}
FIELD = re.compile(r'^(trigger|contact|conversation|nodes|run)(\.[A-Za-z0-9_]{1,40}){1,4}$')
MISSING = object()


def lookup(context, path):
    """Read an allowlisted dotted path. Private or prototype-like names are refused."""
    if not FIELD.match(path) or '__' in path:
        raise Permanent('invalid_field_path')
    value = context
    for part in path.split('.'):
        if not isinstance(value, dict) or part not in value:
            return MISSING
        value = value[part]
    return value


def validate_condition(cond, depth=0, count=None):
    count = count if count is not None else [0]
    if depth > MAX_CONDITION_DEPTH or not isinstance(cond, dict):
        raise ValueError('condition_too_deep')
    groups = [k for k in ('all', 'any') if k in cond]
    if groups:
        if len(groups) != 1 or len(cond) != 1 or not isinstance(cond[groups[0]], list) or not cond[groups[0]]:
            raise ValueError('condition_group_invalid')
        for item in cond[groups[0]]:
            validate_condition(item, depth + 1, count)
        return
    count[0] += 1
    if count[0] > MAX_CLAUSES:
        raise ValueError('condition_too_many_clauses')
    if set(cond) - {'field', 'op', 'value', 'case_sensitive'} or not isinstance(cond.get('field'), str) or not FIELD.match(cond['field']):
        raise ValueError('condition_clause_invalid')
    op = cond.get('op')
    if op not in STRING_OPS | NUMBER_OPS | ARRAY_OPS | PRESENCE_OPS | {'before', 'after'}:
        raise ValueError('condition_operator_invalid')
    if op not in PRESENCE_OPS and 'value' not in cond:
        raise ValueError('condition_value_required')
    if op in ('between', 'in', 'contains_any', 'contains_all') and not isinstance(cond['value'], list):
        raise ValueError('condition_value_must_be_list')


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise Permanent('condition_type_mismatch')
    return value


def check(cond, context):
    """Evaluate the typed condition DSL. A type mismatch is an error, never a coerced truthy value."""
    if 'all' in cond:
        return all(check(c, context) for c in cond['all'])
    if 'any' in cond:
        return any(check(c, context) for c in cond['any'])
    op, expected = cond['op'], cond.get('value')
    actual = lookup(context, cond['field'])
    if op == 'exists':
        return actual is not MISSING
    if op == 'is_null':
        return actual is None
    if actual is MISSING or actual is None:
        return op == 'ne'
    if op in ('is_true', 'is_false'):
        if not isinstance(actual, bool):
            raise Permanent('condition_type_mismatch')
        return actual is (op == 'is_true')
    if isinstance(actual, list):
        fold = (lambda v: v) if cond.get('case_sensitive') else (lambda v: v.casefold() if isinstance(v, str) else v)
        have = {fold(v) for v in actual}
        if op == 'contains':
            return fold(expected) in have
        if op == 'contains_any':
            return any(fold(v) in have for v in expected)
        if op == 'contains_all':
            return all(fold(v) in have for v in expected)
        raise Permanent('condition_type_mismatch')
    if op in ('gt', 'gte', 'lt', 'lte', 'between') or (isinstance(actual, (int, float)) and not isinstance(actual, bool) and op in ('eq', 'ne')):
        a = _number(actual)
        if op == 'between':
            low, high = (_number(v) for v in expected)
            return low <= a <= high
        b = _number(expected)
        return {'eq': a == b, 'ne': a != b, 'gt': a > b, 'gte': a >= b, 'lt': a < b, 'lte': a <= b}[op]
    if not isinstance(actual, str):
        raise Permanent('condition_type_mismatch')
    if op in ('before', 'after'):
        return actual < expected if op == 'before' else actual > expected
    sensitive = cond.get('case_sensitive', False)
    a = actual if sensitive else actual.casefold()
    norm = (lambda v: v if sensitive else str(v).casefold())
    if op == 'in':
        return a in {norm(v) for v in expected}
    b = norm(expected)
    return {'eq': a == b, 'ne': a != b, 'contains': b in a, 'starts_with': a.startswith(b), 'ends_with': a.endswith(b)}[op]


TEMPLATE = re.compile(r'\{\{\s*([A-Za-z0-9_.]+)\s*\}\}')


def render(text, context):
    """Fill {{path}} placeholders from allowlisted paths. Unknown values block the step."""
    def value(match):
        found = lookup(context, match.group(1))
        if found is MISSING or found is None or isinstance(found, (dict, list)):
            raise Permanent('variable_unavailable')
        return str(found)
    return TEMPLATE.sub(value, text)


# ---------------------------------------------------------------- graph validation

def validate_graph(graph, db=None, tenant=None, flow_id=None):
    """Publish-blocking checks. Returns the trigger node and the adjacency map."""
    if not isinstance(graph, dict) or graph.get('schema_version') != 2:
        raise HTTPException(422, 'graph_schema_version_2_required')
    nodes, edges = graph.get('nodes'), graph.get('edges', [])
    if not isinstance(nodes, list) or not 1 < len(nodes) <= MAX_NODES or not isinstance(edges, list) or len(edges) > MAX_NODES * 3:
        raise HTTPException(422, 'graph_size_invalid')
    by_id = {}
    for node in nodes:
        if not isinstance(node, dict) or set(node) - {'id', 'type', 'config', 'position', 'label'}:
            raise HTTPException(422, 'graph_node_invalid')
        ident = node.get('id')
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,40}', ident) or ident in by_id:
            raise HTTPException(422, 'graph_node_id_invalid')
        if node.get('type') not in PORTS:
            raise HTTPException(422, 'graph_node_type_unsupported:' + str(node.get('type'))[:40])
        node.setdefault('config', {})
        if not isinstance(node['config'], dict) or len(json.dumps(node['config'])) > 8000:
            raise HTTPException(422, 'graph_node_config_invalid:' + ident)
        by_id[ident] = node
    triggers = [n for n in nodes if n['type'] in TRIGGERS]
    if len(triggers) != 1:
        raise HTTPException(422, 'graph_requires_one_trigger')
    adjacency = {}
    for edge in edges:
        if not isinstance(edge, dict) or set(edge) - {'source', 'target', 'port'}:
            raise HTTPException(422, 'graph_edge_invalid')
        source, target, port = edge.get('source'), edge.get('target'), edge.get('port', 'out')
        if source not in by_id or target not in by_id:
            raise HTTPException(422, 'graph_edge_dangling')
        if by_id[target]['type'] in TRIGGERS:
            raise HTTPException(422, 'graph_edge_into_trigger')
        if port not in ports(by_id[source]) and port != 'error':
            raise HTTPException(422, 'graph_port_unknown:' + source + '.' + str(port)[:20])
        if target in adjacency.get((source, port), []):
            raise HTTPException(422, 'graph_edge_duplicate')
        adjacency.setdefault((source, port), []).append(target)
    for node in nodes:
        validate_node(node, db, tenant)
    # Reachability and acyclicity (loops arrive with the Loop node in the builder).
    root = triggers[0]['id']
    seen, state = set(), {}

    def visit(ident):
        state[ident] = 1
        seen.add(ident)
        for (source, _), targets in adjacency.items():
            if source != ident:
                continue
            for target in targets:
                if state.get(target) == 1:
                    raise HTTPException(422, 'graph_cycle_not_allowed')
                if target not in state:
                    visit(target)
        state[ident] = 2
    visit(root)
    if seen != set(by_id):
        raise HTTPException(422, 'graph_unreachable_nodes:' + ','.join(sorted(set(by_id) - seen))[:120])
    if db is not None and flow_id:
        _check_subflow_cycle(db, tenant, flow_id, graph)
    return triggers[0], adjacency


def ports(node):
    if node['type'] == 'switch':
        return tuple(case.get('port') for case in node['config'].get('cases', [])) + ('default',)
    return PORTS[node['type']]


def validate_node(node, db, tenant):
    kind, cfg = node['type'], node['config']
    bad = lambda reason: HTTPException(422, reason + ':' + node['id'])
    try:
        if kind in ('if_else', 'filter'):
            validate_condition(cfg.get('condition'))
        if kind == 'switch':
            cases = cfg.get('cases')
            if not isinstance(cases, list) or not 1 <= len(cases) <= 10:
                raise bad('switch_cases_invalid')
            names = [c.get('port') for c in cases]
            if len(set(names)) != len(names) or any(not isinstance(n, str) or not re.fullmatch(r'[a-z0-9_]{1,20}', n) or n == 'default' for n in names):
                raise bad('switch_port_invalid')
            for case in cases:
                validate_condition(case.get('condition'))
    except ValueError as error:
        raise bad(str(error)) from None
    if kind == 'send_message':
        text = cfg.get('text')
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 4000:
            raise bad('send_message_text_required')
        for path in TEMPLATE.findall(text):
            if not FIELD.match(path):
                raise bad('send_message_variable_invalid')
    if kind in ('wait_for_reply', 'delay'):
        seconds = cfg.get('timeout_seconds' if kind == 'wait_for_reply' else 'seconds')
        if not isinstance(seconds, int) or isinstance(seconds, bool) or not 1 <= seconds <= MAX_WAIT:
            raise bad('wait_seconds_invalid')
    if kind == 'assign_conversation' and not (isinstance(cfg.get('assignee'), str) and re.fullmatch(r'(user|team):[A-Za-z0-9_-]{1,64}|[^:]{1,80}', cfg['assignee'])):
        raise bad('assignee_invalid')
    if kind in ('add_tag', 'remove_tag') and not (isinstance(cfg.get('tag'), str) and 0 < len(cfg['tag'].strip()) <= 40 and ',' not in cfg['tag']):
        raise bad('tag_invalid')
    if kind == 'update_customer_status':
        if not isinstance(cfg.get('stage'), str):
            raise bad('stage_required')
        if db is not None:
            from .customer_workspace import validate_stage
            validate_stage(db, tenant, cfg['stage'])
    if kind == 'create_note' and not (isinstance(cfg.get('text'), str) and 0 < len(cfg['text']) <= 2000):
        raise bad('note_text_required')
    if kind == 'execute_sub_workflow':
        target = cfg.get('workflow_id')
        if not isinstance(target, str):
            raise bad('sub_workflow_required')
        if db is not None and not one(db, 'SELECT id FROM workspace_flows WHERE id=? AND tenant_id=?', (target, tenant)):
            raise bad('sub_workflow_not_in_workspace')
    if kind == 'return_result':
        fields = cfg.get('fields', {})
        if not isinstance(fields, dict) or len(fields) > 20 or any(not re.fullmatch(r'[a-z0-9_]{1,40}', k) or not isinstance(v, str) for k, v in fields.items()):
            raise bad('return_fields_invalid')


def _calls(graph):
    return {n['config'].get('workflow_id') for n in graph.get('nodes', []) if n.get('type') == 'execute_sub_workflow'}


def _check_subflow_cycle(db, tenant, flow_id, graph):
    """Static recursion check across the published graphs of the workspace."""
    pending, seen = list(_calls(graph)), set()
    while pending:
        current = pending.pop()
        if current == flow_id:
            raise HTTPException(422, 'graph_recursive_sub_workflow')
        if current in seen:
            continue
        seen.add(current)
        row = one(db, 'SELECT published FROM workspace_flows WHERE id=? AND tenant_id=?', (current, tenant))
        published = json.loads(row['published']) if row and row['published'] else None
        if isinstance(published, dict):
            pending.extend(_calls(published))


def is_graph(text):
    return bool(text) and text.lstrip().startswith('{')


def publish(db, flow, graph, u):
    trigger_node, _ = validate_graph(graph, db, u['tenant_id'], flow['id'])
    body = json.dumps(graph, sort_keys=True, ensure_ascii=False)
    version = (db.execute('SELECT COALESCE(MAX(version),0) FROM workflow_versions WHERE flow_id=?', (flow['id'],)).fetchone()[0] or 0) + 1
    ident = uid()
    db.execute('INSERT INTO workflow_versions(id,tenant_id,flow_id,version,graph,graph_hash,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)',
               (ident, u['tenant_id'], flow['id'], version, body, hashlib.sha256(body.encode()).hexdigest(), u['id'], int(time.time())))
    kind = TRIGGERS[trigger_node['type']]
    # Sub-workflows have no event trigger; a per-flow value keeps the one-trigger-per-workspace index intact.
    active = 'subflow:' + flow['id'] if kind == 'subflow' else kind
    db.execute('UPDATE workspace_flows SET trigger_type=?,active_trigger=?,published=?,published_gate=?,published_revision=revision WHERE id=?',
               (kind, active, body, '{}', flow['id']))
    # Runs started on an earlier version finish on that version; new events use this one.
    return {'version': version, 'version_id': ident}


# ---------------------------------------------------------------- starting runs

def current_version(db, flow_id):
    return one(db, 'SELECT * FROM workflow_versions WHERE flow_id=? ORDER BY version DESC LIMIT 1', (flow_id,))


def start(db, tenant, flow, trigger_type, event_key, ticket_id=None, contact_id=None, context=None, parent=None):
    """Create a run once per (workflow, event). Returns the run id, new or existing."""
    version = current_version(db, flow['id'])
    if not version or (not flow['active_trigger'] and not parent):
        return None
    depth = parent['depth'] + 1 if parent else 0
    if depth > MAX_DEPTH:
        raise Permanent('sub_workflow_depth_exceeded')
    clock = int(time.time())
    ident = uid()
    inserted = db.execute('''INSERT INTO workflow_runs(id,tenant_id,flow_id,version_id,state,trigger_type,event_key,ticket_id,contact_id,correlation_id,
                             parent_run_id,parent_step_id,depth,context,created_at,updated_at) VALUES(?,?,?,?,'queued',?,?,?,?,?,?,?,?,?,?,?)
                             ON CONFLICT(flow_id,event_key) DO NOTHING''',
                          (ident, tenant, flow['id'], version['id'], trigger_type, event_key, ticket_id, contact_id,
                           (parent or {}).get('correlation_id') or REQUEST_ID.get() or ident, (parent or {}).get('id'), (parent or {}).get('step_id'),
                           depth, json.dumps(context or {}, ensure_ascii=False), clock, clock)).rowcount
    if not inserted:
        return one(db, 'SELECT id FROM workflow_runs WHERE flow_id=? AND event_key=?', (flow['id'], event_key))['id']
    root = next(n for n in json.loads(version['graph'])['nodes'] if n['type'] in TRIGGERS)
    _schedule(db, tenant, ident, root['id'], clock, {})
    return ident


def _schedule(db, tenant, run_id, node_id, due, data):
    clock = int(time.time())
    db.execute('''INSERT INTO workflow_steps(id,tenant_id,run_id,node_id,iteration,state,due_at,input,created_at,updated_at)
                  VALUES(?,?,?,?,0,'ready',?,?,?,?) ON CONFLICT(run_id,node_id,iteration) DO NOTHING''',
               (uid(), tenant, run_id, node_id, due, json.dumps(data, ensure_ascii=False), clock, clock))


def on_reply(db, tenant, ticket_id, message_id, body):
    """Resume the run waiting for this conversation's reply, once. Returns True if one resumed."""
    waiting = rows(db, "SELECT id,fence FROM workflow_steps WHERE tenant_id=? AND wait_kind='reply' AND wait_key=? AND state='waiting' ORDER BY created_at,id",
                   (tenant, ticket_id))
    for step in waiting:
        if db.execute("UPDATE workflow_steps SET state='ready',port='reply',due_at=0,output=?,fence=fence+1,updated_at=? WHERE id=? AND state='waiting' AND fence=?",
                      (json.dumps({'message_id': message_id, 'text': body[:4000]}, ensure_ascii=False), int(time.time()), step['id'], step['fence'])).rowcount:
            return True
    return False


def stop_ticket(db, ticket_id, reason):
    """A human took over: stop live graph runs on the conversation (their reply slot frees with them)."""
    for run in rows(db, "SELECT id FROM workflow_runs WHERE ticket_id=? AND state IN ('queued','running','waiting')", (ticket_id,)):
        _finish(db, run['id'], 'cancelled', reason)


# ---------------------------------------------------------------- execution

def _context(db, run, steps):
    ctx = {'trigger': json.loads(run['context']), 'run': {'id': run['id'], 'depth': run['depth']},
           'nodes': {s['node_id']: {'output': json.loads(s['output']), 'port': s['port']} for s in steps if s['state'] == 'succeeded'}}
    if run['ticket_id']:
        t = one(db, '''SELECT t.id,t.status,t.team,t.priority,t.language,t.assignee_id,t.identity_id,a.channel,i.customer_id FROM service_tickets t
                       JOIN service_identities i ON i.id=t.identity_id JOIN service_accounts a ON a.id=i.account_id WHERE t.id=? AND t.tenant_id=?''',
                (run['ticket_id'], run['tenant_id']))
        if t:
            ctx['conversation'] = {k: t[k] for k in ('id', 'status', 'team', 'priority', 'language', 'assignee_id', 'channel')}
            ctx['conversation']['assigned'] = bool(t['assignee_id'])
            if not run['contact_id'] and t['customer_id']:
                run = {**run, 'contact_id': t['customer_id']}
    if run['contact_id']:
        c = one(db, '''SELECT c.id,c.name,c.phone,c.tags,c.marketing_consent,COALESCE(p.stage,'new') stage,COALESCE(p.email,'') email
                       FROM contacts c LEFT JOIN contact_profiles p ON p.contact_id=c.id WHERE c.id=? AND c.tenant_id=?''', (run['contact_id'], run['tenant_id']))
        if c:
            ctx['contact'] = {**c, 'tags': [x.strip() for x in c['tags'].split(',') if x.strip()], 'first_name': (c['name'].split() or [''])[0],
                              'marketing_consent': bool(c['marketing_consent'])}
    return ctx


def _effect(db, run, step, fn):
    """Run an irreversible effect once per intent; a retry returns the stored receipt."""
    intent = '%s:%s:%s' % (run['id'], step['node_id'], step['iteration'])
    done = one(db, 'SELECT receipt FROM workflow_effects WHERE intent_id=?', (intent,))
    if done:
        return json.loads(done['receipt'])
    receipt = fn(intent)
    db.execute('INSERT INTO workflow_effects(intent_id,tenant_id,run_id,node_id,receipt,created_at) VALUES(?,?,?,?,?,?)',
               (intent, run['tenant_id'], run['id'], step['node_id'], json.dumps(receipt), int(time.time())))
    return receipt


def _ticket(db, run, lock=True):
    if not run['ticket_id']:
        raise Permanent('conversation_required')
    t = one(db, 'SELECT * FROM service_tickets WHERE id=? AND tenant_id=?' + (' FOR UPDATE' if lock and postgres() else ''), (run['ticket_id'], run['tenant_id']))
    if not t:
        raise Permanent('conversation_not_found')
    return t


def _claim_reply(db, run, t):
    """T16: one reply controller per conversation. Humans, agents and other workflows win over this run."""
    clock = int(time.time())
    if t['assignee_id'] or t['automation_paused'] or t['snoozed_until'] > clock:
        raise Permanent('manual_control')
    if one(db, "SELECT id FROM workspace_flow_runs WHERE ticket_id=? AND state IN ('queued','answer','dispatch') LIMIT 1", (t['id'],)):
        raise Permanent('another_workflow_controls_conversation')
    if one(db, 'SELECT d.agent_id FROM agent_deployments d JOIN service_identities i ON i.account_id=d.account_id WHERE i.id=?', (t['identity_id'],)):
        raise Permanent('agent_controls_channel')
    if run['reply_owner']:
        return
    try:
        db.execute('SAVEPOINT reply_owner')
        db.execute("UPDATE workflow_runs SET reply_owner=1 WHERE id=?", (run['id'],))
        db.execute('RELEASE SAVEPOINT reply_owner')
    except Exception as error:
        db.execute('ROLLBACK TO SAVEPOINT reply_owner')
        db.execute('RELEASE SAVEPOINT reply_owner')
        if 'unique' in str(error).lower() or 'duplicate' in str(error).lower():
            raise Permanent('another_workflow_controls_conversation') from None
        raise


def _send(db, run, step, cfg, ctx):
    t = _ticket(db, run)
    if t['status'] in ('closed', 'resolved'):
        raise Permanent('ticket_closed')
    _claim_reply(db, run, t)
    text = render(cfg['text'], ctx)
    identity = one(db, 'SELECT account_id FROM service_identities WHERE id=? AND tenant_id=?', (t['identity_id'], t['tenant_id']))
    account = one(db, 'SELECT * FROM service_accounts WHERE id=? AND tenant_id=?', (identity['account_id'], t['tenant_id']))

    def send(intent):
        from .saas import consume_message
        payload = {'kind': 'text', 'graph_run_id': run['id']}
        try:
            service.policy(db, account, t, payload)
        except HTTPException as error:
            raise Permanent(str(error.detail)) from None
        if service.settings(db, t['tenant_id'])['sending_paused']:
            raise Permanent('sending_paused')
        consume_message(db, t['tenant_id'])
        clock, mid = int(time.time()), uid()
        db.execute('''INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,kind,body,status,occurred_at,created_at)
                      VALUES(?,?,?,?,'out','text',?,'queued',?,?)''', (mid, t['tenant_id'], t['id'], account['id'], text, clock, clock))
        db.execute('''INSERT INTO service_outbox(id,tenant_id,message_id,request_key,payload_hash,payload,state,created_at)
                      VALUES(?,?,?,?,?,?,'queued',?)''', (uid(), t['tenant_id'], mid, intent, intent, json.dumps(payload), clock))
        return {'message_id': mid}
    return _effect(db, run, step, send)


def _contact(db, run, ctx):
    cid = (ctx.get('contact') or {}).get('id')
    if not cid:
        raise Permanent('linked_customer_required')
    return one(db, 'SELECT * FROM contacts WHERE id=? AND tenant_id=?' + (' FOR UPDATE' if postgres() else ''), (cid, run['tenant_id']))


def execute(db, run, step, node, ctx):
    """Run one node. Returns (port, output) or ('wait', (kind, key, due)); raises Transient/Permanent."""
    kind, cfg, clock = node['type'], node['config'], int(time.time())
    if kind in TRIGGERS:
        return 'out', ctx['trigger']
    if kind == 'if_else':
        return ('true' if check(cfg['condition'], ctx) else 'false'), {}
    if kind == 'filter':
        return ('out' if check(cfg['condition'], ctx) else None), {}
    if kind == 'switch':
        for case in cfg['cases']:
            if check(case['condition'], ctx):
                return case['port'], {}
        return 'default', {}
    if kind == 'stop_execution':
        return 'stop', {'reason': str(cfg.get('reason', ''))[:120]}
    if kind == 'return_result':
        return 'return', {key: render(value, ctx) for key, value in cfg.get('fields', {}).items()}
    if kind == 'delay':
        if step['port'] == 'timer':
            return 'out', {}
        return 'wait', ('timer', '', clock + cfg['seconds'])
    if kind == 'wait_for_reply':
        if step['port'] == 'reply':
            return 'reply', json.loads(step['output'])
        if step['port'] == 'timeout':
            return 'timeout', {}
        _ticket(db, run, lock=False)
        return 'wait', ('reply', run['ticket_id'], clock + cfg['timeout_seconds'])
    if kind == 'send_message':
        return 'out', _send(db, run, step, cfg, ctx)
    if kind in ('assign_conversation', 'close_conversation', 'human_handoff', 'create_note'):
        t = _ticket(db, run)

        def act(intent):
            if kind == 'assign_conversation':
                from .flow_runtime import assign_ticket
                try:
                    assign_ticket(db, t, cfg['assignee'], service.settings(db, t['tenant_id']), clock)
                except HTTPException as error:
                    raise Permanent(str(error.detail)) from None
            elif kind == 'close_conversation':
                db.execute("UPDATE service_tickets SET status='closed',resolution_code=?,resolved_at=?,first_resolved_at=COALESCE(first_resolved_at,?),version=version+1,updated_at=? WHERE id=?",
                           (str(cfg.get('resolution', 'workflow'))[:40], clock, clock, clock, t['id']))
            elif kind == 'human_handoff':
                db.execute("UPDATE service_tickets SET automation_paused=1,status='waiting_internal',version=version+1,updated_at=? WHERE id=?", (clock, t['id']))
            else:
                identity = one(db, 'SELECT account_id FROM service_identities WHERE id=?', (t['identity_id'],))
                db.execute("""INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,direction,kind,body,status,occurred_at,created_at)
                              VALUES(?,?,?,?,'note','text',?,'internal',?,?)""", (uid(), t['tenant_id'], t['id'], identity['account_id'], render(cfg['text'], ctx), clock, clock))
            return {'ok': True}
        result = _effect(db, run, step, act)
        if kind in ('assign_conversation', 'human_handoff', 'close_conversation'):
            # Control passes to people: release this run's reply slot.
            db.execute('UPDATE workflow_runs SET reply_owner=0 WHERE id=?', (run['id'],))
        return 'out', result
    if kind in CONTACT_NODES:
        contact = _contact(db, run, ctx)
        from .flow_runtime import update_contact_step
        try:
            if kind == 'add_tag':
                update_contact_step(db, contact, 'tag', cfg['tag'])
            elif kind == 'update_customer_status':
                update_contact_step(db, contact, 'stage', cfg['stage'])
            else:
                kept = [x.strip() for x in contact['tags'].split(',') if x.strip() and x.strip().casefold() != cfg['tag'].strip().casefold()]
                db.execute('UPDATE contacts SET tags=? WHERE id=?', (', '.join(kept), contact['id']))
        except HTTPException as error:
            raise Permanent(str(error.detail)) from None
        from .developer import emit
        emit(db, run['tenant_id'], 'contact.updated', contact['id'], {'contact_id': contact['id'], 'source': 'workflow'})
        return 'out', {'contact_id': contact['id']}
    if kind == 'execute_sub_workflow':
        if step['port'] == 'child_done':
            return 'out', json.loads(step['output'])
        if step['port'] == 'child_failed':
            raise Permanent('sub_workflow_failed')
        if run['steps_used'] >= MAX_STEPS:
            raise Permanent('run_step_budget_exceeded')
        flow = one(db, 'SELECT * FROM workspace_flows WHERE id=? AND tenant_id=?', (cfg['workflow_id'], run['tenant_id']))
        if not flow or not flow['active_trigger'] or not (flow['active_trigger'] or '').startswith('subflow:'):
            raise Permanent('sub_workflow_not_published')
        child = start(db, run['tenant_id'], flow, 'subflow', step['id'], run['ticket_id'], run['contact_id'], ctx['trigger'],
                      {'id': run['id'], 'depth': run['depth'], 'correlation_id': run['correlation_id'], 'step_id': step['id']})
        return 'wait', ('subflow', child, clock + MAX_WAIT)
    raise Permanent('node_type_unsupported')


def _finish(db, run_id, state, error='', result=None):
    clock = int(time.time())
    updated = db.execute("UPDATE workflow_runs SET state=?,error=?,result=COALESCE(?,result),reply_owner=0,finished_at=?,updated_at=? WHERE id=? AND state IN ('queued','running','waiting')",
                         (state, error[:200], json.dumps(result) if result is not None else None, clock, clock, run_id)).rowcount
    if not updated:
        return
    db.execute("UPDATE workflow_steps SET state='cancelled',updated_at=? WHERE run_id=? AND state IN ('ready','retrying','waiting','running')", (clock, run_id))
    run = one(db, 'SELECT parent_step_id,result,tenant_id FROM workflow_runs WHERE id=?', (run_id,))
    if run['parent_step_id']:
        # Wake the caller with the child's outcome; the caller's fence protects against double wake-ups.
        db.execute("UPDATE workflow_steps SET state='ready',due_at=0,port=?,output=?,fence=fence+1,updated_at=? WHERE id=? AND state='waiting'",
                   ('child_done' if state == 'succeeded' else 'child_failed', run['result'], clock, run['parent_step_id']))


def _settle(db, run_id):
    """Close the run once no step is still active."""
    if not one(db, "SELECT id FROM workflow_steps WHERE run_id=? AND state IN ('ready','retrying','waiting','running') LIMIT 1", (run_id,)):
        _finish(db, run_id, 'succeeded')
    else:
        busy = one(db, "SELECT id FROM workflow_steps WHERE run_id=? AND state IN ('ready','retrying','running') LIMIT 1", (run_id,))
        db.execute("UPDATE workflow_runs SET state=?,updated_at=? WHERE id=? AND state IN ('queued','running','waiting')",
                   ('running' if busy else 'waiting', int(time.time()), run_id))


def claim(clock=None):
    """Take one due step under a lease. Expired leases (a lost worker) are taken over with a new fence."""
    clock = clock or int(time.time())
    lock = ' FOR UPDATE SKIP LOCKED' if postgres() else ''
    with transaction() as db:
        step = one(db, """SELECT * FROM workflow_steps WHERE (state IN ('ready','retrying') AND due_at<=?)
                          OR (state='running' AND lease_until<?) OR (state='waiting' AND due_at<=? AND due_at>0)
                          ORDER BY due_at,created_at,id LIMIT 1""" + lock, (clock, clock, clock))
        if not step:
            return None
        port = step['port']
        if step['state'] == 'waiting':
            port = 'timer' if step['wait_kind'] == 'timer' else 'timeout'
        db.execute("UPDATE workflow_steps SET state='running',lease_until=?,fence=fence+1,attempt=attempt+?,port=?,updated_at=? WHERE id=? AND fence=?",
                   (clock + LEASE_SECONDS, 1 if step['state'] in ('ready', 'retrying', 'running') else 0, port, clock, step['id'], step['fence']))
        return one(db, 'SELECT * FROM workflow_steps WHERE id=?', (step['id'],))


def process_graph():
    """Worker entry point: claim one step and execute it in its own transaction."""
    step = claim()
    if not step:
        return False
    run_step(step)
    return True


def run_step(step):
    clock = int(time.time())
    with transaction() as db:
        current = one(db, 'SELECT * FROM workflow_steps WHERE id=?' + (' FOR UPDATE' if postgres() else ''), (step['id'],))
        if not current or current['fence'] != step['fence'] or current['state'] != 'running':
            return 'fenced'          # another worker took this step over
        run = one(db, '''SELECT r.*,t.status tenant_status,f.active_trigger FROM workflow_runs r JOIN tenants t ON t.id=r.tenant_id
                         JOIN workspace_flows f ON f.id=r.flow_id WHERE r.id=?''', (step['run_id'],))
        if run['state'] not in ('queued', 'running', 'waiting'):
            db.execute("UPDATE workflow_steps SET state='cancelled',updated_at=? WHERE id=?", (clock, step['id']))
            return 'cancelled'
        if run['tenant_status'] == 'suspended' or (not run['active_trigger'] and not run['parent_run_id']):
            _finish(db, run['id'], 'cancelled', 'workflow_paused')
            return 'cancelled'
        if run['steps_used'] >= MAX_STEPS:
            _finish(db, run['id'], 'failed', 'run_step_budget_exceeded')
            return 'failed'
        graph = json.loads(one(db, 'SELECT graph FROM workflow_versions WHERE id=?', (run['version_id'],))['graph'])
        nodes = {n['id']: n for n in graph['nodes']}
        edges = {}
        for edge in graph.get('edges', []):
            edges.setdefault((edge['source'], edge.get('port', 'out')), []).append(edge['target'])
        node = nodes[step['node_id']]
        db.execute('UPDATE workflow_runs SET steps_used=steps_used+1,state=?,updated_at=? WHERE id=?', ('running', clock, run['id']))
        ctx = _context(db, run, rows(db, 'SELECT node_id,state,output,port FROM workflow_steps WHERE run_id=?', (run['id'],)))
        db.execute('SAVEPOINT graph_step')
        try:
            port, output = execute(db, run, step, node, ctx)
        except Transient as error:
            db.execute('ROLLBACK TO SAVEPOINT graph_step'); db.execute('RELEASE SAVEPOINT graph_step')
            if step['attempt'] < MAX_ATTEMPTS:
                delay = min(3600, 10 * 2 ** step['attempt']) + random.randint(0, 5)
                db.execute("UPDATE workflow_steps SET state='retrying',due_at=?,error=?,lease_until=0,updated_at=? WHERE id=?",
                           (clock + delay, str(error)[:200] or 'transient_error', clock, step['id']))
                return 'retrying'
            return _fail(db, run, step, edges, 'retries_exhausted:' + (str(error)[:150] or 'transient_error'))
        except (Permanent, HTTPException) as error:
            db.execute('ROLLBACK TO SAVEPOINT graph_step'); db.execute('RELEASE SAVEPOINT graph_step')
            return _fail(db, run, step, edges, str(getattr(error, 'detail', error))[:200] or 'step_failed')
        db.execute('RELEASE SAVEPOINT graph_step')
        if port == 'wait':
            kind, key, due = output
            db.execute("UPDATE workflow_steps SET state='waiting',wait_kind=?,wait_key=?,due_at=?,lease_until=0,port='',updated_at=? WHERE id=?",
                       (kind, key, due, clock, step['id']))
            _settle(db, run['id'])
            return 'waiting'
        db.execute("UPDATE workflow_steps SET state='succeeded',port=?,output=?,error='',lease_until=0,updated_at=? WHERE id=?",
                   (port or '', json.dumps(output, ensure_ascii=False), clock, step['id']))
        if port == 'stop':
            _finish(db, run['id'], 'succeeded', 'stopped:' + output.get('reason', ''))
            return 'stopped'
        if port == 'return':
            _finish(db, run['id'], 'succeeded', '', output)
            return 'returned'
        for target in edges.get((node['id'], port), []) if port else []:
            _schedule(db, run['tenant_id'], run['id'], target, clock, {})
        _settle(db, run['id'])
        return 'succeeded'


def _fail(db, run, step, edges, error):
    clock = int(time.time())
    handlers = edges.get((step['node_id'], 'error'), [])
    db.execute("UPDATE workflow_steps SET state=?,error=?,lease_until=0,updated_at=? WHERE id=?",
               ('failed' if handlers else 'dead', error, clock, step['id']))
    if handlers:
        for target in handlers:
            _schedule(db, run['tenant_id'], run['id'], target, clock, {'error': error})
        _settle(db, run['id'])
        return 'failed'
    _finish(db, run['id'], 'failed', error)
    return 'dead'


def replay(db, u, step_id):
    """Authorized replay of a dead-lettered step with the same logical key (intent ids are reused)."""
    step = one(db, "SELECT s.*,r.state run_state FROM workflow_steps s JOIN workflow_runs r ON r.id=s.run_id WHERE s.id=? AND s.tenant_id=?", (step_id, u['tenant_id']))
    if not step:
        raise HTTPException(404, 'record_not_found')
    if step['state'] != 'dead' or step['run_state'] != 'failed':
        raise HTTPException(409, 'step_not_replayable')
    clock = int(time.time())
    db.execute("UPDATE workflow_runs SET state='running',error='',finished_at=NULL,updated_at=? WHERE id=?", (clock, step['run_id']))
    db.execute("UPDATE workflow_steps SET state='ready',attempt=0,due_at=0,error='',port='',updated_at=? WHERE id=?", (clock, step_id))
    audit(db, u, 'workflow.step.replayed', step_id)
