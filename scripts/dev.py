"""Local development launcher; accepts conventional preview runner arguments."""
import argparse
import os
import runpy
import uvicorn

parser=argparse.ArgumentParser()
parser.add_argument('--host',default='127.0.0.1')
parser.add_argument('--port',type=int,default=8000)
parser.add_argument('--strictPort',action='store_true')
parser.add_argument('--fixtures',action='store_true',help='Use an isolated temporary workspace with synthetic browser data')
args=parser.parse_args()
os.environ['LABBILY_LOCAL_ONLY'] = '1'
# The fixture runner binds loopback and discards inherited database settings.
if args.fixtures:
    if args.host != '127.0.0.1':
        parser.error('Fixtures require --host 127.0.0.1')
    os.environ['LABBILY_BROWSER_PORT'] = str(args.port)
    runpy.run_module('scripts.browser_server',run_name='__main__')
    raise SystemExit()
# Explicit local configuration only; never infer trusted origins from request headers.
if os.path.exists('.preview-origin') and os.environ.get('LABBILY_ENV','development')=='development':
    with open('.preview-origin') as source: os.environ['LABBILY_ORIGIN']=source.read().strip()
uvicorn.run('labbily.main:app',host=args.host,port=args.port)
