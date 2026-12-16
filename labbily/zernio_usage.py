"""Integer micro-USD scenario accounting, never a payment or a vendor invoice."""
from datetime import datetime, timezone
import json
import re
import time

from fastapi import Depends, HTTPException
from . import zernio
from .db import one, rows, transaction
from .main import user
from .saas import lock_tenant, period
from .service_api import router
from .zernio_connect import admin

USD=1_000_000
BASE='2026-12-13'
X_VERSION='x-dm-2026-12-16'
RATES={'dm_read':10_000,'dm_reply':15_000}
RESOURCES=set(RATES)|{'public_read','public_reply','sync'}
MAX=10**12


def amount(value):
    if type(value)!=int or not 0<=value<=MAX:
        raise HTTPException(422,'invalid_cost_quantity')
    return value


def estimate(accounts,outbound,number_fees=()):
    a,m=amount(accounts),amount(outbound)
    numbers=[amount(price) for price in number_fees]
    if len(numbers)>a:
        raise HTTPException(422,'invalid_number_count')
    return {'as_of':BASE,'currency':'USD','accounts':USD*(6*max(0,min(a,10)-2)
            +3*max(0,min(a,100)-10)+max(0,a-100)), 'outbound':100*max(0,m-10000),
            'numbers':sum(numbers),'meta':None}


def exposure(db,tid,month):
    value=one(db,"""SELECT SUM(CASE WHEN state='confirmed' THEN confirmed_micros
            WHEN state IN ('reserved','uncertain') THEN reserved_micros ELSE 0 END) AS n
            FROM channel_usage WHERE tenant_id=? AND period=?""",(tid,month))
    return int(value['n'] or 0)


def budget(db,tid,month):
    config=one(db,'SELECT * FROM channel_cost_limits WHERE tenant_id=? AND period=?',(tid,month))
    cap=config['cap_micros'] if config else 0
    used=exposure(db,tid,month)
    threshold=next((n for n in (100,80,50) if used*100>=cap*n),0)
    state='billing_block' if config and config['suspended'] else 'exhausted' if used>=cap else 'available'
    return {'cap':cap,'held_or_confirmed':used,'alert':threshold,'state':state}


def reserve(db,bound,resource,operation,units,*,fixture=False):
    """The zero-spend mock path has no billing authority. Priced scenarios require a positive cap."""
    zernio.local_only()
    if resource not in RESOURCES or bound['channel']!='x' or not operation or len(operation)>256:
        raise HTTPException(422,'invalid_meter')
    tid,aid=bound['tenant_id'],bound['account_id']
    month=period()
    lock_tenant(db,tid)
    config=one(db,'SELECT suspended FROM channel_cost_limits WHERE tenant_id=? AND period=?',(tid,month))
    if config:
        fixture=False
    prior=one(db,'SELECT * FROM channel_usage WHERE tenant_id=? AND operation_id=?',(tid,operation))
    if config and config['suspended']:
        raise HTTPException(402,'billing_block')
    if prior:
        if (prior['account_id'],prior['resource'],prior['units'],prior['state']=='simulation')!=(aid,resource,units,fixture):
            raise HTTPException(409,'meter_conflict')
        return False
    if units is not None:
        amount(units)
    rate=RATES.get(resource)
    guard=budget(db,tid,month)
    held=0
    # No payment path exists. Explicit scenario caps still constrain the synthetic adapter.
    if not fixture:
        if rate is None or not units:
            raise HTTPException(409,'price_unknown')
        held=rate*units
        if guard['held_or_confirmed']+held>guard['cap']:
            raise HTTPException(402,'budget_exhausted')
    now=int(time.time())
    db.execute("""INSERT INTO channel_usage VALUES(?,?,?,?,?,?,?,?,NULL,?,?,?)""",
        (tid,aid,month,operation,resource,units,X_VERSION if rate else 'unpriced',held,
         'simulation' if fixture else 'reserved',now,now))
    return True


def settle(db,tid,operation,confirmed=None,*,released=False):
    """Trusted fixture evidence only. A timeout retains the entire reservation."""
    zernio.local_only()
    lock_tenant(db,tid)
    if confirmed is not None:
        amount(confirmed)
    if released and confirmed is not None:
        raise HTTPException(422,'conflicting_settlement')
    state='released' if released else 'uncertain' if confirmed is None else 'confirmed'
    row=one(db,'SELECT * FROM channel_usage WHERE tenant_id=? AND operation_id=?',(tid,operation))
    if not row:
        raise HTTPException(404,'unknown_operation')
    if (row['state'],row['confirmed_micros'])==(state,confirmed):
        return False
    if row['state'] not in ('reserved','uncertain'):
        raise HTTPException(409,'final_settlement')
    db.execute("""UPDATE channel_usage SET state=?,confirmed_micros=?,updated_at=?
               WHERE tenant_id=? AND operation_id=?""",(state,confirmed,int(time.time()),tid,operation))
    return True


def reconcile(db,tid,month,total):
    if total is not None:
        amount(total)
    row=one(db,"""SELECT SUM(confirmed_micros) AS confirmed FROM channel_usage
            WHERE tenant_id=? AND period=? AND state='confirmed'""",(tid,month))
    known=int(row['confirmed'] or 0)
    return {'confirmed':known if row['confirmed'] is not None else None,
            'provider_total':total,'unattributed':None if total is None else max(0,total-known),
            'over_attributed':None if total is None else max(0,known-total),
            'budget':budget(db,tid,month)}


def bounds(month):
    if not isinstance(month,str) or not re.fullmatch('20[0-9]{2}-(0[1-9]|1[0-2])',month):
        raise HTTPException(422,'invalid_month')
    start=datetime.fromisoformat(month+'-01').replace(tzinfo=timezone.utc)
    end=start.replace(year=start.year+start.month//12,month=start.month%12+1)
    return int(start.timestamp()),int(end.timestamp())


def report(db,u,month,aid=''):
    admin(u)
    tid=u['tenant_id']
    start,end=bounds(month)
    if aid:
        zernio.binding(db,u,aid)
    filters=(tid,month,aid,aid)
    ledger=rows(db,"""SELECT resource,state,rate_version,COUNT(*) AS calls,SUM(units) AS units,
        COUNT(units) AS priced_units,SUM(confirmed_micros) AS confirmed,SUM(reserved_micros) AS reserved
        FROM channel_usage WHERE tenant_id=? AND period=? AND (?='' OR account_id=?)
        GROUP BY resource,state,rate_version ORDER BY resource,state""",filters)
    totals=[]
    for resource in sorted(RESOURCES):
        items=[i for i in ledger if i['resource']==resource and i['state']!='released']
        unknown=any(i['calls']!=i['priced_units'] or i['rate_version']!=X_VERSION for i in items)
        units=None if unknown else sum(int(i['units']) for i in items)
        rate=RATES.get(resource)
        totals.append({'resource':resource,'calls':sum(i['calls'] for i in items),'units':units,
                       'estimate':None if rate is None or units is None else rate*units,
                       'reserved':sum(int(i['reserved']) for i in items if i['state'] in ('reserved','uncertain')),
                       'confirmed':sum(int(i['confirmed']) for i in items) if items and all(i['state']=='confirmed' for i in items) else None,
                       'delayed':any(i['state'] in ('uncertain','reserved') for i in items)})
    # Separate delivery distribution at read time. Never fold public items or replay into P11 private facts.
    args=(tid,aid,aid,start,end)
    breakdown=rows(db,"""SELECT a.channel,a.id AS account_id,m.status,COUNT(*) AS n FROM service_messages m
        JOIN channel_bindings b ON b.tenant_id=m.tenant_id AND b.account_id=m.account_id
        JOIN service_accounts a ON a.id=m.account_id AND a.tenant_id=m.tenant_id
        WHERE m.tenant_id=? AND (?='' OR m.account_id=?) AND m.occurred_at>=? AND m.occurred_at<?
        AND m.direction='out' GROUP BY a.channel,a.id,m.status ORDER BY a.channel,a.id,m.status""",args)
    history=rows(db,"""SELECT a.channel,c.account_id,c.surface,c.direction,c.imported,c.status,COUNT(*) AS n
        FROM channel_items c JOIN service_accounts a ON a.id=c.account_id AND a.tenant_id=c.tenant_id
        WHERE c.tenant_id=? AND (?='' OR c.account_id=?) AND c.occurred_at>=? AND c.occurred_at<?
        AND (c.imported=1 OR c.surface='public')
        GROUP BY a.channel,c.account_id,c.surface,c.direction,c.imported,c.status
        ORDER BY a.channel,c.account_id,c.surface,c.direction,c.imported,c.status""",args)
    active=one(db,"SELECT COUNT(*) AS n FROM channel_bindings WHERE tenant_id=? AND status='active'",(tid,))['n']
    counts=one(db,"""SELECT COUNT(*) AS n FROM service_messages m JOIN channel_bindings b
        ON m.account_id=b.account_id AND m.tenant_id=b.tenant_id WHERE m.tenant_id=? AND m.direction='out'
        AND m.occurred_at>=? AND m.occurred_at<? AND m.provider_id IS NOT NULL""",(tid,start,end))
    quota=one(db,"SELECT used FROM service_usage_counters WHERE tenant_id=? AND period=? AND metric='outbound_messages'",(tid,month))
    plan=one(db,'SELECT snapshot FROM service_subscriptions WHERE tenant_id=?',(tid,))
    return {'provider':'zernio','scope':aid,'period':month,'zone':'UTC','mock':True,
            'tiktok_local':{item['resource']:item['calls'] for item in ledger if item['resource'].startswith('tiktok_')},
            'price_version':X_VERSION,'meters':totals,'private_outbound':breakdown,'imports_and_public':history,
            'workspace':{'budget':budget(db,tid,month),'base':estimate(active,counts['n']) if month==period() else None,
            'plan_limit':json.loads(plan['snapshot'])['message_limit'] if plan and month==period() else None,
            'quota_used':quota['used'] if quota else 0}}


@router.get('/api/v2/zernio/usage')
def usage(month:str='',account:str='',u=Depends(user)):
    from .zernio_connect import profile
    with transaction() as db:
        profile(db,u)
        return report(db,u,month or period(),account)
