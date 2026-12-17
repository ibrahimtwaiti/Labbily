"""Location-bound Business Profile review snapshots. No messaging or live provider transport."""
from dataclasses import replace
import json
import re
import time
from urllib.parse import quote

import httpx
from fastapi import Depends,HTTPException,Query

from . import zernio
from .db import audit,one,rows,transaction,uid,postgres
from .main import user
from .saas import consume_message,lock_tenant,period
from .security import digest
from .service_api import router
from .service import settings
from .zernio_connect import admin,observe,require_source
from .zernio_events import timestamp,required

ROOT='/api/v2/zernio/reviews/{aid}'
CHANNEL='googlebusiness'
SLOTS=('north','south')
PAGE=10


def owner(base,slot):
    """Local provider observation, never accept profile or location IDs from a client."""
    zernio.local_only()
    return dict(owned=True,account=base.external,slot=slot,location=digest(base.profile+'|'+slot))


def verify(base,slot):
    expected=digest(base.workspace+'|'+base.profile+'|'+CHANNEL)
    if slot not in SLOTS or base.channel!=CHANNEL or expected!=base.external or 'review.read' not in base.permissions:
        raise HTTPException(409,'review_permission_required')
    proof=owner(base,slot)
    if (not isinstance(proof,dict) or proof.get('owned') is not True or proof.get('account')!=expected
            or proof.get('slot')!=slot or proof.get('location')!=digest(base.profile+'|'+slot)):
        raise HTTPException(409,'location_mismatch')
    return replace(base,external=digest(expected+'|'+slot)), 'accounts/'+expected+'/locations/'+proof['location']


def location(db,tid,aid):
    loc=one(db,'SELECT * FROM channel_locations WHERE tenant_id=? AND account_id=?',(tid,aid))
    if not loc:
        raise HTTPException(404,'location_unavailable')
    return loc


def access(db,u,aid):
    admin(u)
    b=zernio.binding(db,u,aid)
    require_source(b)
    loc=location(db,u['tenant_id'],aid)
    if b['channel']!=CHANNEL or zernio.decision(b,'review.read')!='eligible':
        raise HTTPException(403,'review_permission_required')
    current,ref=verify(observe(b,CHANNEL),loc['slot'])
    if current.external!=b['external_account'] or ref!=loc['location_ref']:
        raise HTTPException(409,'location_mismatch')
    return {**b,**loc,'allowed':[op for op in current.permissions if zernio.decision(b,op)=='eligible']}


def normalize(r,at,platform):
    if platform!=CHANNEL or r['platform']!=platform or type(r['rating'])!=int or not 1<=r['rating']<=5:
        raise ValueError('invalid_review')
    path=re.fullmatch(r'(accounts/[a-zA-Z0-9_-]+/locations/[a-zA-Z0-9_-]+)/reviews/([a-zA-Z0-9_-]+)',required(r['id'],512))
    if not path or not isinstance(r['text'],str) or len(r['text'])>10000 or '\0' in r['text']:
        raise ValueError('invalid_review')
    created=timestamp(r['createdAt'])
    reply=r.get('reply')
    if type(r['hasReply'])!=bool or r['hasReply']!=(reply is not None):
        raise ValueError('invalid_reply')
    content=required(reply['text'],4096) if reply is not None else None
    replied=timestamp(reply['createdAt']) if reply and reply.get('createdAt') else None
    if created>at or replied is not None and not created<=replied<=at or at>int(time.time())+60:
        raise ValueError('invalid_dates')
    return dict(location=path[1],review=path[2],rating=r['rating'],content=r['text'],created=created,
                reply=content,replied=replied)


def upsert(db,tid,aid,event):
    args=(tid,aid,event['location'],event['review'])
    values=(event['rating'],event['content'],event['created'],event['at'],event['reply'],event['replied'],event['type'])
    db.execute("""INSERT INTO channel_reviews VALUES(?,?,?,?,?,?,?,?,?,?,?,1,0)
        ON CONFLICT(tenant_id,location_ref,review_ref) DO UPDATE SET
          rating=excluded.rating,content=excluded.content,changed_at=excluded.changed_at,
          owner_reply=excluded.owner_reply,replied_at=excluded.replied_at,source=excluded.source,
          uncertain=0,version=channel_reviews.version+CASE WHEN
            channel_reviews.rating=excluded.rating AND channel_reviews.content=excluded.content AND
            COALESCE(channel_reviews.owner_reply,'')=COALESCE(excluded.owner_reply,'') AND
            COALESCE(channel_reviews.replied_at,0)=COALESCE(excluded.replied_at,0) AND channel_reviews.uncertain=0
            THEN 0 ELSE 1 END
        WHERE channel_reviews.account_id=excluded.account_id AND channel_reviews.created_at=excluded.created_at
          AND (excluded.changed_at>channel_reviews.changed_at OR
            (excluded.changed_at=channel_reviews.changed_at AND excluded.source='review.updated'
             AND channel_reviews.source='review.new'))
          AND (channel_reviews.uncertain=0 OR excluded.owner_reply IS NOT NULL)""",(*args,*values))


def project(db,account,event):
    tid,aid=account['tenant_id'],account['id']
    loc=location(db,tid,aid)
    grant=one(db,'SELECT permissions,external_account,workspace_id,profile_id FROM channel_bindings WHERE tenant_id=? AND account_id=?',(tid,aid))
    current,ref=verify(observe(grant,CHANNEL),loc['slot'])
    if (ref!=loc['location_ref'] or current.external!=grant['external_account']
            or 'review.read' not in json.loads(grant['permissions'])):
        raise ValueError('stale_review_permission')
    if (account['channel']!=CHANNEL or event['location']!=loc['location_ref']
            or account['state']!='verified' or event['surface']!='review'):
        raise ValueError('review_location_mismatch')
    upsert(db,tid,aid,event)


def usage(db,b,resource,key):
    month,clock=period(),int(time.time())
    tid=b['tenant_id']
    if one(db,'SELECT 1 FROM channel_cost_limits WHERE tenant_id=? AND period=? AND suspended=1',(tid,month)):
        raise HTTPException(409,'billing_block')
    db.execute("""INSERT INTO channel_usage VALUES(?,?,?,?,?,1,'review-local-v1',0,NULL,'simulation',?,?)""",
               (tid,b['account_id'],month,'review:'+key,'review_'+resource,clock,clock))


def fixture_page(b,cursor):
    """Fixed QA vectors, clearly labelled. No review creation endpoint or generator."""
    zernio.local_only()
    if cursor not in ('','second'):
        raise ValueError('invalid_cursor')
    item=dict(platform=CHANNEL,accountId=b['external_account'],locationId=b['location_ref'].split('/')[-1],
              id=b['location_ref']+'/reviews/'+('b' if cursor else 'a'),rating=3 if cursor else 5,
              created='2026-01-01T00:00:00Z',text='QA · '+b['slot'],hasReply=False)
    return dict(data=[item],pagination=dict(hasMore=not cursor,nextCursor=None if cursor else 'second'),
                meta=dict(lastUpdated='2026-01-02T00:00:00Z'))


@router.post(ROOT+'/sync')
def sync(aid:str,data:dict,u=Depends(user)):
    tid=u['tenant_id']
    with transaction() as db:
        lock_tenant(db,tid)
        b=access(db,u,aid)
        scope=(tid,aid,'review',b['grant_version'])
        db.execute('INSERT INTO channel_sync VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',(*scope,'',0))
        where=' WHERE tenant_id=? AND account_id=? AND surface=? AND grant_version=?'
        last=one(db,'SELECT * FROM channel_sync'+where,scope)
        cursor=last['cursor_value']
        if (set(data)!={'grant','page_token'} or type(data['grant'])!=int or data['grant']!=b['grant_version']
                or data['page_token']!=page_token(b,last)):
            raise HTTPException(409,'refresh_location')
        try:
            page=fixture_page(b,cursor)
            meta=page['meta']
            if any(meta.get(k) for k in ('accountsFailed','failedAccounts','accountsSkipped','truncatedAccounts')):
                raise ValueError('partial')
            changed=timestamp(meta['lastUpdated'])
            if not isinstance(page['data'],list) or len(page['data'])>100:
                raise ValueError('invalid_page')
            for row in page['data']:
                if row['accountId']!=b['external_account'] or row['locationId']!=b['location_ref'].split('/')[-1]:
                    raise ValueError('wrong_location')
                r=dict(row,createdAt=row['created'])
                if row.get('reply') is not None:
                    r['reply']=dict(row['reply'],createdAt=row['reply'].get('created'))
                event=normalize(r,changed,CHANNEL)
                if event['location']!=b['location_ref']:
                    raise ValueError('wrong_location')
                upsert(db,tid,aid,dict(event,at=changed,type='sync'))
            nav=page['pagination']
            if type(nav['hasMore'])!=bool:
                raise ValueError('invalid_page')
            after=required(nav['nextCursor'],512) if nav['hasMore'] else ''
            if after and after==cursor:
                raise ValueError('cursor_loop')
        except (ValueError,KeyError,TypeError,OverflowError,AttributeError,httpx.HTTPError):
            raise HTTPException(409,'review_sync_incomplete') from None
        db.execute('UPDATE channel_sync SET cursor_value=?,updated_at=?'+where,
                   (after,max(int(time.time()),last['updated_at']+1),*scope))
        usage(db,b,'sync',uid())
        audit(db,u,'review.sync',aid)
        return dict(more=bool(after))


def page_token(b,last):
    return digest(json.dumps([b['tenant_id'],b['account_id'],b['grant_version'],b['revision'],
                              last['cursor_value'],last['updated_at']]))


@router.get(ROOT)
def listing(aid:str,page:int=Query(0,ge=0,le=10000),u=Depends(user)):
    tid=u['tenant_id']
    with transaction() as db:
        b=access(db,u,aid)
        scope=(tid,aid,b['location_ref'])
        where=' FROM channel_reviews WHERE tenant_id=? AND account_id=? AND location_ref=?'
        items=rows(db,"""SELECT review_ref,rating,content,created_at,changed_at,owner_reply,replied_at,
                  source,version,uncertain"""+where+' ORDER BY created_at DESC,review_ref LIMIT ? OFFSET ?',
                  (*scope,PAGE+1,PAGE*page))
        dist=rows(db,'SELECT rating,count(*) AS n'+where+' GROUP BY rating',scope)
        metrics=one(db,"""SELECT count(*) AS total,count(DISTINCT location_ref) AS locations,
            count(CASE WHEN uncertain=0 AND owner_reply IS NOT NULL THEN 1 END) AS replied,
            count(CASE WHEN uncertain=1 THEN 1 END) AS unknown,
            count(CASE WHEN uncertain=0 THEN replied_at END) AS timed,
            avg(CASE WHEN uncertain=0 THEN replied_at-created_at END) AS seconds"""+where,scope)
        metrics['stars']=[next((g['n'] for g in dist if g['rating']==i),0) for i in range(1,6)]
        if metrics['seconds'] is not None:
            metrics['seconds']=round(float(metrics['seconds']))
        last=one(db,"""SELECT * FROM channel_sync WHERE tenant_id=? AND account_id=? AND surface='review'
             AND grant_version=?""",(tid,aid,b['grant_version'])) or dict(cursor_value='',updated_at=0)
        return dict(account=aid,location=b['slot'],grant=b['grant_version'],permissions=sorted(b['allowed']),
                    items=items[:PAGE],more=len(items)>PAGE,metrics=metrics,simulation=True,
                    page_token=page_token(b,last),partial=bool(last['cursor_value']))


def mock_write(method,path,payload,key):
    zernio.local_only()
    if method=='DELETE':
        return dict(platform=CHANNEL,status='success')
    return dict(platform=CHANNEL,status='success',reply=dict(text=payload['message']))


@router.post(ROOT+'/{review}/action')
def action(aid:str,review:str,data:dict,u=Depends(user)):
    from . import agent_engine
    tid=u['tenant_id']
    op=data.get('operation')
    fields={'operation','version','grant','location'}
    with transaction() as db:
        lock_tenant(db,tid)
        b=access(db,u,aid)
        scope=(tid,aid,b['location_ref'],review)
        where=' WHERE tenant_id=? AND account_id=? AND location_ref=? AND review_ref=?'
        row=one(db,'SELECT * FROM channel_reviews'+where+(' FOR UPDATE' if postgres() else ''),scope)
        if not row:
            raise HTTPException(404,'review_unavailable')
        clock=int(time.time())
        if (type(data.get('grant'))!=int or type(data.get('version'))!=int or data['grant']!=b['grant_version']
                or data['version']!=row['version'] or data.get('location')!=b['slot'] or row['uncertain']):
            raise HTTPException(409,'refresh_location')
        if op not in ('draft','reply','edit','delete'):
            raise HTTPException(422,'invalid_review_action')
        if ('review.delete' if op=='delete' else 'review.reply') not in b['allowed'] or settings(db,tid)['sending_paused']:
            raise HTTPException(403,'review_permission_required')
        if op=='draft':
            if set(data)!=fields|{'language'} or data['language'] not in ('ar','en'):
                raise HTTPException(422,'invalid_draft')
            limits=agent_engine.limits(db,tid)
            if limits['max_agents']<=0 or not agent_engine.reserve(db,tid,limits['monthly_runs']):
                raise HTTPException(409,'BUDGET_EXCEEDED')
            ar=data['language']=='ar'
            # A local suggestion fixture uses only the rating. No customer content or external model.
            message=('شكرًا لمشاركتنا تجربتك.' if ar else 'Thank you for sharing your experience.')
            if row['rating']<=3:
                message+=' نأسف لما واجهته.' if ar else ' We are sorry for the difficulty.'
            audit(db,u,'review.draft',aid)
            return dict(message=message,requires_review=True,simulation=True)
        if (row['owner_reply'] is None)!=(op=='reply'):
            raise HTTPException(409,'refresh_location')
        text=data.get('message','')
        if op!='delete':
            fields.add('message')
            if not isinstance(text,str) or not text.strip() or '\0' in text or len(text.encode())>4096:
                raise HTTPException(422,'invalid_reply')
        if set(data) not in (fields,fields|{'confirmation','confirm_public'}):
            raise HTTPException(422,'invalid_preview')
        fingerprint=digest(json.dumps([scope,u['id'],b['revision'],b['grant_version'],row['version'],op,text]))
        if 'confirmation' not in data:
            key=uid()
            db.execute("DELETE FROM channel_confirmations WHERE tenant_id=? AND expires_at<=?",(tid,clock))
            db.execute("INSERT INTO channel_confirmations VALUES(?,?,?,?,?,?,'preview')",
                       (key,tid,aid,u['id'],fingerprint,clock+120))
            return dict(confirmation=key,location=b['slot'],review=review,public=True,operation=op,message=text)
        key=data['confirmation']
        if not isinstance(key,str) or data['confirm_public'] is not True or not db.execute("""UPDATE channel_confirmations
            SET state='confirmed' WHERE id=? AND tenant_id=? AND account_id=? AND actor_id=? AND digest=?
            AND expires_at>? AND state='preview'""",(key,tid,aid,u['id'],fingerprint,clock)).rowcount:
            raise HTTPException(409,'reconfirm_public_reply')
        usage(db,b,op,key)
        if op!='delete':
            consume_message(db,tid)
        path='/v1/inbox/reviews/'+quote(b['location_ref']+'/reviews/'+review,safe='')+'/reply'
        payload={'accountId':b['external_account']}
        if op!='delete':
            payload['message']=text
        try:
            result=mock_write('DELETE' if op=='delete' else 'POST',path,payload,key)
            known=(result['platform']==CHANNEL and result['status']=='success' and
                   (op=='delete' or result['reply']['text']==text))
        except (KeyError,TypeError,ValueError,httpx.HTTPError):
            known=False
        if known:
            db.execute("""UPDATE channel_reviews SET owner_reply=?,replied_at=?,changed_at=?,source='local',
                       version=version+1"""+where,(text or None,clock if text else None,clock,*scope))
        else:
            db.execute("UPDATE channel_reviews SET uncertain=1,version=version+1,changed_at=?"+where,(clock,*scope))
        audit(db,u,'review.'+op,aid,digest(review),outcome='success' if known else 'unknown')
        return dict(state='accepted' if known else 'unknown',simulation=True)
