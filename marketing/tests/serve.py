"""Isolated static server for marketing/ QA.

Serves only the marketing/ directory, either at / (default) or under a sub-path
(--base /site/) to prove that every link is relative. Nothing else in the
repository is reachable through it.
"""
import argparse, functools, http.server, os, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

class Handler(http.server.SimpleHTTPRequestHandler):
    base = '/'
    def translate_path(self, path):
        if self.base != '/':
            if not path.startswith(self.base):
                return str(ROOT / '__missing__')
            path = '/' + path[len(self.base):]
        return super().translate_path(path)
    def log_message(self, *args):
        pass

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--port', type=int, default=4173)
    p.add_argument('--base', default='/')
    a = p.parse_args()
    Handler.base = a.base if a.base.endswith('/') else a.base + '/'
    handler = functools.partial(Handler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(('127.0.0.1', a.port), handler) as s:
        s.serve_forever()

if __name__ == '__main__':
    main()
