"""PYTHONPATH=.:tests. Synthetic-only measurement on a fresh, disposable loopback database."""
import os,time
from statistics import median
from urllib.parse import urlparse

url=urlparse(os.environ['DATABASE_URL'])
if (url.hostname!='127.0.0.1' or url.port!=55436 or not url.path.startswith('/case_')
        or url.query or url.fragment or os.environ.get('LABBILY_ENV')!='development'
        or os.environ.get('LABBILY_TEST_DATABASE_URL')!=url.geturl()
        or os.environ.get('LABBILY_LOCAL_ONLY')!='1' or os.environ.get('DATABASE_URL_UNPOOLED')):
    raise SystemExit('Requires fresh isolated local PostgreSQL test database on port 55436')
import resource,json
from datetime import date,timedelta
from concurrent.futures import ThreadPoolExecutor
from test_p11_reports import Reports
from labbily.db import PgAdapter,transaction
from unittest.mock import patch
import pathlib
dest=pathlib.Path("qa-reports/pg-scale")
dest.mkdir(parents=True,exist_ok=True)
def bench(high,target,aid,t):
    anchor=int(time.time())
    with transaction() as db:
        db.execute("""INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,provider_id,direction,kind,body,status,occurred_at,created_at)
            SELECT 'bulk-'||n,'a',?,?,'bulk-'||n,'in','text','synthetic','received',?-(n%?::int)*86400,?
            FROM generate_series(?::int,?::int) n""",(t['id'],aid,anchor,target//1000,anchor,3001 if target==30000 else 30001,target))
        db.execute("ANALYZE service_messages")
    end=date.fromisoformat(r.summary('lifecycle')['range']['to'])
    period=dict(start=(end-timedelta(days=target//1000-1)).isoformat(),end=end.isoformat())
    def request(name):
        start=time.perf_counter()
        reply=r.read(name,**period) if name!='operations' else r.client.post('/api/v2/dashboard/summary',json={'view':name,**period})
        reply.raise_for_status()
        result=reply.json()
        assert len(result.get('options',result)['accounts'])==1
        if name=='messages':
            assert result['metrics']['inbound']['value']==target
        if name=='operations':
            assert sum(map(sum,result['peak']))==target
        if name=='responses':
            assert result['metrics']['reply_mean']['samples']==0
        if name=='conversations':
            assert result['metrics']['opened']['value']==1
        return round((time.perf_counter()-start)*1000,2)
    original=PgAdapter.execute
    def record(db,sql,args=()):
        if 'FROM service_messages m' in sql and ('WITH ranked' in sql or 'isodow' in sql):
            row=original(db,"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) "+sql,args).fetchone()
            plan=row[0][0]
            (dest/f'{target}-{name}.json').write_text(json.dumps(plan))
            print(name,'ms',plan['Execution Time'],'rows',plan['Plan']['Actual Rows'],'buffers',plan['Plan']['Shared Hit Blocks'],'temp writes',plan['Plan']['Temp Written Blocks'],flush=True)
        return original(db,sql,args)
    for name in ['messages','operations','responses','conversations']:
        with patch.object(PgAdapter,'execute',record):
            request(name)
    for name in ['messages','operations','responses']:
        with ThreadPoolExecutor(max_workers=4) as pool:  # independent HTTP requests, shared signed-in fixture
            samples=sorted(pool.map(request,[name]*20))
        print('concurrency 4',high,target,name,'p50',median(samples),'p95',samples[18],'client peak KiB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,flush=True)

with transaction() as check:
    if check.execute('SELECT 1 FROM tenants LIMIT 1').fetchone():
        raise SystemExit('Requires an empty initialized fixture')
r=Reports()
r.setUp()
try:
    aid,t,*_ = r.incoming(stamp=int(time.time()))
    with transaction() as db:
        db.execute("""INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,provider_id,direction,kind,body,status,occurred_at,created_at)
           SELECT 'measure-'||n,'a',?,?,'measure-'||n,'in','text','synthetic','received',?-(n%30)*86400,?
           FROM generate_series(1,2999) n""",(t['id'],aid,int(time.time()),int(time.time())))
    from labbily.db import now
    for low,high in [(3,30),(31,100)]:
        with transaction() as db:
            for i in range(low,high+1):
                sid=f'tenant{i}'
                db.execute('INSERT INTO tenants(id,name,created_at) VALUES(?,?,?)',(sid,sid,now()))
                db.execute("""INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at)
                           VALUES(?,?,'whatsapp',?,?,'v26.0','verified',?)""",(sid,sid,sid,sid,now()))
                db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,created_at) VALUES(?,?,?,?,?,?)',
                           (sid,sid,sid,sid,sid,now()))
                db.execute('INSERT INTO service_tickets(id,tenant_id,identity_id,created_at,updated_at) VALUES(?,?,?,?,?)',(sid,sid,sid,int(time.time()),int(time.time())))
                db.execute("""INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,provider_id,direction,kind,body,status,occurred_at,created_at)
                    SELECT ?||'-in-'||n,?,?,?,'in-'||n,'in','text','synthetic','received',?-(n%30)*86400,?
                    FROM generate_series(1,3000) n""",(sid,sid,sid,sid,int(time.time()),int(time.time())))
        print('tenants',high,flush=True)
        bench(high,30000 if high==30 else 90000,aid,t)
finally:
    r.tearDown()
