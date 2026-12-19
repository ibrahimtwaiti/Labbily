"""Organization settings and WhatsApp management for authenticated tenants."""
import json
import re
import time
from datetime import date, datetime
from zoneinfo import ZoneInfo
from typing import Literal
from urllib.parse import urlencode

from fastapi import Depends, HTTPException, Path
from pydantic import Field
from .agent_api import Input, Tiny
from .db import audit, now, one, rows, tenant_zone, transaction, uid, valid_zone
from . import organization_profile as organization_options
from .main import phone as e164, user
from .security import permit
from .service_api import get, router


class Team(Input):
    name: str = Field(min_length=1,max_length=80)
    members: list[str] = Field(max_length=200)
    revision: int = Field(default=0,ge=0)
    manager_id: str | None = Field(default=None,max_length=120)
    routing: Literal['none','round_robin','least_loaded'] = 'none'
    accepts_chats: bool = True


@router.get('/api/v2/workspace/teams')
def teams(u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        result=rows(db,'SELECT * FROM workspace_teams WHERE tenant_id=? ORDER BY name',(u['tenant_id'],))
        members=rows(db,'SELECT m.* FROM workspace_team_members m JOIN workspace_teams t ON t.id=m.team_id WHERE t.tenant_id=?',(u['tenant_id'],))
        for team in result:
            team.pop('rr_cursor',None)
            team['accepts_chats']=bool(team['accepts_chats'])
            team['members']=[m['user_id'] for m in members if m['team_id']==team['id']]
            team['unavailable']=[m['user_id'] for m in members if m['team_id']==team['id'] and not m['available']]
        return result


def store_team(data,u,ident=None):
    permit(u,'settings')
    name=data.name.strip()
    if not name:raise HTTPException(422,'team_name_required')
    with transaction() as db:
        tid=u['tenant_id']
        if ident:
            team=get(db,'workspace_teams',ident,u,True)
            if team['revision']!=data.revision:raise HTTPException(409,'team_changed_reload')
        same=one(db,'SELECT id FROM workspace_teams WHERE tenant_id=? AND name=?',(tid,name))
        if same and same['id']!=ident:raise HTTPException(409,'team_name_exists')
        if data.manager_id:
            manager=one(db,"SELECT id FROM users WHERE tenant_id=? AND id=? AND active=1 AND role IN ('admin','supervisor')",(tid,data.manager_id))
            if not manager or data.manager_id not in data.members:raise HTTPException(422,'manager_must_be_supervisor_member')
        unavailable=set()
        if ident:
            unavailable={r['user_id'] for r in rows(db,'SELECT user_id FROM workspace_team_members WHERE team_id=? AND available=0',(ident,))}
            db.execute('UPDATE workspace_teams SET name=?,manager_id=?,routing=?,accepts_chats=?,revision=revision+1 WHERE id=?',(name,data.manager_id,data.routing,int(data.accepts_chats),ident))
            db.execute('DELETE FROM workspace_team_members WHERE team_id=?',(ident,))
        else:
            ident=uid()
            if not db.execute('INSERT INTO workspace_teams(id,tenant_id,name,manager_id,routing,accepts_chats) VALUES(?,?,?,?,?,?) ON CONFLICT(tenant_id,name) DO NOTHING',(ident,tid,name,data.manager_id,data.routing,int(data.accepts_chats))).rowcount:
                raise HTTPException(409,'team_name_exists')
        for member in set(data.members):
            if not one(db,'SELECT id FROM users WHERE tenant_id=? AND id=? AND active=1',(tid,member)):
                raise HTTPException(422,'inactive_or_unknown_member')
            # Editing a team keeps each member's own availability choice.
            db.execute('INSERT INTO workspace_team_members(team_id,user_id,available) VALUES(?,?,?)',(ident,member,0 if member in unavailable else 1))
        audit(db,u,'workspace.team.saved',ident)
    return {'id':ident}


@router.post('/api/v2/workspace/teams')
def add_team(data:Team,u=Depends(user)):
    return store_team(data,u)


@router.put('/api/v2/workspace/teams/{ident}')
def edit_team(ident:str,data:Team,u=Depends(user)):
    return store_team(data,u,ident)


@router.get('/api/v2/workspace/team-options')
def team_options(u=Depends(user)):
    permit(u,'inbox')
    with transaction() as db:
        return rows(db,'SELECT id,name FROM workspace_teams WHERE tenant_id=? ORDER BY name',(u['tenant_id'],))


class Organization(Input):
    name:Tiny
    # P10.7: optional, an IANA zone; dates, business hours, reports and recurring tasks follow it.
    timezone:str|None=Field(default=None,max_length=64)
    # UX reset pilot (migration 036): the organization profile. None leaves a value unchanged; '' clears it.
    industry:str|None=Field(default=None,max_length=40)
    team_size:str|None=Field(default=None,max_length=10)
    country:str|None=Field(default=None,max_length=2)
    phone:str|None=Field(default=None,max_length=24)
    # R03 (migration 037): the country chosen for the phone's dialling code; '' when none was chosen.
    phone_country:str|None=Field(default=None,max_length=2)
    website:str|None=Field(default=None,max_length=200)


ORGANIZATION_COLUMNS='name,timezone,industry,team_size,country,phone,phone_country,website'


def organization_profile(db,u):
    """The stored profile, with the creator's onboarding answers offered where the profile is still empty."""
    org=one(db,'SELECT '+ORGANIZATION_COLUMNS+' FROM tenants WHERE id=?',(u['tenant_id'],))
    draft=one(db,'SELECT payload FROM workspace_onboarding WHERE tenant_id=? AND user_id=?',(u['tenant_id'],u['id']))
    suggested={}
    if draft:
        answers=json.loads(draft['payload'])
        if not org['team_size'] and answers.get('team_size') in organization_options.TEAM_SIZES:
            suggested['team_size']=answers['team_size']
        code=str(answers.get('country','')).strip().upper()
        if not org['country'] and code in organization_options.COUNTRIES:
            suggested['country']=code
    return {**org,'suggested':suggested,'options':organization_options.options()}


@router.get('/api/v2/workspace/organization')
def organization(u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        return organization_profile(db,u)


@router.put('/api/v2/workspace/organization')
def rename_organization(data:Organization,u=Depends(user)):
    permit(u,'settings')
    changes={'name':data.name}
    if data.timezone is not None:
        if not valid_zone(data.timezone):raise HTTPException(422,'invalid_timezone')
        changes['timezone']=data.timezone
    if data.industry is not None:
        if data.industry and data.industry not in organization_options.INDUSTRIES:raise HTTPException(422,'invalid_industry')
        changes['industry']=data.industry
    if data.team_size is not None:
        if data.team_size and data.team_size not in organization_options.TEAM_SIZES:raise HTTPException(422,'invalid_team_size')
        changes['team_size']=data.team_size
    if data.country is not None:
        if data.country and data.country not in organization_options.COUNTRIES:raise HTTPException(422,'invalid_country')
        changes['country']=data.country
    if data.phone is not None:
        try:changes['phone']=e164(data.phone) if data.phone.strip() else ''
        except HTTPException:raise HTTPException(422,'invalid_phone') from None
    if data.phone_country is not None:
        code=data.phone_country.strip().upper()
        if code and code not in organization_options.COUNTRIES:raise HTTPException(422,'invalid_phone_country')
        changes['phone_country']=code
    if data.website is not None:
        try:changes['website']=organization_options.website(data.website)
        except ValueError:raise HTTPException(422,'invalid_website') from None
    with transaction() as db:
        # The phone country must own the phone's dialling code; no phone keeps no phone country.
        if 'phone' in changes or 'phone_country' in changes:
            stored=one(db,'SELECT phone,phone_country FROM tenants WHERE id=?',(u['tenant_id'],))
            phone=changes.get('phone',stored['phone']);country=changes.get('phone_country',stored['phone_country'])
            if not phone:changes['phone_country']=''
            elif country and not phone.startswith('+'+organization_options.COUNTRIES[country]):raise HTTPException(422,'phone_country_mismatch')
        # Column names come from the fixed keys above, never from the request.
        db.execute('UPDATE tenants SET '+','.join(k+'=?' for k in changes)+' WHERE id=?',(*changes.values(),u['tenant_id']))
        audit(db,u,'workspace.organization.updated',u['tenant_id'])
        return organization_profile(db,u)


class CustomField(Input):
    name: Tiny
    kind: Literal['text','number','date']


@router.get('/api/v2/workspace/fields')
def list_fields(u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        return rows(db,'SELECT id,name,kind FROM workspace_fields WHERE tenant_id=? ORDER BY name',(u['tenant_id'],))


@router.post('/api/v2/workspace/fields')
def create_field(data:CustomField,u=Depends(user)):
    permit(u,'settings')
    ident=uid()
    with transaction() as db:
        if not data.name.strip():raise HTTPException(422,'field_name_required')
        if not db.execute('INSERT INTO workspace_fields VALUES(?,?,?,?) ON CONFLICT(tenant_id,name) DO NOTHING',(ident,u['tenant_id'],data.name.strip(),data.kind)).rowcount:
            raise HTTPException(409,'field_name_exists')
        audit(db,u,'workspace.field.created',ident)
    return {'id':ident}


@router.get('/api/v2/crm/contacts/{ident}/fields')
def customer_fields(ident:str,u=Depends(user)):
    permit(u,'contacts')
    with transaction() as db:
        get(db,'contacts',ident,u)
        return rows(db,'SELECT f.id,f.name,f.kind,v.value FROM workspace_fields f LEFT JOIN contact_field_values v ON v.field_id=f.id AND v.contact_id=? WHERE f.tenant_id=? ORDER BY f.name',(ident,u['tenant_id']))


def store_values(db,tid,ident,values):
    from decimal import Decimal, InvalidOperation
    changed=False
    for key,value in values.items():
        field=one(db,'SELECT kind FROM workspace_fields WHERE tenant_id=? AND id=?',(tid,key))
        if not field or len(value)>400:raise HTTPException(422,'invalid_custom_field')
        value=value.strip()
        try:
            if value and field['kind']=='number' and not Decimal(value).is_finite():raise ValueError()
            if value and field['kind']=='date':date.fromisoformat(value)
        except (ValueError,InvalidOperation):
            raise HTTPException(422,'invalid_custom_value')
        old=one(db,'SELECT value FROM contact_field_values WHERE field_id=? AND contact_id=?',(key,ident))
        if value==(old['value'] if old else ''):continue
        db.execute('INSERT INTO contact_field_values VALUES(?,?,?) ON CONFLICT(contact_id,field_id) DO UPDATE SET value=excluded.value',(ident,key,value))
        changed=True
    return changed


class Preferences(Input):
    mentions: bool
    muted_until: int = Field(default=0,ge=0,le=4102444800)
    quiet_start:int | None=Field(default=None,ge=0,le=23)
    quiet_end:int | None=Field(default=None,ge=0,le=23)


def allow_mention(db,ident):
    pref=one(db,'SELECT * FROM inbox_preferences WHERE user_id=?',(ident,))
    if not pref:return True
    if not pref['mentions']:return False
    start,end=pref['quiet_start'],pref['quiet_end']
    if start is None or end is None:return True
    member=one(db,'SELECT tenant_id FROM users WHERE id=?',(ident,))
    hour=datetime.now(ZoneInfo(tenant_zone(db,member['tenant_id']) if member else 'Asia/Riyadh')).hour
    quiet=(start<=hour<end) if start<end else (hour>=start or hour<end)
    return not quiet


@router.get('/api/v2/workspace/notifications')
def preferences(u=Depends(user)):
    with transaction() as db:
        p=one(db,'SELECT mentions,quiet_start,quiet_end,muted_until FROM inbox_preferences WHERE user_id=?',(u['id'],))
        return {**p,'mentions':bool(p['mentions'])} if p else {'mentions':True,'quiet_start':None,'quiet_end':None,'muted_until':0}


@router.put('/api/v2/workspace/notifications')
def save_preferences(data:Preferences,u=Depends(user)):
    if (data.quiet_start is None)!=(data.quiet_end is None) or data.quiet_start is not None and data.quiet_start==data.quiet_end:
        raise HTTPException(422,'invalid_quiet_hours')
    with transaction() as db:
        if data.muted_until and data.muted_until>int(time.time())+30*86400:raise HTTPException(422,'mute_limit_30_days')
        db.execute('INSERT INTO inbox_preferences(user_id,mentions,quiet_start,quiet_end,muted_until) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET mentions=excluded.mentions,quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end,muted_until=excluded.muted_until',(u['id'],int(data.mentions),data.quiet_start,data.quiet_end,data.muted_until))
    return data


class Reply(Input):
    title: Tiny
    body: str = Field(min_length=1,max_length=4000)


@router.put('/api/v2/replies/{ident}')
def edit_reply(ident:str,data:Reply,u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        get(db,'service_replies',ident,u,True)
        db.execute('UPDATE service_replies SET title=?,body=? WHERE id=?',(data.title,data.body,ident))
        audit(db,u,'service.reply.updated',ident)
    return {'id':ident}


class TemplateDraft(Input):
    name: str=Field(pattern=r'^[a-z][a-z0-9_]{0,79}$')
    language: Literal['ar','en']
    category: Literal['UTILITY','MARKETING']
    body: str=Field(min_length=1,max_length=1024)
    # P10.8: optional header text, footer and buttons, validated into Meta components by service_templates.
    header: str=Field(default='',max_length=60)
    footer: str=Field(default='',max_length=60)
    buttons: list[dict]=Field(default_factory=list,max_length=10)

def draft_parts(data):
    from .service_templates import draft_components
    return json.dumps(draft_components(data.header,data.footer,data.buttons))


@router.get('/api/v2/workspace/template-drafts')
def drafts(u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        return rows(db,'SELECT * FROM wa_template_drafts WHERE tenant_id=? ORDER BY created_at DESC',(u['tenant_id'],))


@router.post('/api/v2/workspace/template-drafts')
def create_draft(data:TemplateDraft,u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        ident=uid()
        count=db.execute('INSERT INTO wa_template_drafts(id,tenant_id,name,language,category,body,created_at,components) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id,name,language) DO NOTHING',(ident,u['tenant_id'],data.name,data.language,data.category,data.body,now(),draft_parts(data))).rowcount
        if not count:raise HTTPException(409,'template_name_exists')
        audit(db,u,'whatsapp.template.drafted',ident)
    return {'id':ident}


@router.put('/api/v2/workspace/template-drafts/{ident}')
def update_draft(ident:str,data:TemplateDraft,u=Depends(user)):
    permit(u,'settings')
    with transaction() as db:
        old=get(db,'wa_template_drafts',ident,u,True)
        if (old['name'],old['language'])!=(data.name,data.language):raise HTTPException(422,'template_identity_fixed')
        db.execute('UPDATE wa_template_drafts SET category=?,body=?,components=? WHERE id=?',(data.category,data.body,draft_parts(data),ident))
        audit(db,u,'whatsapp.template.edited',ident)
    return {'id':ident}


@router.get('/api/v2/workspace/accounts/{ident}/costs')
def provider_costs(ident:str,days:int=30,u=Depends(user)):
    from .service import provider_request
    permit(u,'settings')
    with transaction() as db:
        account=get(db,'service_accounts',ident,u)
        connection=one(db,'SELECT business_account_id FROM meta_connections WHERE account_id=? AND tenant_id=?',(ident,u['tenant_id']))
    if not connection or account['state']=='disconnected':raise HTTPException(409,'meta_connection_required')
    if days not in (7,30):raise HTTPException(422,'invalid_period')
    end=int(time.time())
    business={**account,'provider_id':connection['business_account_id']}
    params={'start':end-days*86400,'end':end,'granularity':'DAILY','metric_types':'["COST","VOLUME"]','limit':100}
    try:
        result=provider_request(business,'GET','/pricing_analytics?'+urlencode(params))
        if result.status_code!=200:raise ValueError()
        report=result.json()
        if not isinstance(report.get('data'),list) or report.get('paging',{}).get('next'):raise ValueError()
        points=[{k:p.get(k) for k in ('start','end','volume','cost')} for group in report['data'] for p in group.get('data_points',[])]
        meta=provider_request(business,'GET','?fields=currency')
        currency=meta.json().get('currency') if meta.status_code==200 else None
    except HTTPException:raise
    except Exception:raise HTTPException(502,'meta_pricing_unavailable')
    return {'business_account_id':business['provider_id'],'currency':currency,'points':points,'start':params['start'],'end':end}


class WorkingHours(Input):
    start_hour:int=Field(ge=0,le=23)
    end_hour:int=Field(ge=1,le=24)
    workdays:list[int]=Field(min_length=1,max_length=7)


@router.put('/api/v2/workspace/hours')
def save_hours(data:WorkingHours,u=Depends(user)):
    from .service import settings
    permit(u,'settings')
    if data.end_hour<=data.start_hour or any(day not in range(7) for day in data.workdays):
        raise HTTPException(422,'invalid_working_hours')
    with transaction() as db:
        current=settings(db,u['tenant_id'])
        current.update(start_hour=data.start_hour,end_hour=data.end_hour,workdays=sorted(set(data.workdays)))
        db.execute('INSERT INTO service_settings VALUES(?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET settings=excluded.settings,updated_at=excluded.updated_at',(u['tenant_id'],json.dumps(current),now()))
        audit(db,u,'workspace.hours.updated',u['tenant_id'])
    return current

class SubmitTemplate(Input):
    account_id:Tiny
    examples:list[str]|dict[str,str]=Field(default_factory=list,max_length=32)
    header_example:str=Field(default='',max_length=60)
    url_example:str=Field(default='',max_length=200)


@router.post('/api/v2/workspace/template-drafts/{ident}/submit')
def submit_template(ident:str,data:SubmitTemplate,u=Depends(user)):
    from .meta_onboarding import connection,graph
    from .service_templates import text_parameters,parameter_format
    permit(u,'settings')
    with transaction() as db:
        draft=get(db,'wa_template_drafts',ident,u)
    a,m,token=connection(data.account_id,u)
    parameters=text_parameters(draft['body'],data.examples)
    form=parameter_format(draft['body'])
    body={'type':'BODY','text':draft['body']}
    if parameters:body['example']={'body_text_named_params':[{'param_name':p['parameter_name'],'example':p['text']} for p in parameters]} if form=='named' else {'body_text':[[p['text'] for p in parameters]]}
    # Header, footer and buttons were validated when saved; Meta asks for an example of each variable they carry.
    extra=json.loads(draft.get('components') or '[]')
    for part in extra:
        if part['type']=='HEADER' and '{{' in part['text']:
            if not data.header_example.strip():raise HTTPException(422,'template_header_example_required')
            name=re.search(r'\{\{([a-z_]+)\}\}',part['text'])
            part['example']={'header_text_named_params':[{'param_name':name.group(1),'example':data.header_example.strip()}]} if name else {'header_text':[data.header_example.strip()]}
            if (bool(name) != (form=='named')) and form:raise HTTPException(422,'template_parameters_mismatch')
        if part['type']=='BUTTONS':
            for b in part['buttons']:
                if b['type']=='URL' and '{{1}}' in b['url']:
                    if not data.url_example.strip():raise HTTPException(422,'template_url_example_required')
                    b['example']=[b['url'].replace('{{1}}',data.url_example.strip())]
    order={'HEADER':0,'BODY':1,'FOOTER':2,'BUTTONS':3}
    result=graph(u['tenant_id'],a['api_version'],'template_submit',m['business_account_id']+'/message_templates',token=token,method='POST',
                 payload={'name':draft['name'],'language':draft['language'],'category':draft['category'],'parameter_format':'named' if form=='named' or any('header_text_named_params' in c.get('example',{}) for c in extra) else 'positional',
                          'components':sorted([body,*extra],key=lambda c:order[c['type']])})
    if not result.get('id'):raise HTTPException(502,'provider_template_status_unknown_sync')
    with transaction() as db:audit(db,u,'whatsapp.template.submitted',ident)
    return {'id':str(result['id']),'status':result.get('status') or 'PENDING'}


# P10.8: each member's starred templates. Keys name a library item (synced template, draft, starter or saved reply);
# they are personal and tenant-scoped, and never reveal anything about another member's choices.
FAVORITE_KEY=r'^(tpl|draft|starter|reply):[A-Za-z0-9_-]{1,120}$'

def favorite_member(u):
    if not u.get('tenant_id'):raise HTTPException(403,'workspace_required')

@router.get('/api/v2/template-favorites')
def template_favorites(u=Depends(user)):
    favorite_member(u)
    with transaction() as db:
        return [r['template_key'] for r in rows(db,'SELECT template_key FROM template_favorites WHERE tenant_id=? AND user_id=? ORDER BY created_at',(u['tenant_id'],u['id']))]

@router.put('/api/v2/template-favorites/{key}')
def add_template_favorite(key:str=Path(pattern=FAVORITE_KEY),u=Depends(user)):
    favorite_member(u)
    with transaction() as db:
        if (rows(db,'SELECT COUNT(*) AS n FROM template_favorites WHERE tenant_id=? AND user_id=?',(u['tenant_id'],u['id']))[0]['n'])>=200:raise HTTPException(409,'favorite_limit_reached')
        db.execute('INSERT INTO template_favorites(tenant_id,user_id,template_key,created_at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING',(u['tenant_id'],u['id'],key,int(time.time())))
    return {'ok':True}

@router.delete('/api/v2/template-favorites/{key}')
def remove_template_favorite(key:str=Path(pattern=FAVORITE_KEY),u=Depends(user)):
    favorite_member(u)
    with transaction() as db:
        db.execute('DELETE FROM template_favorites WHERE tenant_id=? AND user_id=? AND template_key=?',(u['tenant_id'],u['id'],key))
    return {'ok':True}
