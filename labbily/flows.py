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
        return rows(db,'SELECT id,name,trigger_type,revision,tested_revision,published_revision,active_trigger FROM workspace_flows WHERE tenant_id=? ORDER BY name,id',(u['tenant_id'],))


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


@router.post('/api/v2/workflows/{ident}/{action}')
def release(ident:str,action:Literal['publish','pause'],data:Revision,u=Depends(user)):
    manager(u)
    with transaction() as db:
        flow=get(db,'workspace_flows',ident,u,True)
        if flow['revision']!=data.revision:raise HTTPException(409,'workflow_changed')
        if action=='publish':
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
