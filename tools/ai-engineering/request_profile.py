#!/usr/bin/env python3
"""Per-request database profile of the disposable browser fixture (never production).

Runs scripts/browser_server.py unchanged, wraps the ASGI app, and records for every
HTTP request: database connections opened (each `transaction()` is one connection,
on SQLite here and on PostgreSQL in hosted runs), SQL statements executed and wall
time. One JSON line per request goes to the file named by LTEES_PROFILE_OUT.
Requests to /__mark__/<name> are markers that a driver uses to split a journey.

    LTEES_PROFILE_OUT=/tmp/p.jsonl LABBILY_BROWSER_PORT=0 python tools/ai-engineering/request_profile.py
"""
import contextvars
import json
import os
import runpy
import sqlite3
import sys
import threading
import time
from pathlib import Path

CURRENT = contextvars.ContextVar("ltees_request", default=None)
OUT = Path(os.environ["LTEES_PROFILE_OUT"])
LOCK = threading.Lock()
_connect = sqlite3.connect


def counting_connect(*args, **kwargs):
    conn = _connect(*args, **kwargs)
    stats = CURRENT.get()
    if stats is not None:
        stats["connections"] += 1
        conn.set_trace_callback(lambda _sql: stats.__setitem__("statements", stats["statements"] + 1))
    return conn


sqlite3.connect = counting_connect


def wrap(app):
    async def profiled(scope, receive, send):
        if scope["type"] != "http":
            return await app(scope, receive, send)
        stats = {"connections": 0, "statements": 0}
        token = CURRENT.set(stats)
        started = time.perf_counter()
        status = {}

        async def capture(message):
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
            await send(message)
        try:
            await app(scope, receive, capture)
        finally:
            CURRENT.reset(token)
            row = {"method": scope["method"], "path": scope["path"], "status": status.get("code"),
                   "ms": round((time.perf_counter() - started) * 1000, 1), **stats}
            with LOCK, OUT.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(row) + "\n")
    return profiled


import uvicorn  # noqa: E402

_config_init = uvicorn.Config.__init__


def config_init(self, app, *args, **kwargs):
    _config_init(self, wrap(app), *args, **kwargs)


uvicorn.Config.__init__ = config_init
_run = uvicorn.run
uvicorn.run = lambda app, *a, **k: _run(wrap(app), *a, **k)

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root))
os.chdir(root)
runpy.run_path(str(root / "scripts/browser_server.py"), run_name="__main__")
