"""Process-local wakeups, never a source of data or authorization."""
import asyncio
from contextlib import contextmanager
from threading import Lock

_lock = Lock()
_listeners = {}


@contextmanager
def subscribe(tenant, ticket):
    key = (tenant, ticket)
    event = asyncio.Event()
    listener = (asyncio.get_running_loop(), event)
    with _lock:
        _listeners.setdefault(key, set()).add(listener)
    try:
        yield event
    finally:
        with _lock:
            _listeners[key].remove(listener)
            if not _listeners[key]:
                del _listeners[key]


def wake(tenant, ticket):
    with _lock:
        listeners = tuple(_listeners.get((tenant, ticket), ()))
    for loop, event in listeners:
        try:
            loop.call_soon_threadsafe(event.set)
        except RuntimeError:
            # A disconnect can close the event loop after the snapshot.
            if not loop.is_closed():
                raise
