"""Disposable UI-test server. Never imports or modifies production data."""
import os
import signal
import socket
import tempfile
import uvicorn
from cryptography.fernet import Fernet
os.environ.pop('DATABASE_URL',None)
os.environ.pop('LABBILY_DATABASE_URL',None)
port=int(os.getenv('LABBILY_BROWSER_PORT','8000'))
# The browser suite requests an ephemeral port for each isolated test.
listener = None
if port == 0:
    listener = socket.socket()
    listener.bind(('127.0.0.1', 0))
    port = listener.getsockname()[1]
os.environ.pop('DATABASE_URL_UNPOOLED',None)
with tempfile.TemporaryDirectory(prefix='labbily-browser-') as folder:
    os.environ.update(LABBILY_DB=folder+'/test.sqlite3',LABBILY_ENV='development',LABBILY_ORIGIN='http://127.0.0.1:'+str(port),LABBILY_EMAIL_MODE='local',LABBILY_SETUP_TOKEN='b'*48,LABBILY_SETUP_EXPIRES='4102444800')
    os.environ['LABBILY_TOKEN_ENCRYPTION_KEY']=Fernet.generate_key().decode()
    from labbily.db import initialize,transaction,now
    from labbily.security import hash_password
    from labbily.identity import create_account
    initialize()
    with transaction() as db:
        create_account(db, *('ui-provider',None,'ui@example.test','UI Provider',hash_password('ui-only-long-password'),'provider',now()))
        create_account(db, *('ui-commerce',None,'commerce@example.test','Commerce QA',hash_password('ui-only-long-password'),'provider',now()))
    import labbily.main  # load the app first, as the worker and cron entry points do; lazy imports in event processing rely on it
    from labbily import service
    import time
    with transaction() as db:
        db.execute('INSERT INTO tenants(id,name,status,created_at) VALUES(?,?,?,?)',('ui-service','Service QA','active',now()))
        create_account(db, *('ui-agent','ui-service','service@example.test','Service QA',hash_password('service-test-password'),'admin',now()))
        db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',('ui-whatsapp','ui-service','whatsapp','123456','QA WhatsApp','v27.0','verified',now()))
        create_account(db, *('ui-meta','ui-service','meta@example.test','Meta QA',hash_password('service-test-password'),'admin',now()))
        create_account(db, *('ui-controls','ui-service','controls@example.test','Controls QA',hash_password('service-test-password'),'admin',now()))
    service.persist_events('whatsapp',{'object':'whatsapp_business_account','entry':[{'changes':[{'value':{'metadata':{'phone_number_id':'123456'},'messages':[{'id':'qa-inbound','from':'966500000001','timestamp':str(int(time.time())),'type':'text','text':{'body':'Hello, I need an appointment'}}]}}]}]})
    service.process_event()
    # These routes exist only in this disposable test process, never in labbily.main.
    from labbily.main import app,user,provider
    from labbily.db import one
    from fastapi import Depends,HTTPException
    from labbily import email_verification,privacy
    from labbily.service_oauth import cipher
    import json
    import re
    from pathlib import Path
    from fastapi.responses import HTMLResponse, FileResponse
    from labbily.main import static_assets

    @app.get('/__test__/components', include_in_schema=False)
    def component_gallery():
        scripts = {'appearance.js', 'motion.js', 'en.js', 'i18n.js', 'ui-components.js', 'components.js'}
        template = static_assets.template
        unused_urls = set(static_assets.versioned.values()) - {static_assets.versioned[name] for name in scripts}
        template = re.sub(r'<script src="([^"]+)"[^>]*></script>',
                          lambda match: '' if match[1] in unused_urls else match[0], template)
        # P9-R4: Shared Components V3 is a route chunk in the workspace; the gallery loads it directly.
        components = static_assets.versioned.get('components.js', '/static/components.js')
        template = template.replace('</head>', f'<script src="/__test__/component-gallery.js" defer></script><script src="{components}" defer></script></head>')
        template = template.replace('<main id="main">', '<main id="main" class="app-main wrap">')
        return HTMLResponse(template, headers={'Cache-Control': 'no-store'})

    @app.get('/__test__/component-gallery.js', include_in_schema=False)
    def component_gallery_script():
        return FileResponse(Path(__file__).resolve().parents[1] / 'tests/browser/assets/component-gallery.js',
                            media_type='application/javascript', headers={'Cache-Control': 'no-store'})

    # Put the fixture pages before the application's final HTML catch-all.
    routes = app.router.routes
    fallback = next(index for index, route in enumerate(routes) if getattr(route, 'path', None) == '/{path:path}')
    routes[fallback:fallback] = routes[-2:]
    del routes[-2:]
    @app.post('/api/__test__/verification')
    def test_verification(data:dict,u=Depends(user)):
        provider(u);email_verification.process_email()
        with transaction() as db:
            r=one(db,"SELECT j.ciphertext FROM email_jobs j JOIN users u ON u.id=j.user_id WHERE u.email=? AND j.state='local'",(data['email'],))
        if not r:raise HTTPException(404,'test_email_not_ready')
        return json.loads(cipher().decrypt(r['ciphertext'].encode()))
    @app.post('/api/__test__/campaign-fixture')
    def test_campaign_fixture(u=Depends(user)):
        """Synthetic data for the campaign journey: an approved template and consented contacts on the QA number."""
        from labbily.db import uid
        from labbily.campaign_delivery import process_campaigns
        tid=u['tenant_id']
        import os
        os.environ['LABBILY_CHANNEL_UI-WHATSAPP_TOKEN']='synthetic-test-token'   # sends stay queued: this process runs no outbox worker
        with transaction() as db:
            if not one(db,"SELECT id FROM service_templates WHERE account_id='ui-whatsapp' AND name='spring_offer'"):
                db.execute("INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at) VALUES(?,?,'ui-whatsapp','spring_offer','en','APPROVED',?,?)",
                           (uid(),tid,json.dumps([{'type':'BODY','text':'Hello {{1}}, the spring offer is ready.'}]),int(time.time())))
                for n,(name,consent) in enumerate((('Campaign Amal',1),('Campaign Badr',1),('Campaign NoConsent',0))):
                    contact,identity=uid(),uid()
                    db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,marketing_consent,consent_source,created_at) VALUES(?,?,?,?,'',?,'test',?)",(contact,tid,name,'+96650000099'+str(n),consent,now()))
                    db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)',(identity,tid,'ui-whatsapp','96650000099'+str(n),name,contact,now()))
                    db.execute("INSERT INTO service_consents(id,tenant_id,identity_id,purpose,source,captured_at) VALUES(?,?,?,'template_messages','test',?)",(uid(),tid,identity,int(time.time())))
        return {'ok':True}
    @app.post('/api/__test__/template-fixture')
    def test_template_fixture(u=Depends(user)):
        """P10.8: approved templates in both parameter formats with a header, footer and every button type, and template
        consent for the seeded conversation. Sends stay queued: this process runs no outbox worker."""
        from labbily.db import uid,rows
        import os
        os.environ['LABBILY_CHANNEL_UI-WHATSAPP_TOKEN']='synthetic-test-token'
        tid=u['tenant_id']
        rich=[{'type':'HEADER','format':'TEXT','text':'Order {{order_id}}'},{'type':'BODY','text':'Hi {{customer_name}}, your order {{order_id}} ships on {{ship_day}}.'},
              {'type':'FOOTER','text':'Reply STOP to opt out'},{'type':'BUTTONS','buttons':[{'type':'QUICK_REPLY','text':'Thanks'},
              {'type':'URL','text':'Track order','url':'https://example.com/track/{{1}}'},{'type':'PHONE_NUMBER','text':'Call us','phone_number':'+966500000001'}]}]
        with transaction() as db:
            if not one(db,"SELECT id FROM service_templates WHERE account_id='ui-whatsapp' AND name='order_update'"):
                for name,category,parts in (('order_update','UTILITY',rich),('visit_reminder','UTILITY',[{'type':'BODY','text':'Your visit is on {{1}} at {{2}}.'}]),
                                            ('spring_sale','MARKETING',[{'type':'BODY','text':'The spring sale starts today.'}])):
                    db.execute("INSERT INTO service_templates(id,tenant_id,account_id,name,language,status,components,checked_at,category) VALUES(?,?,'ui-whatsapp',?,'en','APPROVED',?,?,?)",
                               (uid(),tid,name,json.dumps(parts),int(time.time()),category))
                for identity in rows(db,"SELECT id FROM service_identities WHERE tenant_id=? AND account_id='ui-whatsapp'",(tid,)):
                    db.execute("INSERT INTO service_consents(id,tenant_id,identity_id,purpose,source,captured_at) VALUES(?,?,?,'template_messages','test',?)",(uid(),tid,identity['id'],int(time.time())))
        return {'ok':True}
    @app.post('/api/__test__/inbox-fixture')
    def test_inbox_fixture(u=Depends(user)):
        """P9-R2: dense synthetic conversations on every supported channel, long and mixed-language text, all card states."""
        from labbily.db import uid
        tid=u['tenant_id'];t0=int(time.time())
        channels=[('whatsapp','QA WhatsApp'),('instagram','@labbily.qa'),('messenger','Labbily QA Page'),('webchat','Website · labbily.test'),('tiktok','QA TikTok'),('snapchat','QA Snapchat')]
        people=[('عمرو','وعليكم السلام ورحمة الله'),('Mahmoud Fawzee','أرغب في معرفة تفاصيل الباقة'),('Mustafa Mahmoud','هل الخدمة متوفرة حاليًا؟'),('EDUNEX','شكرًا لكم على سرعة الاستجابة'),
                ('عبدالرحمن بن محمد بن عبدالله آل سعود الطويل جدًا','Hello! I would like to know whether you can deliver the order to Jeddah before the weekend, thanks a lot'),
                ('Alexandria International Trading & Logistics Company LLC','مرحبا، أريد تعديل موعد التسليم إلى يوم الخميس القادم من فضلكم مع تأكيد الفاتورة'),
                ('Sara','👍'),('نورة','📎 صورة'),('Customer-with-a-very-long-unbroken-handle-1234567890','ok'),('ليلى','Bonjour, est-ce possible ?'),('Khalid','تمام'),('Huda','I need help')]
        stages=['new','interested','payment','customer','uninterested']
        with transaction() as db:
            if one(db,"SELECT id FROM service_accounts WHERE id='ui-instagram'"):return {'ok':True}
            for ch,label in channels[1:]:
                db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',('ui-'+ch,tid,ch,'p-'+ch,label,'v27.0','verified',now()))
            for n,(name,body) in enumerate(people):
                ch=channels[n%len(channels)][0];acct='ui-'+ch
                contact,identity,ticket=uid(),uid(),uid()
                db.execute("INSERT INTO contacts(id,tenant_id,name,phone,tags,created_at) VALUES(?,?,?,?,'',?)",(contact,tid,name,'+9665010000'+str(10+n),now()))
                db.execute('INSERT INTO contact_profiles(contact_id,stage,revision) VALUES(?,?,1)',(contact,stages[n%len(stages)]))
                db.execute('INSERT INTO service_identities(id,tenant_id,account_id,provider_user_id,name,customer_id,created_at) VALUES(?,?,?,?,?,?,?)',(identity,tid,acct,'fx-'+str(n),name,contact,now()))
                at=t0-n*86400*(1 if n<4 else 9)
                db.execute('INSERT INTO service_tickets(id,tenant_id,identity_id,status,priority,assignee_id,automation_paused,snoozed_until,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
                           (ticket,tid,identity,'new','urgent' if n==5 else 'normal',u['id'] if n%3==1 else None,1 if n in (2,6) else 0,t0+7200 if n==7 else 0,at,at))
                for k in range([1,0,2,0,12,140,1,0,3,0,0,1][n]+1):
                    db.execute("INSERT INTO service_messages(id,tenant_id,ticket_id,account_id,provider_id,direction,body,status,occurred_at,created_at) VALUES(?,?,?,?,?,'in',?,'received',?,?)",(uid(),tid,ticket,acct,'fx-'+uid(),body,at-k,at-k))
        return {'ok':True}
    @app.post('/api/__test__/drain-campaigns')
    def test_drain_campaigns(u=Depends(user)):
        from labbily.campaign_delivery import process_campaigns
        while process_campaigns():pass
        return {'ok':True}
    @app.post('/api/__test__/drain-events')
    def test_drain_events(u=Depends(user)):
        from labbily.service import process_event
        for _ in range(50):
            if not process_event():break
        return {'ok':True}
    @app.post('/api/__test__/drain-deletion')
    def test_deletion(u=Depends(user)):
        provider(u)
        for _ in range(8):privacy.process_deletion()
        return {'ok':True}
    # Uvicorn replays SIGTERM after graceful shutdown. Exit through the context
    # manager so each isolated browser scenario releases its temporary database.
    def finish_fixture(signum, frame):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, finish_fixture)
    if listener is None:
        uvicorn.run(app,host='127.0.0.1',port=port)
    else:
        with listener:
            print(f'BROWSER_FIXTURE_PORT={port}', flush=True)
            uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=port)).run(sockets=[listener])
