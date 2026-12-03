"""Disposable UI-test server. Never imports or modifies production data."""
import os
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
    initialize()
    with transaction() as db:
        db.execute('INSERT INTO users VALUES(?,NULL,?,?,?,?,1,?)',('ui-provider','ui@example.test','UI Provider',hash_password('ui-only-long-password'),'provider',now()))
        db.execute('INSERT INTO users VALUES(?,NULL,?,?,?,?,1,?)',('ui-commerce','commerce@example.test','Commerce QA',hash_password('ui-only-long-password'),'provider',now()))
    from labbily import service
    import time
    with transaction() as db:
        db.execute('INSERT INTO tenants(id,name,status,created_at) VALUES(?,?,?,?)',('ui-service','Service QA','active',now()))
        db.execute('INSERT INTO users VALUES(?,?,?,?,?,?,1,?)',('ui-agent','ui-service','service@example.test','Service QA',hash_password('service-test-password'),'admin',now()))
        db.execute('INSERT INTO service_accounts(id,tenant_id,channel,provider_id,label,api_version,state,created_at) VALUES(?,?,?,?,?,?,?,?)',('ui-whatsapp','ui-service','whatsapp','123456','QA WhatsApp','v27.0','verified',now()))
        db.execute('INSERT INTO users VALUES(?,?,?,?,?,?,1,?)',('ui-meta','ui-service','meta@example.test','Meta QA',hash_password('service-test-password'),'admin',now()))
        db.execute('INSERT INTO users VALUES(?,?,?,?,?,?,1,?)',('ui-controls','ui-service','controls@example.test','Controls QA',hash_password('service-test-password'),'admin',now()))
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
        scripts = {'appearance.js', 'motion.js', 'en.js', 'i18n.js', 'ui-components.js'}
        template = static_assets.template
        unused_urls = set(static_assets.versioned.values()) - {static_assets.versioned[name] for name in scripts}
        template = re.sub(r'<script src="([^"]+)"[^>]*></script>',
                          lambda match: '' if match[1] in unused_urls else match[0], template)
        template = template.replace('</head>', '<script src="/__test__/component-gallery.js" defer></script></head>')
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
    @app.post('/api/__test__/drain-deletion')
    def test_deletion(u=Depends(user)):
        provider(u)
        for _ in range(8):privacy.process_deletion()
        return {'ok':True}
    if listener is None:
        uvicorn.run(app,host='127.0.0.1',port=port)
    else:
        with listener:
            print(f'BROWSER_FIXTURE_PORT={port}', flush=True)
            uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=port)).run(sockets=[listener])
