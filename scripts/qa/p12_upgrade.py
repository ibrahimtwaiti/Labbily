"""Verify the existing report migration and rollback on an empty disposable PostgreSQL database."""
from unittest.mock import patch

import psycopg

from scripts.qa.p12_scale import guard


def main():
    guard()
    from labbily import db
    with psycopg.connect(db.pg_url(), autocommit=True) as conn:
        if conn.execute("SELECT to_regclass('public.schema_migrations')").fetchone()[0]:
            raise SystemExit('Requires an empty case_p12_* database')
        with patch.object(db, 'LATER_MIGRATIONS', db.LATER_MIGRATIONS[:-1]):
            db.migrate()
        conn.execute("INSERT INTO tenants(id,name,created_at) VALUES('a','synthetic','2026-01-01')")
        # Force an error after the migration DDL but before the transaction commits.
        with patch.object(db, 'LATER_MIGRATIONS', (*db.LATER_MIGRATIONS, (999, 'absent-fixture.sql'))):
            try:
                db.migrate()
            except FileNotFoundError as error:
                if not error.filename.endswith('absent-fixture.sql'):
                    raise
            else:
                raise AssertionError('Missing rollback')
        assert conn.execute("SELECT max(version) FROM schema_migrations").fetchone() == (37,)
        assert conn.execute("SELECT to_regclass('public.report_dispatch')").fetchone() == (None,)
        db.migrate()
        db.migrate()
        assert conn.execute("SELECT max(version) FROM schema_migrations").fetchone() == (38,)
        assert conn.execute("SELECT count(*) FROM report_dispatch").fetchone() == (0,)
        assert conn.execute("SELECT name FROM tenants WHERE id='a'").fetchone() == ('synthetic',)


if __name__ == '__main__':
    main()
