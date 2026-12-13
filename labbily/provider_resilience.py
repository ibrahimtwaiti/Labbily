"""Bounded, per-process failure isolation for messaging adapters. Never retries an operation."""
from collections import OrderedDict
from dataclasses import dataclass
from email.utils import parsedate_to_datetime
from math import ceil
from threading import Lock
import time

import httpx


def retry_after(value, default=60):
    """Support delta seconds and HTTP dates. Limit a single deferral to one day."""
    try:
        seconds = int(value)
    except (ValueError, TypeError):
        try:
            stamp = parsedate_to_datetime(value)
            if stamp.tzinfo is None:
                return default
            seconds = ceil(stamp.timestamp() - time.time())
        except (ValueError, TypeError, OverflowError, OSError):
            return default
    return min(86400, max(1, seconds))


class Deferred(Exception):
    """The adapter was never called. Do not count this as a delivery attempt."""

    def __init__(self, seconds):
        self.seconds = seconds
        super().__init__('provider_temporarily_unavailable')


@dataclass
class _State:
    failures: int = 0
    until: float = 0


class ProviderCircuit:
    """Closed until three consecutive transient failures. Admit one probe after cooldown."""

    def __init__(self, capacity=1024, clock=time.monotonic):
        self._clock = clock
        self._capacity = capacity
        self._lock = Lock()
        self._states = OrderedDict()

    def _admit(self, key):
        with self._lock:
            now = self._clock()
            state = self._states.get(key)
            if state is None:
                state = self._states[key] = _State()
                if len(self._states) > self._capacity:
                    self._states.popitem(last=False)
            self._states.move_to_end(key)
            if state.until > now:
                raise Deferred(ceil(state.until - now))
            if state.until:
                # A new generation fences both late pre-outage responses and
                # a hung half-open probe. No lock held during provider I/O.
                state = self._states[key] = _State(state.failures, now + 60)
            return state

    def _finish(self, key, state, failed, delay):
        with self._lock:
            if self._states.get(key) is not state:
                return
            if not failed:
                state.failures = 0
                state.until = 0
                return
            state.failures += 1
            if state.failures >= 3:
                self._states[key] = _State(state.failures, self._clock() + max(30, delay))

    def call(self, account, operation):
        key = (account['tenant_id'], account['channel'], account['id'])
        state = self._admit(key)
        failed, delay = False, 0
        try:
            result = operation()
            failed = result.status_code == 429 or result.status_code >= 500
            if failed:
                delay = retry_after(result.headers.get('Retry-After'), 30)
            return result
        except httpx.TransportError:
            failed = True
            raise
        finally:
            self._finish(key, state, failed, delay)
