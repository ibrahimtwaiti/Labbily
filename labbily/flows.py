"""Small, forward-only workspace workflows. One durable step per worker claim."""
import json
from typing import Literal
from fastapi import Depends, HTTPException, Request
from pydantic import Field, model_validator
from .agent_api import Input, Tiny, manager
from .agent_engine import expand_variables
from .flow_runtime import SAMPLE_VARIABLES, TERMINAL, advance, evaluate, trigger
from .customer_workspace import validate_stage
from .db import audit, one, rows, transaction, uid
from . import graph_runtime
from .main import operation, user
from .service_api import get, router

Trigger = Literal['manual','opened','closed','field_changed','stage_changed','contact_created']
Action = Literal['message','question','assign','condition','tag','stage','wait','close','agent']
MATCH = {'channel','team','priority','status','language','office_hours'}


class Predicate(Input):
    field: str = Field(min_length=1,max_length=32)
    value: str = Field(min_length=1,max_length=120)


class Conditions(Input):
    match: Literal['all','any'] = 'all'
    conditions: list[Predicate] = Field(default_factory=list,max_length=5)


class Step(Conditions):
    action: Action
    value: str = Field(min_length=1, max_length=900)
    field: str = ''
    otherwise: int = Field(default=0, ge=0, le=13)


class Flow(Input):
    name: Tiny
    trigger: Trigger
    gate: Conditions = Field(default_factory=Conditions)
    steps: list[Step] = Field(min_length=1, max_length=12)
    revision: int = Field(default=0, ge=0)

    @model_validator(mode='after')
    def valid_steps(self):
        fields={'source'} if self.trigger=='contact_created' else MATCH
        if any(rule.field not in fields for rule in self.gate.conditions):
            raise ValueError('invalid_trigger_field')
        if self.trigger!='contact_created':fields=fields|{'inbound_text'}
        reachable={0}
        for index, step in enumerate(self.steps):
            if index not in reachable:raise ValueError(f'step_{index+1}_unreachable')
            if step.action not in TERMINAL:reachable.add(index+1)
            if step.action=='condition':reachable.add(step.otherwise-1)
            if step.conditions and (step.action!='condition' or any(r.field not in fields for r in step.conditions)):
                raise ValueError(f'step_{index+1}_invalid_condition')
            if step.action in ('message','question') and expand_variables(step.value,SAMPLE_VARIABLES) is None:
                raise ValueError(f'step_{index+1}_invalid_variable')
            action, value = step.action, step.value.strip()
            if not value or (action == 'wait' and not (value.isascii() and value.isdecimal() and len(value)<=5 and 1<=int(value)<=10080)):
                raise ValueError('invalid_step_value')
            if self.trigger=='contact_created' and action not in ('condition','tag','stage'):
                raise ValueError('contact_creation_supports_condition_tag_stage')
            if action == 'condition' and (step.field not in fields or not index+1 < step.otherwise <= len(self.steps)+1):
                raise ValueError(f'step_{index+1}_branch_must_point_forward')
            if action in ('assign','tag','stage','close') and len(value)>80:
                raise ValueError('step_value_too_long')
        return self


class Revision(Input):
    revision: int = Field(ge=1)


class Simulation(Revision):
    source: Literal['manual','import','channel']='manual'
    channel: Literal['whatsapp','messenger','instagram']='whatsapp'
    inbound_text: str=Field(default='',max_length=4000)
    team: str='support'
    priority: str='normal'
    status: str='new'
    language: str='ar'
    office_hours: Literal['yes','no']='yes'


@router.get('/api/v2/workflows')
def list_flows(u=Depends(user)):
    manager(u)
    with transaction() as db:
        found=rows(db,'SELECT id,name,trigger_type,revision,tested_revision,published_revision,active_trigger,draft FROM workspace_flows WHERE tenant_id=? ORDER BY name,id',(u['tenant_id'],))
        for flow in found:flow['format']='graph' if graph_runtime.is_graph(flow.pop('draft')) else 'steps'
        return found


@router.get('/api/v2/workflows/{ident}')
def detail(ident:str,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u)
        flow['draft']=json.loads(flow['draft'])
        flow['gate']=json.loads(flow.pop('draft_gate'))
        flow.pop('published_gate')
        flow.pop('published')
        flow['runs']=rows(db,'SELECT id,position,state,detail,created_at,revision,due_at,trace FROM workspace_flow_runs WHERE flow_id=? ORDER BY created_at DESC,id DESC LIMIT 30',(ident,))
        contact_runs=rows(db,"SELECT contact_id id,position,revision,created_at,state,detail,trace FROM contact_creation_runs WHERE flow_id=? ORDER BY created_at DESC,contact_id DESC LIMIT 30",(ident,))
        flow['runs']=sorted(flow['runs']+contact_runs,key=lambda r:(r['created_at'],r['id']),reverse=True)[:30]
        for run in flow['runs']:run['trace']=json.loads(run['trace'])
        return flow


def validate_references(db, tenant, steps):
    for step in steps:
        if step['action']=='agent' and not one(db,"SELECT id FROM ai_agents WHERE id=? AND tenant_id=? AND state='published'",(step['value'],tenant)):
            raise HTTPException(422,'published_workspace_agent_required')
        if step['action']=='stage':
            validate_stage(db,tenant,step['value'])
        if step['action']=='tag':
            from .tags import canonical
            if ',' in step['value'] or not step['value'].strip():raise HTTPException(422,'tag_name_invalid')
            # Store the catalogue spelling so later renames keep this step in sync.
            step['value']=canonical(db,tenant,step['value'])


def save_flow(db, ident, data, u):
    gate=json.dumps(data.gate.model_dump() if data.gate.conditions else {})
    draft=[step.model_dump() for step in data.steps]
    validate_references(db,u['tenant_id'],draft)
    steps=json.dumps(draft,ensure_ascii=False)
    if ident:
        flow=get(db,'workspace_flows',ident,u,True)
        if flow['revision']!=data.revision:raise HTTPException(409,'workflow_changed')
        db.execute('UPDATE workspace_flows SET name=?,trigger_type=?,draft=?,draft_gate=?,revision=revision+1,tested_revision=0 WHERE id=?',(data.name,data.trigger,steps,gate,ident))
    else:
        ident=uid()
        db.execute('INSERT INTO workspace_flows(id,tenant_id,name,trigger_type,draft,draft_gate) VALUES(?,?,?,?,?,?)',(ident,u['tenant_id'],data.name,data.trigger,steps,gate))
    audit(db,u,'workflow.saved',ident)
    return {'id':ident}


@router.post('/api/v2/workflows',status_code=201)
def create(data:Flow,u=Depends(user)):
    manager(u)
    with transaction() as db:return save_flow(db,None,data,u)


@router.put('/api/v2/workflows/{ident}')
def edit(ident:str,data:Flow,u=Depends(user)):
    manager(u)
    with transaction() as db:return save_flow(db,ident,data,u)


@router.post('/api/v2/workflows/{ident}/simulate')
def simulate(ident:str,data:Simulation,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u,True)
        if flow['revision']!=data.revision:raise HTTPException(409,'workflow_changed')
        steps=json.loads(flow['draft']); pos=0; trace=[];context=data.model_dump()
        matched,checks=evaluate(json.loads(flow['draft_gate']),context)
        effects=[]
        replied=False
        blocked=''
        while matched and pos<len(steps):
            step=steps[pos];trace.append({'step':pos+1,'action':step['action']})
            effect={'step':pos+1,'action':step['action'],'value':step['value']}
            if step['action']=='condition':
                effect['matched'],effect['checks']=evaluate(step,context)
            if step['action'] in ('message','question'):
                replied=step['action']=='message'
                effect['value']=expand_variables(step['value'],{**SAMPLE_VARIABLES,'conversation.channel':data.channel})
            if step['action']=='agent' and replied:
                blocked='workflow_already_replied'
                effect['blocked']=blocked
            pos=advance(step,pos,context)
            effect['next']=pos+1 if pos<len(steps) and step['action'] not in TERMINAL else None
            effects.append(effect)
            if step['action'] in TERMINAL:break
        completed=matched and not blocked
        if completed:db.execute('UPDATE workspace_flows SET tested_revision=revision WHERE id=?',(ident,))
        return {'trace':trace,'effects':effects,'matched':matched,'checks':checks,'completed':completed}


class Copy(Input):
    name: Tiny


@router.post('/api/v2/workflows/{ident}/duplicate',status_code=201)
def duplicate(ident:str,data:Copy,u=Depends(user)):
    """AU-01: the copy is a new inactive draft in the same organization; publishing it re-checks every reference."""
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u)
        copy=uid()
        db.execute('INSERT INTO workspace_flows(id,tenant_id,name,trigger_type,draft,draft_gate) VALUES(?,?,?,?,?,?)',
                   (copy,u['tenant_id'],data.name,flow['trigger_type'],flow['draft'],flow['draft_gate']))
        audit(db,u,'workflow.duplicated',copy,ident)
        return {'id':copy,'format':'graph' if graph_runtime.is_graph(flow['draft']) else 'steps'}


@router.post('/api/v2/workflows/{ident}/{action}')
def release(ident:str,action:Literal['publish','pause'],data:Revision,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u,True)
        if flow['revision']!=data.revision:raise HTTPException(409,'workflow_changed')
        if action=='publish':
            if graph_runtime.is_graph(flow['draft']):raise HTTPException(409,'publish_graph_with_graph_endpoint')
            if flow['tested_revision']!=data.revision:raise HTTPException(409,'simulate_draft_first')
            validate_references(db,u['tenant_id'],json.loads(flow['draft']))
            db.execute('UPDATE workspace_flows SET active_trigger=trigger_type,published=draft,published_gate=draft_gate,published_revision=revision WHERE id=?',(ident,))
        else:
            db.execute('UPDATE workspace_flows SET active_trigger=NULL WHERE id=?',(ident,))
        db.execute("UPDATE workspace_flow_runs SET state='stopped' WHERE flow_id=? AND state IN ('pending','queued','answer','dispatch') AND (?='pause' OR revision<>?)",(ident,action,data.revision))
        audit(db,u,'workflow.'+action,ident)
        return {'active':action=='publish'}


@router.post('/api/v2/workflows/{ident}/tickets/{ticket_id}')
def manual(ident:str,ticket_id:str,request:Request,u=Depends(user)):
    manager(u);key=operation(request)
    with transaction() as db:
        get(db,'workspace_flows',ident,u);get(db,'service_tickets',ticket_id,u,True)
        run=trigger(db,u['tenant_id'],ticket_id,'manual',key,ident)
        if not run:raise HTTPException(409,'publish_manual_flow_first')
        return {'id':run}


# ---------------------------------------------------------------- graph workflows (P4a runtime API; builder in P4b)

class GraphFlow(Input):
    name: Tiny
    graph: dict
    revision: int = Field(default=0, ge=0)


def _graph_trigger(graph):
    node=next((n for n in graph.get('nodes',[]) if isinstance(n,dict) and n.get('type') in graph_runtime.TRIGGERS),None)
    return graph_runtime.TRIGGERS[node['type']] if node else 'manual'


def _draft_warnings(db,u,graph,ident=None):
    try:
        graph_runtime.validate_graph(json.loads(json.dumps(graph)),db,u['tenant_id'],ident)
        return []
    except HTTPException as error:
        return [error.detail]


@router.post('/api/v2/workflows/graph',status_code=201)
def create_graph(data:GraphFlow,u=Depends(user)):
    manager(u)
    if data.graph.get('schema_version')!=2:raise HTTPException(422,'graph_schema_version_2_required')
    body=json.dumps(data.graph,ensure_ascii=False)
    if len(body)>200000:raise HTTPException(413,'graph_too_large')
    with transaction() as db:
        ident=uid()
        db.execute("INSERT INTO workspace_flows(id,tenant_id,name,trigger_type,draft,draft_gate) VALUES(?,?,?,?,?,'{}')",(ident,u['tenant_id'],data.name,_graph_trigger(data.graph),body))
        audit(db,u,'workflow.saved',ident,'graph')
        return {'id':ident,'revision':1,'warnings':_draft_warnings(db,u,data.graph,ident)}


@router.get('/api/v2/workflows/{ident}/graph')
def read_graph(ident:str,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u)
        if not graph_runtime.is_graph(flow['draft']):raise HTTPException(409,'workflow_is_not_a_graph')
        graph=json.loads(flow['draft'])
        version=graph_runtime.current_version(db,ident)
        return {'id':ident,'name':flow['name'],'revision':flow['revision'],'graph':graph,'active':bool(flow['active_trigger']),
                'published_version':version['version'] if version else None,'warnings':_draft_warnings(db,u,graph,ident)}


@router.put('/api/v2/workflows/{ident}/graph')
def save_graph(ident:str,data:GraphFlow,u=Depends(user)):
    """Drafts save with warnings; publishing is where validation blocks."""
    manager(u)
    if data.graph.get('schema_version')!=2:raise HTTPException(422,'graph_schema_version_2_required')
    body=json.dumps(data.graph,ensure_ascii=False)
    if len(body)>200000:raise HTTPException(413,'graph_too_large')
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u,True)
        if flow['revision']!=data.revision:raise HTTPException(409,'workflow_changed')
        db.execute('UPDATE workspace_flows SET name=?,draft=?,revision=revision+1,tested_revision=0 WHERE id=?',(data.name,body,ident))
        audit(db,u,'workflow.saved',ident,'graph')
        return {'revision':flow['revision']+1,'warnings':_draft_warnings(db,u,data.graph,ident)}


@router.post('/api/v2/workflows/{ident}/graph/publish')
def publish_graph(ident:str,data:Revision,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u,True)
        if flow['revision']!=data.revision:raise HTTPException(409,'workflow_changed')
        if not graph_runtime.is_graph(flow['draft']):raise HTTPException(409,'workflow_is_not_a_graph')
        graph=json.loads(flow['draft'])
        kind=_graph_trigger(graph)
        if kind not in ('manual','subflow') and one(db,'SELECT id FROM workspace_flows WHERE tenant_id=? AND active_trigger=? AND id<>?',(u['tenant_id'],kind,ident)):
            raise HTTPException(409,'trigger_already_used_by_another_workflow')
        result=graph_runtime.publish(db,flow,graph,u)
        audit(db,u,'workflow.publish',ident,'graph v%d'%result['version'])
        return result


@router.get('/api/v2/workflows/{ident}/graph-runs')
def graph_runs(ident:str,before:str='',limit:int=30,u=Depends(user)):
    manager(u)
    limit=max(1,min(limit,100))
    with transaction() as db:
        get(db,'workspace_flows',ident,u)
        sql='SELECT r.id,r.state,r.trigger_type,r.ticket_id,r.contact_id,r.error,r.steps_used,r.depth,r.created_at,r.finished_at,v.version FROM workflow_runs r JOIN workflow_versions v ON v.id=r.version_id WHERE r.flow_id=? AND r.tenant_id=?'
        args=[ident,u['tenant_id']]
        stamp,_,last=before.partition('|')
        if stamp.isdigit() and last:
            sql+=' AND (r.created_at<? OR (r.created_at=? AND r.id<?))';args+=[int(stamp),int(stamp),last]
        return rows(db,sql+' ORDER BY r.created_at DESC,r.id DESC LIMIT ?',(*args,limit))


def _run(db,u,ident):
    run=one(db,'SELECT * FROM workflow_runs WHERE id=? AND tenant_id=?',(ident,u['tenant_id']))
    if not run:raise HTTPException(404,'record_not_found')
    return run


@router.get('/api/v2/workflow-runs/{ident}')
def graph_run(ident:str,u=Depends(user)):
    manager(u)
    with transaction() as db:
        run=_run(db,u,ident)
        run['context']=json.loads(run['context']);run['result']=json.loads(run['result'])
        run['steps']=rows(db,'SELECT id,node_id,state,attempt,port,error,wait_kind,due_at,created_at,updated_at FROM workflow_steps WHERE run_id=? ORDER BY created_at,id',(ident,))
        run['children']=rows(db,'SELECT id,flow_id,state FROM workflow_runs WHERE parent_run_id=? AND tenant_id=?',(ident,u['tenant_id']))
        return run


@router.post('/api/v2/workflow-runs/{ident}/cancel')
def cancel_run(ident:str,u=Depends(user)):
    manager(u)
    with transaction() as db:
        run=_run(db,u,ident)
        if run['state'] not in ('queued','running','waiting'):raise HTTPException(409,'run_not_active')
        graph_runtime._finish(db,ident,'cancelled','cancelled_by_user')
        audit(db,u,'workflow.run.cancelled',ident)
        return {'state':'cancelled'}


@router.post('/api/v2/workflow-steps/{ident}/replay')
def replay_step(ident:str,u=Depends(user)):
    manager(u)
    with transaction() as db:
        graph_runtime.replay(db,u,ident)
        return {'state':'ready'}


@router.post('/api/v2/workflows/{ident}/graph/run')
def run_graph_manually(ident:str,request:Request,ticket_id:str='',u=Depends(user)):
    """Manual trigger for a published graph, optionally on a conversation the member can open."""
    manager(u);key=operation(request)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u)
        if flow['active_trigger']!='manual' or not graph_runtime.is_graph(flow['published']):raise HTTPException(409,'publish_manual_flow_first')
        if ticket_id:get(db,'service_tickets',ticket_id,u,True)
        run=graph_runtime.start(db,u['tenant_id'],flow,'manual',key,ticket_id=ticket_id or None,context={'actor_id':u['id']})
        return {'id':run}



@router.get('/api/v2/workflow-nodes')
def node_registry(u=Depends(user)):
    manager(u)
    return {'nodes':graph_runtime.registry(),'templates':sorted(graph_runtime.TEMPLATES)}


class GraphImport(Input):
    name: Tiny
    template: str = ''
    document: dict = Field(default_factory=dict)


@router.post('/api/v2/workflow-imports',status_code=201)
def import_graph(data:GraphImport,u=Depends(user)):
    """Create a new draft from a Labbily template or an exported document. Nothing is published."""
    if data.template:
        if data.template not in graph_runtime.TEMPLATES:raise HTTPException(422,'workflow_template_unknown')
        graph=graph_runtime.template_graph(data.template)
    else:
        doc=data.document
        if doc.get('format')!='labbily.workflow' or doc.get('version')!=1 or not isinstance(doc.get('graph'),dict):
            raise HTTPException(422,'workflow_document_invalid')
        graph=graph_runtime.portable(doc['graph'])
    return create_graph(GraphFlow(name=data.name,graph=graph),u)


@router.get('/api/v2/workflows/{ident}/graph/export')
def export_graph(ident:str,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u)
        if not graph_runtime.is_graph(flow['draft']):raise HTTPException(409,'workflow_is_not_a_graph')
        audit(db,u,'workflow.exported',ident)
        return {'format':'labbily.workflow','version':1,'name':flow['name'],'graph':graph_runtime.portable(json.loads(flow['draft']))}


@router.get('/api/v2/workflows/{ident}/graph/versions')
def graph_versions(ident:str,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u)
        found=rows(db,"""SELECT v.version,v.graph_hash,v.created_at,COALESCE(m.name,'') created_by FROM workflow_versions v LEFT JOIN users m ON m.id=v.created_by
                         WHERE v.flow_id=? AND v.tenant_id=? ORDER BY v.version DESC LIMIT 50""",(ident,u['tenant_id']))
        live=graph_runtime.current_version(db,ident)
        for v in found:v['current']=bool(flow['active_trigger']) and live is not None and v['version']==live['version']
        return found


class Rollback(Revision):
    version: int = Field(ge=1)


@router.post('/api/v2/workflows/{ident}/graph/rollback')
def rollback_graph(ident:str,data:Rollback,u=Depends(user)):
    """Publish an earlier graph as a new version. Running runs stay on the version they started with."""
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u,True)
        if flow['revision']!=data.revision:raise HTTPException(409,'workflow_changed')
        old=one(db,'SELECT graph FROM workflow_versions WHERE flow_id=? AND tenant_id=? AND version=?',(ident,u['tenant_id'],data.version))
        if not old:raise HTTPException(404,'record_not_found')
        db.execute('UPDATE workspace_flows SET draft=?,revision=revision+1 WHERE id=?',(old['graph'],ident))
        flow={**flow,'draft':old['graph'],'revision':flow['revision']+1}
        result=graph_runtime.publish(db,flow,json.loads(old['graph']),u)
        audit(db,u,'workflow.rollback',ident,'v%d -> v%d'%(data.version,result['version']))
        return {**result,'revision':flow['revision']}


class DryRun(Input):
    fixture: dict = Field(default_factory=dict)


@router.post('/api/v2/workflows/{ident}/graph/test')
def test_graph(ident:str,data:DryRun,u=Depends(user)):
    """Dry run of the current draft on fixture data: no sends, no writes."""
    manager(u)
    if len(json.dumps(data.fixture))>20000:raise HTTPException(413,'fixture_too_large')
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u)
        if not graph_runtime.is_graph(flow['draft']):raise HTTPException(409,'workflow_is_not_a_graph')
        graph=json.loads(flow['draft'])
        graph_runtime.validate_graph(graph,db,u['tenant_id'],ident)
    return graph_runtime.dry_run(graph,data.fixture)
