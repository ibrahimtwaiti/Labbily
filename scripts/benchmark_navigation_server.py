"""Instrument the repository's disposable browser fixture on loopback only."""
import resource
import runpy
import sqlite3
from pathlib import Path
import sys
import threading

import uvicorn

# The caller runs this helper with cwd at the revision under test.
sys.path.insert(0, str(Path.cwd()))
query_count = 0
lock = threading.Lock()
connect = sqlite3.connect
run = uvicorn.run


def count_statement(sql):
    global query_count
    if sql.lstrip().upper().startswith(('SELECT', 'UPDATE', 'INSERT', 'DELETE', 'WITH')):
        with lock:
            query_count += 1


def tracked_connect(*args, **kwargs):
    connection = connect(*args, **kwargs)
    connection.set_trace_callback(count_statement)
    return connection


def instrument(app, *, host, **kwargs):
    if host != '127.0.0.1':
        raise RuntimeError('Synthetic benchmark must bind to loopback')

    @app.get('/__bench__/counters', include_in_schema=False)
    def counters():
        usage = resource.getrusage(resource.RUSAGE_SELF)
        return {'sql': query_count, 'cpu_ms': (usage.ru_utime + usage.ru_stime) * 1000,
                'peak_rss_kib': usage.ru_maxrss}

    # The production router ends with a wildcard HTML shell. Put the fixture endpoint first.
    app.router.routes.insert(0, app.router.routes.pop())
    run(app, host=host, access_log=False, **kwargs)


if __name__ == '__main__':
    sqlite3.connect = tracked_connect
    uvicorn.run = instrument
    runpy.run_module('scripts.browser_server', run_name='__main__')
