"""Service hours and routing. Preserve the V2 error codes and validation order."""
from dataclasses import asdict, dataclass
from datetime import date
import json
import re

from fastapi import HTTPException

from .db import audit, now, transaction
from .service import DEFAULT_SETTINGS, settings


def integer(data, key, lo, hi):
    value = data.get(key)
    if type(value) is not int or not lo <= value <= hi:
        raise HTTPException(422, 'invalid_' + key)
    return value


@dataclass(frozen=True)
class RoutingSettings:
    start_hour: int
    end_hour: int
    sla_minutes: int
    max_active: int
    workdays: list[int]
    holidays: list[str]
    available_agents: list[str]
    sending_paused: bool

    @classmethod
    def parse(cls, data):
        start = integer(data, 'start_hour', 0, 23)
        end = integer(data, 'end_hour', 1, 24)
        sla = integer(data, 'sla_minutes', 1, 1440)
        capacity = integer(data, 'max_active', 1, 200)
        if end <= start:
            raise HTTPException(422, 'invalid_working_hours')
        days = data.get('workdays')
        if not isinstance(days, list) or not days or any(type(d) is not int or not 0 <= d <= 6 for d in days):
            raise HTTPException(422, 'invalid_workdays')
        holidays = data.get('holidays', [])
        if not isinstance(holidays, list) or len(holidays) > 366:
            raise HTTPException(422, 'invalid_holidays')
        for day in holidays:
            if not isinstance(day, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day):
                raise HTTPException(422, 'invalid_holidays')
            try:
                date.fromisoformat(day)
            except ValueError:
                raise HTTPException(422, 'invalid_holidays') from None
        agents = data.get('available_agents', [])
        if not isinstance(agents, list) or len(agents) > 200 or any(not isinstance(a, str) for a in agents):
            raise HTTPException(422, 'invalid_agents')
        return cls(start, end, sla, capacity, days, holidays, agents, data.get('sending_paused') is True)


def save_routing(user, request: RoutingSettings):
    tid = user['tenant_id']
    with transaction() as db:
        # Check distinct IDs together, preserving the original list in the stored contract.
        ids = tuple(dict.fromkeys(request.available_agents))
        if ids:
            slots = ','.join('?' for _ in ids)
            found = db.execute(f'SELECT count(*) FROM users WHERE tenant_id=? AND active=1 AND id IN ({slots})',
                               (tid, *ids)).fetchone()[0]
            if found != len(ids):
                raise HTTPException(422, 'المسؤول غير موجود في الشركة')
        config = {**DEFAULT_SETTINGS, **asdict(request)}
        db.execute('INSERT INTO service_settings VALUES(?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET '
                   'settings=excluded.settings,updated_at=excluded.updated_at', (tid, json.dumps(config), now()))
        audit(db, user, 'service.settings.updated', tid)
        return settings(db, tid)
