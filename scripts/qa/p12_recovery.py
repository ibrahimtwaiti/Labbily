"""Isolated PG17 drill. No caller-supplied URLs, existing databases, cloud or R2."""
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from uuid import uuid4

from scripts import restore_postgres, verify_restore


def main():
    if os.environ.get('LABBILY_LOCAL_ONLY') != '1' or not __debug__:
        raise SystemExit('Requires local-only mode with assertions enabled')
    for key in list(os.environ):
        if key.startswith('PG') or key in ('DATABASE_URL_UNPOOLED', 'LABBILY_DATABASE_URL'):
            os.environ.pop(key)
    os.environ.update(PGHOST='127.0.0.1', PGPORT='55436', PGUSER='agent', PGSSLMODE='disable',
                      LABBILY_ENV='development', LABBILY_DB_REUSE='1')
    name = 'case_p12_restore_' + uuid4().hex[:16]
    source, target = name + '_s', name + '_t'
    url = 'postgresql://agent@127.0.0.1:55436/'
    os.environ.update(DATABASE_URL=url + source, LABBILY_TEST_DATABASE_URL=url + source,
                      LABBILY_RESTORE_TEST_URL=url + target)
    import labbily.main  # Match worker startup before lazy developer and agent imports.
    from labbily import db, service
    from labbily.service_health import queue_health
    from scripts.qa.p12_scale import guard
    guard()
    subprocess.run(['createdb', source], check=True)
    subprocess.run(['createdb', target], check=True)
    db.migrate()
    payloads = []
    for key in ('111', '222'):
        with db.transaction() as conn:
            conn.execute("INSERT INTO tenants(id,name,status,created_at) VALUES(?,?,'active',?)",
                         (key, 'Synthetic ' + key, db.now()))
            conn.execute("""INSERT INTO service_accounts
                (id,tenant_id,channel,provider_id,label,api_version,state,created_at)
                VALUES(?,?,'whatsapp',?,'Fixture','v27.0','verified',?)""", (key, key, key, db.now()))
        value = {'metadata': {'phone_number_id': key}, 'messages': [
            {'id': 'repeat', 'from': '1234', 'timestamp': str(int(time.time())),
             'type': 'text', 'text': {'body': 'Synthetic ' + key}}]}
        payload = {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': value}]}]}
        payloads.append(payload)
        service.persist_events('whatsapp', payload)
        assert queue_health(key)['queues']['inbound']['due'] == 1
    db.release_connection()
    base = ['pg_dump', '--no-owner', '--no-acl']
    with tempfile.TemporaryDirectory() as folder:
        archive = Path(folder) / 'fixture.dump'
        start = time.monotonic()
        subprocess.run(base + ['--format=custom', '--file', str(archive), source], check=True)
        dump_ms = round((time.monotonic()-start)*1000)
        with archive.open('rb') as stream:
            digest = sha256(stream.read()).hexdigest()
        start = time.monotonic()
        assert sha256(archive.read_bytes()).hexdigest() == digest
        restore_postgres.restore(archive, dict(os.environ, PGDATABASE=target))
        restored_ms = round((time.monotonic()-start)*1000)
        verify_restore.main()
        def schema(database):
            # Normalize the random pg_dump safety key only for this in-memory comparison.
            data = subprocess.check_output(base + ['--schema-only', '--restrict-key=P12Fixture', database])
            return sha256(data).hexdigest()
        assert schema(source) == schema(target), 'Schema mismatch'
        verified_ms = round((time.monotonic()-start)*1000)
        try:
            restore_postgres.restore(archive, dict(os.environ, PGDATABASE=target))
        except RuntimeError as exc:
            if 'transaction on empty target' not in str(exc):
                raise
        else:
            raise AssertionError('Occupied target accepted')
        verify_restore.main()
    os.environ.update(DATABASE_URL=url+target, LABBILY_TEST_DATABASE_URL=url+target)
    guard()
    for payload in payloads:
        service.persist_events('whatsapp', payload)
    assert service.process_event() and service.process_event() and not service.process_event()
    with db.transaction() as conn:
        messages = db.rows(conn, 'SELECT tenant_id,body FROM service_messages ORDER BY tenant_id')
        assert messages == [{'tenant_id': k, 'body': 'Synthetic ' + k} for k in ('111', '222')]
    for key in ('111', '222'):
        assert queue_health(key)['queues']['inbound']['pending'] == 0
    print(json.dumps(dict(archive_sha256=digest, dump_ms=dump_ms, restored_ms=restored_ms,
                          verified_ms=verified_ms, pending_restored=2, logical_messages=2)))


if __name__ == '__main__':
    main()
