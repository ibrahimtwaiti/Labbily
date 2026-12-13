"""Small process-local windows. Never accept URLs, identifiers or exception text."""
from collections import Counter, deque
from functools import wraps
from threading import Lock
from time import perf_counter
from uuid import uuid4

from .db import REQUEST_ID


class Windows:
    def __init__(self):
        self._lock = Lock()
        self._samples = {kind: deque(maxlen=256) for kind in ('api', 'tick')}

    def record(self, kind, started, status, stats):
        outcome = ('unavailable' if status == 503 else 'server_error' if status >= 500 else
                   'rate_limited' if status == 429 else 'client_error' if status >= 400 else 'ok')
        elapsed = round((perf_counter() - started) * 1000, 2)
        with self._lock:
            self._samples[kind].append((elapsed, outcome, stats.get('transactions', 0), stats.get('connections', 0)))

    def snapshot(self):
        with self._lock:
            windows = {kind: list(samples) for kind, samples in self._samples.items()}
        result = {}
        for kind, samples in windows.items():
            elapsed = sorted(s[0] for s in samples)
            n = len(samples)
            result[kind] = {
                'samples': n, 'outcomes': dict(Counter(s[1] for s in samples)),
                'latency_ms': {f'p{p}': elapsed[(n*p-1)//100] if n else None for p in (50, 95, 99)},
                'transactions': sum(s[2] for s in samples), 'new_connections': sum(s[3] for s in samples)
            }
        return result


recent = Windows()


def measured_tick(fn):
    """Keep request correlation inside HTTP ticks and supply it for standalone workers."""
    @wraps(fn)
    def measured(*args, **kwargs):
        from .db import DB_STATS
        identity = REQUEST_ID.set(REQUEST_ID.get() or uuid4().hex)
        parent = DB_STATS.get()
        counts = {}
        token = DB_STATS.set(counts)
        started = perf_counter()
        try:
            result = fn(*args, **kwargs)
        except Exception:
            recent.record('tick', started, 500, counts)
            raise
        else:
            recent.record('tick', started, 200, counts)
            return result
        finally:
            DB_STATS.reset(token)
            REQUEST_ID.reset(identity)
            if parent is not None:
                for key, value in counts.items():
                    parent[key] = parent.get(key, 0) + value
    return measured
