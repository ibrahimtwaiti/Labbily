"""Tenant reports. The client selects a view, never a tenant, query or SQL ordering."""
import csv
import io
import time
from typing import Literal

from fastapi import Depends, HTTPException
from fastapi.responses import Response
from pydantic import Field

from .agent_api import Input
from .db import audit, transaction
from .main import user
from .report_facts import archive_contact
from .report_metrics import FailureRows, Report
from .report_reader import REPORTS, Snapshot, registry
from .security import permit
from .service_api import get, router


class Filters(Input):
    start: str = Field('', max_length=10)
    end: str = Field('', max_length=10)
    channel_type: str = Field('',max_length=40)
    channel_id: str = Field('',max_length=120)
    user_id: str = Field('',max_length=120)
    source: str = Field('',max_length=64)
    campaign_name: str = Field('',max_length=100)
    sent_by: str = Field('',max_length=120)
    grouping: Literal['day','week','month'] = 'day'


class Page(Filters):
    page: int = Field(1,ge=1,le=2000)
    page_size: Literal[10,20,30,50] = 10
    sort: str = Field('',max_length=40)
    descending: bool = False


class Archive(Input):
    archived: bool


@router.put('/api/v2/crm/contacts/{ident}/archive')
def archive(ident: str, data: Archive, u=Depends(user)):
    permit(u,'crm')
    permit(u,'reports')
    with transaction() as db:
        get(db,'contacts',ident,u,True)
        if archive_contact(db,u['tenant_id'],ident,data.archived,u['id']):
            audit(db,u,'contact.archived' if data.archived else 'contact.restored',ident)
    return {'archived':data.archived}


@router.get('/api/v2/analytics/options')
def options(u=Depends(user)):
    permit(u,'reports')
    with transaction() as db:
        return registry(db,u)


def generate(db,u,report,data):
    permit(u,'reports')
    if report not in REPORTS:
        raise HTTPException(404,'report_unavailable')
    if (data.campaign_name or data.sent_by) and report!='campaigns' or (
            data.user_id and report=='campaigns') or (data.source and report not in ('lifecycle','conversations','responses')):
        raise HTTPException(422,'incompatible_report_filters')
    snap = Snapshot(db,u,data.model_dump())
    result = Report(snap)
    getattr(result,report)()
    if snap.start < snap.since:
        result.reasons.append('incomplete_history')
    return result


def paginate(items, page=1, size=10, sort='', descending=False):
    if isinstance(items,FailureRows):
        return dict(rows=items.fetch((page-1)*size,size,sort,descending),page=page,page_size=size,
                    total=len(items),sort=sort,descending=descending)
    if sort:
        if not items or sort not in items[0]:
            raise HTTPException(422,'invalid_report_sort')
        items = sorted(items,key=lambda row:(row[sort] is None,row[sort]),reverse=descending)
    start = (page-1)*size
    return dict(rows=items[start:start+size],page=page,page_size=size,total=len(items),sort=sort,descending=descending)


@router.post('/api/v2/analytics/{report}/summary')
def summary(report: str, data: Filters, u=Depends(user)):
    with transaction() as db:
        result = generate(db,u,report,data)
        s = result.s
        return dict(report_id=report, metric_version=1, as_of=int(time.time()),timezone=s.zone,options=s.options,
                    normalized_filters=s.filters,range={'start':s.start,'end':s.end,'from':s.day(s.start),'to':s.day(s.end-1)},
                    comparison_range={'start':s.previous,'end':s.start},
                    coverage={'start':s.since,'status':'partial' if result.reasons else 'observed',
                              'reasons':sorted(set(result.reasons))},metrics=result.metrics,series=result.series,
                    groups=result.groups,tables={key:paginate(value) for key,value in result.tables.items()})


def table_items(db,u,report,table,data):
    tables = generate(db,u,report,data).tables
    if table not in tables:
        raise HTTPException(404,'report_table_unavailable')
    return tables[table]


@router.post('/api/v2/analytics/{report}/tables/{table}')
def details(report: str, table: str, data: Page, u=Depends(user)):
    with transaction() as db:
        items = table_items(db,u,report,table,data)
        return {**paginate(items,data.page,data.page_size,data.sort,data.descending),'as_of':int(time.time())}


def safe_cell(value):
    if value is None:
        return ''
    if isinstance(value,str) and (value.lstrip().startswith(('=','+','-','@')) or value.startswith(('\r','\n','\t'))):
        return "'" + value
    return value


@router.post('/api/v2/analytics/{report}/export/{table}')
def export(report: str, table: str, data: Filters, u=Depends(user)):
    permit(u,'export')
    with transaction() as db:
        items = table_items(db,u,report,table,data)
        if not items or len(items)>5000:
            raise HTTPException(422,'report_export_empty_or_too_large')
        if isinstance(items,FailureRows):
            items=list(items)
            if not items:
                raise HTTPException(422,'report_export_empty_or_too_large')
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(items[0].keys())
        for row in items:
            writer.writerow([safe_cell(v) for v in row.values()])
        audit(db,u,'report.export',report,table+' '+str(len(items)))
    return Response('\ufeff'+output.getvalue(),media_type='text/csv',
                    headers={'Content-Disposition':f'attachment; filename="{report}-{table}.csv"',
                             'Cache-Control':'private, no-store'})
