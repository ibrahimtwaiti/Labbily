"""SQLite local storage; PostgreSQL storage for serverless deployments."""
from contextvars import ContextVar
import os
from functools import lru_cache
import re
import sqlite3
from contextlib import ExitStack, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock, local
from time import monotonic, time_ns
from uuid import uuid4

ROOT = Path(__file__).resolve().parent.parent
_schema_lock = Lock()
_verified_target = None
_verified_until = 0
SCHEMA_CHECK_SECONDS = 300


class DatabaseSchemaError(RuntimeError):
    pass


def local_pg_url(url):
    if not url:
        return url
    from psycopg.conninfo import conninfo_to_dict
    target = conninfo_to_dict(url)
    if (target.get('host') not in {'127.0.0.1', '::1'} or not target.get('dbname')
            or target.keys() & {'hostaddr', 'service'} or os.getenv('PGHOSTADDR') or os.getenv('PGSERVICE')):
        raise RuntimeError('Local development requires an explicit loopback PostgreSQL database')
    return url


def check_schema(db, target):
    global _verified_target, _verified_until
    with _schema_lock:
        if target == _verified_target and monotonic() < _verified_until:
            return
        from psycopg.errors import UndefinedTable

        try:
            applied = {row['version'] for row in db.execute('SELECT version FROM schema_migrations')}
        except UndefinedTable:
            raise DatabaseSchemaError('The PostgreSQL migration registry is missing') from None
        missing = set(range(1, 51)) - applied
        if missing:
            raise DatabaseSchemaError('Missing required PostgreSQL schema versions. Run the operator migration.')
        _verified_target = target
        _verified_until = monotonic() + SCHEMA_CHECK_SECONDS

def now():
    return datetime.now(timezone.utc).isoformat()

def uid():
    return uuid4().hex

def path():
    return os.environ.get('LABBILY_DB', str(ROOT / ('data/wasla.sqlite3' if (ROOT / 'data/wasla.sqlite3').exists() else 'data/labbily.sqlite3')))

STAGING_HOSTS = frozenset({
    'ep-holy-breeze-b98rfxye.c-7.eu-central-1.aws.neon.tech',
    'ep-holy-breeze-b98rfxye-pooler.c-7.eu-central-1.aws.neon.tech',
})

def pg_url():
    url = os.environ.get('DATABASE_URL') or os.environ.get('LABBILY_DATABASE_URL')
    if not url and (os.getenv('VERCEL_ENV') == 'production' or os.getenv('LABBILY_ENV') == 'staging'):
        raise DatabaseSchemaError('Hosted database configuration is missing')
    if os.environ.get('VERCEL_ENV') == 'preview':
        import psycopg
        from psycopg.conninfo import conninfo_to_dict

        try:
            target = conninfo_to_dict(url) if url else {}
        except (ValueError, psycopg.ProgrammingError):
            target = {}
        pair = (target.get('dbname'), target.get('user'))
        qa_branch = os.getenv('VERCEL_GIT_COMMIT_REF') in {
            'release/modernization-qa', 'release/modernization-infra-integration',
        }
        # P9 owner acceptance preview: its own synthetic database and DML-only role, this branch only.
        acceptance_branch = os.getenv('VERCEL_GIT_COMMIT_REF') == 'docs/blueprint-v1.0'
        approved_pair = (pair == ('wasla_staging', 'labbily_preview_runtime') or
                         (qa_branch and pair == ('labbily_release_qa', 'labbily_release_qa_runtime')) or
                         (acceptance_branch and pair == ('labbily_p9_preview', 'labbily_p9_runtime')))
        if (target.get('host') not in STAGING_HOSTS or not approved_pair
                or target.keys() & {'hostaddr', 'service'} or os.getenv('PGHOSTADDR') or os.getenv('PGSERVICE')):
            raise DatabaseSchemaError('Vercel Preview requires the approved isolated staging database and runtime role')
    if os.getenv("LABBILY_LOCAL_ONLY") == "1" or os.getenv("LABBILY_ENV") == "development":
        return local_pg_url(url)
    return url

def postgres():
    return bool(pg_url())

class PgRow(dict):
    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)

def _pg_row(cursor):
    columns = [column.name for column in (cursor.description or ())]
    def factory(values):
        return PgRow(zip(columns, values))
    return factory

def _pg_sql(sql):
    # SQL is internally authored, never user controlled. Parameters stay bound.
    # psycopg treats literal percent signs as placeholders even for an empty parameter tuple.
    sql = sql.replace('%', '%%').replace('?', '%s')
    sql = re.sub(r'\bIS %s\b', 'IS NOT DISTINCT FROM %s', sql)
    sql = sql.replace('max(last_inbound,%s)', 'GREATEST(last_inbound,%s)')
    return sql

class PgAdapter:
    def __init__(self, connection):
        self.connection = connection
    def execute(self, sql, args=()):
        return self.connection.execute(_pg_sql(sql), args)

# ADR-005: each thread keeps one PostgreSQL connection between transactions (a handshake costs ~10 ms on the
# hosted pooler, a reused connection ~0.2 ms). Every transaction() is still its own BEGIN … COMMIT, and a
# transaction opened while the thread is already inside one gets a separate connection, so commits stay
# independent. The application keeps no session state (no SET, LISTEN, temporary tables or session locks), so a
# connection carries nothing from one request to the next. LABBILY_DB_REUSE=0 restores connect-per-transaction.
IDLE_SECONDS = 60
_held = local()
DB_STATS = ContextVar('labbily_db_stats', default=None)


def _note(key):
    stats = DB_STATS.get()
    if stats is not None:
        stats[key] = stats.get(key, 0) + 1


def _pg_connect(url, **options):
    import psycopg
    _note('connections')
    return psycopg.connect(url, connect_timeout=10, prepare_threshold=None, row_factory=_pg_row, **options)


def release_connection():
    """Close this thread's held connection (tests, shutdown); the next transaction connects again."""
    conn = getattr(_held, 'conn', None)
    _held.conn = None
    if conn is not None:
        conn.close()


@contextmanager
def _reused_transaction(url):
    import psycopg
    stack = ExitStack()
    for attempt in (1, 2):
        conn = getattr(_held, 'conn', None)
        if (conn is None or conn.closed or getattr(_held, 'url', None) != url
                or monotonic() - getattr(_held, 'used', 0) > IDLE_SECONDS):
            release_connection()
            conn = _held.conn = _pg_connect(url, autocommit=True)
            _held.url = url
        try:
            # BEGIN is sent here; a connection the server or pooler dropped fails before any statement ran,
            # so connecting again and retrying once is safe.
            stack.enter_context(conn.transaction())
            break
        except psycopg.OperationalError:
            release_connection()
            if attempt == 2:
                raise
    _held.busy = True
    try:
        with stack:
            yield conn
    finally:
        _held.busy = False
        _held.used = monotonic()
        if conn.broken or conn.info.transaction_status != psycopg.pq.TransactionStatus.IDLE:
            release_connection()


@contextmanager
def transaction():
    url = pg_url()
    _note('transactions')
    if url:
        if os.environ.get('LABBILY_DB_REUSE', '1') != '0' and not getattr(_held, 'busy', False):
            with _reused_transaction(url) as conn:
                db = PgAdapter(conn)
                check_schema(db, url)
                yield db
            return
        with _pg_connect(url) as conn:
            with conn.transaction():
                db = PgAdapter(conn)
                check_schema(db, url)
                yield db
    else:
        _note('connections')
        db = sqlite3.connect(path(), timeout=15)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        try:
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

def migrate():
    # Never migrate automatically inside Vercel requests.
    if os.environ.get("VERCEL_ENV") == "preview":
        raise RuntimeError("Database migrations require an operator environment")
    if not postgres():
        return initialize()
    import psycopg
    direct = os.environ.get('DATABASE_URL_UNPOOLED') or pg_url()
    if os.getenv('LABBILY_LOCAL_ONLY') == '1' or os.getenv('LABBILY_ENV') == 'development':
        local_pg_url(direct)
    with psycopg.connect(direct, connect_timeout=15, prepare_threshold=None) as conn:
        with conn.transaction():
            conn.execute("SELECT pg_advisory_xact_lock(hashtext('wasla-schema-v1'))")
            initialized = conn.execute("SELECT to_regclass('public.schema_migrations')").fetchone()[0]
            if not initialized or conn.execute('SELECT version FROM schema_migrations WHERE version=1').fetchone() is None:
                script = (ROOT / 'migrations/002_postgres.sql').read_text()
                for statement in script.split(';'):
                    if statement.strip():
                        conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=2').fetchone() is None:
                script = (ROOT / 'migrations/003_session_activity.sql').read_text()
                for statement in script.split(';'):
                    if statement.strip():
                        conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=3').fetchone() is None:
                for statement in (ROOT / 'migrations/004_service_v2.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=4').fetchone() is None:
                for statement in (ROOT / 'migrations/005_service_completion.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=5').fetchone() is None:
                for statement in (ROOT / 'migrations/006_provider_console.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=6').fetchone() is None:
                for statement in (ROOT / 'migrations/007_meta_onboarding.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=7').fetchone() is None:
                for statement in (ROOT / 'migrations/008_meta_lifecycle.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=8').fetchone() is None:
                for statement in (ROOT / 'migrations/009_saas_sandbox.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=9').fetchone() is None:
                conn.execute('ALTER TABLE service_accounts DROP CONSTRAINT service_accounts_channel_check')
                conn.execute("ALTER TABLE service_accounts ADD CONSTRAINT service_accounts_channel_check CHECK(channel IN ('whatsapp','instagram','tiktok','snapchat','messenger'))")
                for statement in (ROOT / 'migrations/010_facebook_pages.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=10').fetchone() is None:
                for statement in (ROOT / 'migrations/011_completion.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=11').fetchone() is None:
                for statement in (ROOT / 'migrations/012_agent_studio.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=12').fetchone() is None:
                for statement in (ROOT / 'migrations/013_conversation_workspace.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=13').fetchone() is None:
                for statement in (ROOT / 'migrations/014_agent_jobs.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=14').fetchone() is None:
                for statement in (ROOT / 'migrations/015_agent_retrieval.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=15').fetchone() is None:
                for statement in (ROOT / 'migrations/016_agent_action_approval.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=16').fetchone() is None:
                for statement in (ROOT / 'migrations/017_focused_workspace.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)

            if conn.execute('SELECT version FROM schema_migrations WHERE version=17').fetchone() is None:
                for statement in (ROOT / 'migrations/018_task_calendar.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=18').fetchone() is None:
                for statement in (ROOT / 'migrations/019_workspace_controls.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=19').fetchone() is None:
                for statement in (ROOT / 'migrations/020_onboarding.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=20').fetchone() is None:
                for statement in (ROOT / 'migrations/021_workflow_execution.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=21').fetchone() is None:
                for statement in (ROOT / 'migrations/022_workspace_invitations.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=22').fetchone() is None:
                for statement in (ROOT / 'migrations/023_workspace_foundation.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=23').fetchone() is None:
                _pg_memberships(conn)
            if conn.execute('SELECT version FROM schema_migrations WHERE version=24').fetchone() is None:
                for statement in (ROOT / 'migrations/025_support_tickets.sql').read_text().split(';'):
                    if statement.strip(): conn.execute(statement)
            for version, name in LATER_MIGRATIONS:
                if conn.execute(f'SELECT version FROM schema_migrations WHERE version={version}').fetchone() is None:
                    if version == 30:
                        # CH-08 adds the webchat channel; same constraint swap as messenger at version 9.
                        conn.execute('ALTER TABLE service_accounts DROP CONSTRAINT service_accounts_channel_check')
                        conn.execute("ALTER TABLE service_accounts ADD CONSTRAINT service_accounts_channel_check CHECK(channel IN ('whatsapp','instagram','tiktok','snapchat','messenger','webchat'))")
                    if version == 39:
                        conn.execute('ALTER TABLE service_accounts DROP CONSTRAINT service_accounts_channel_check')
                        conn.execute("ALTER TABLE service_accounts ADD CONSTRAINT service_accounts_channel_check "
                                     "CHECK(channel IN ('whatsapp','instagram','tiktok','snapchat','messenger','webchat','telegram','x','googlebusiness'))")
                    for statement in (ROOT / 'migrations' / name).read_text().split(';'):
                        if statement.strip(): conn.execute(statement)

# Plain migrations after the membership rebuild: (schema version recorded by the file, file name).
# The recorded version is one below the file number, as for every migration since 004.
LATER_MIGRATIONS = ((25, '026_access_and_audit.sql'), (26, '027_inbox_crm.sql'), (27, '028_events_api_keys.sql'), (28, '029_graph_runtime.sql'), (29, '030_campaign_delivery.sql'), (30, '031_webchat.sql'), (31, '032_task_details.sql'), (32, '033_whatsapp_widget.sql'), (33, '034_template_library.sql'), (34, '035_lead_forms.sql'), (35, '036_organization_profile.sql'), (36, '037_organization_phone_country.sql'), (37, '038_calendar_and_profiles.sql'), (38, '039_report_facts.sql'), (39, '040_channel_gateway.sql'), (40, '041_channel_events.sql'), (41, '042_sandbox_sessions.sql'), (42, '043_channel_audience.sql'), (43, '044_provider_usage.sql'), (44, '045_channel_transfer.sql'), (45, '046_smart_followups.sql'), (46, '047_followup_facts.sql'), (47, '048_phone_link.sql'), (48, '049_business_reviews.sql'), (49, '050_plan_catalogue.sql'), (50, '051_subscription_terms.sql'))

USERS_V23 = ("CREATE TABLE users_v23(id TEXT PRIMARY KEY, tenant_id TEXT REFERENCES tenants(id), email TEXT NOT NULL, name TEXT NOT NULL, "
             "password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('provider','admin','supervisor','sales','marketing','services','reader')), "
             "active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, identity_id TEXT REFERENCES identities(id), "
             "CHECK((role='provider' AND tenant_id IS NULL) OR (role!='provider' AND tenant_id IS NOT NULL)));")


def _pg_memberships(conn):
    # Multi-organization membership (ADR-001): email becomes unique per identity, not per user row.
    for (name,) in conn.execute("""SELECT c.conname FROM pg_constraint c JOIN pg_attribute a
            ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey) WHERE c.conrelid='users'::regclass
            AND c.contype='u' AND a.attname='email' AND array_length(c.conkey,1)=1""").fetchall():
        conn.execute(f'ALTER TABLE users DROP CONSTRAINT "{name}"')
    conn.execute('ALTER TABLE users ADD COLUMN identity_id TEXT')
    for statement in (ROOT / 'migrations/024_multi_org_membership.sql').read_text().split(';'):
        if statement.strip(): conn.execute(statement)
    conn.execute('ALTER TABLE users ALTER COLUMN identity_id SET NOT NULL')
    conn.execute('ALTER TABLE users ADD CONSTRAINT users_identity_fk FOREIGN KEY(identity_id) REFERENCES identities(id)')


def _sqlite_memberships(db):
    """SQLite cannot drop a column UNIQUE constraint, so users is rebuilt (foreign keys are off on this connection).

    Ids are copied unchanged, so every reference to users stays valid; the new rows are checked before commit.
    """
    db.executescript('PRAGMA foreign_keys=OFF;BEGIN IMMEDIATE;' + USERS_V23 +
                     'INSERT INTO users_v23(id,tenant_id,email,name,password_hash,role,active,created_at) SELECT id,tenant_id,email,name,password_hash,role,active,created_at FROM users;'
                     'DROP TABLE users;ALTER TABLE users_v23 RENAME TO users;' +
                     (ROOT / 'migrations/024_multi_org_membership.sql').read_text())
    if db.execute('PRAGMA foreign_key_check(users)').fetchone() or db.execute('SELECT 1 FROM users WHERE identity_id IS NULL').fetchone():
        db.execute('ROLLBACK')
        raise RuntimeError('Membership migration check failed; nothing was changed')
    db.execute('COMMIT')


def initialize():
    if postgres():
        with transaction():
            pass
        return
    Path(path()).parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path()) as db:
        db.execute('PRAGMA journal_mode=WAL')
        exists = db.execute("SELECT 1 FROM sqlite_master WHERE name='schema_migrations'").fetchone()
        if not exists:
            db.executescript((ROOT / 'migrations/001_initial.sql').read_text())
        # Safe upgrade of existing local SQLite development databases.
        db.execute("CREATE TABLE IF NOT EXISTS session_activity(token_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE, issued_at BIGINT NOT NULL,last_seen_at BIGINT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS retention_holds(entity_type TEXT NOT NULL,entity_id TEXT NOT NULL,reason TEXT NOT NULL,held_until TEXT,created_at TEXT NOT NULL,PRIMARY KEY(entity_type,entity_id))")
        db.execute("INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES(2,?)", (now(),))
        if not db.execute("SELECT version FROM schema_migrations WHERE version=3").fetchone():
            db.executescript((ROOT / "migrations/004_service_v2.sql").read_text())
        if not db.execute("SELECT version FROM schema_migrations WHERE version=4").fetchone():
            db.executescript((ROOT / "migrations/005_service_completion.sql").read_text())
        if not db.execute("SELECT version FROM schema_migrations WHERE version=5").fetchone():
            db.executescript((ROOT / "migrations/006_provider_console.sql").read_text())
        if not db.execute("SELECT version FROM schema_migrations WHERE version=6").fetchone():
            db.executescript((ROOT / "migrations/007_meta_onboarding.sql").read_text())
        if not db.execute("SELECT version FROM schema_migrations WHERE version=7").fetchone():
            db.executescript((ROOT / "migrations/008_meta_lifecycle.sql").read_text())
        if not db.execute("SELECT version FROM schema_migrations WHERE version=8").fetchone():
            db.executescript((ROOT / "migrations/009_saas_sandbox.sql").read_text())
        db.commit()
        if not db.execute("SELECT version FROM schema_migrations WHERE version=9").fetchone():
            # SQLite requires rebuilding a CHECK constraint. Foreign keys are off on
            # this migration-only connection; parent name and all keys are preserved.
            ddl=db.execute("SELECT sql FROM sqlite_master WHERE name='service_accounts'").fetchone()[0]
            ddl=ddl.replace('CREATE TABLE service_accounts(', 'CREATE TABLE service_accounts_new(').replace("'tiktok','snapchat'", "'tiktok','snapchat','messenger'")
            try:
                db.execute('BEGIN IMMEDIATE')
                db.execute(ddl)
                db.execute('INSERT INTO service_accounts_new SELECT * FROM service_accounts')
                db.execute('DROP TABLE service_accounts')
                db.execute('ALTER TABLE service_accounts_new RENAME TO service_accounts')
                for statement in (ROOT / 'migrations/010_facebook_pages.sql').read_text().split(';'):
                    if statement.strip():db.execute(statement)
                if db.execute('PRAGMA foreign_key_check').fetchone():raise RuntimeError('Foreign key validation failed')
                db.commit()
            except Exception:
                db.rollback()
                raise
        if not db.execute("SELECT version FROM schema_migrations WHERE version=10").fetchone():
            db.executescript('BEGIN IMMEDIATE;'+(ROOT / 'migrations/011_completion.sql').read_text()+'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=11').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/012_agent_studio.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=12').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/013_conversation_workspace.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=13').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/014_agent_jobs.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=14').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/015_agent_retrieval.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=15').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/016_agent_action_approval.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=16').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/017_focused_workspace.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=17').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/018_task_calendar.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=18').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/019_workspace_controls.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=19').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/020_onboarding.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=20').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/021_workflow_execution.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=21').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/022_workspace_invitations.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=22').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/023_workspace_foundation.sql').read_text() + 'COMMIT;')
        if not db.execute('SELECT version FROM schema_migrations WHERE version=23').fetchone():
            _sqlite_memberships(db)
        if not db.execute('SELECT version FROM schema_migrations WHERE version=24').fetchone():
            db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations/025_support_tickets.sql').read_text() + 'COMMIT;')
        for version, name in LATER_MIGRATIONS:
            if not db.execute('SELECT version FROM schema_migrations WHERE version=?', (version,)).fetchone():
                if version in (30, 39):
                    _sqlite_extend_channels(db, (ROOT / 'migrations' / name).read_text(), version)
                    continue
                db.executescript('BEGIN IMMEDIATE;' + (ROOT / 'migrations' / name).read_text() + 'COMMIT;')


def _sqlite_extend_channels(db, script, version):
    """SQLite rebuilds service_accounts to widen its channel CHECK and apply the migration in the same transaction.
    Foreign keys must be off, or dropping the old table would cascade to every child row."""
    previous = db.execute('PRAGMA foreign_keys').fetchone()[0]
    db.execute('PRAGMA foreign_keys=OFF')
    if db.execute('PRAGMA foreign_keys').fetchone()[0]:
        raise RuntimeError('foreign_keys_must_be_off_for_rebuild')
    ddl = db.execute("SELECT sql FROM sqlite_master WHERE name='service_accounts'").fetchone()[0]
    old, expanded = ("'snapchat','messenger'", "'snapchat','messenger','webchat'") if version == 30 else (
        "'messenger','webchat'", "'messenger','webchat','telegram','x','googlebusiness'")
    dependents = db.execute("SELECT sql FROM sqlite_master WHERE tbl_name='service_accounts' "
                            "AND type IN ('index','trigger') AND sql IS NOT NULL").fetchall()
    if expanded not in ddl:
        # A table renamed earlier is stored with a quoted name: CREATE TABLE "service_accounts"(
        ddl, renamed = re.subn(r'^CREATE TABLE "?service_accounts"?\s*\(', 'CREATE TABLE service_accounts_new(', ddl)
        ddl = ddl.replace(old, expanded)
        if renamed != 1 or expanded not in ddl:
            raise RuntimeError('unexpected_service_accounts_definition')
    try:
        db.execute('BEGIN IMMEDIATE')
        if 'service_accounts_new' in ddl:
            db.execute(ddl)
            db.execute('INSERT INTO service_accounts_new SELECT * FROM service_accounts')
            db.execute('DROP TABLE service_accounts')
            db.execute('ALTER TABLE service_accounts_new RENAME TO service_accounts')
            for (definition,) in dependents:
                db.execute(definition)
        for statement in script.split(';'):
            if statement.strip():
                db.execute(statement)
        if db.execute('PRAGMA foreign_key_check').fetchone():
            raise RuntimeError('Foreign key validation failed')
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.execute('PRAGMA foreign_keys=%s' % ('ON' if previous else 'OFF'))

# WS-09: one id per HTTP request, set by the middleware, ties audit entries to the request that wrote them.
REQUEST_ID = ContextVar('labbily_request_id', default='')


def audit(db, user, action, entity, detail='', outcome='success'):
    # WS-13: changes a provider makes inside a workspace are labelled in that workspace's log.
    if user.get('provider_delegated'):
        detail = ('provider_delegated ' + detail).strip()
    if user.get('api_key_id'):
        detail = ('api_key:' + user['api_key_id'] + ' ' + detail).strip()
    db.execute('INSERT INTO audit(id,tenant_id,actor_id,action,entity_id,detail,created_at,outcome,correlation_id) VALUES(?,?,?,?,?,?,?,?,?)',
               (uid(), user['tenant_id'], user['id'], action, entity, detail, now(), outcome, REQUEST_ID.get()))

def one(db, sql, args=()):
    row = db.execute(sql, args).fetchone()
    return dict(row) if row else None

def rows(db, sql, args=()):
    return [dict(r) for r in db.execute(sql, args).fetchall()]

_message_clock = 0
_message_lock = Lock()

def message_id():
    """A message id that sorts in creation order: 16 hex digits of nanoseconds, then 16 random ones.

    Messages are ordered by (created_at, id) and created_at has one-second resolution, so a random id put
    same-second messages in random order. Same shape as uid() (32 hex), so every id check still holds.
    """
    global _message_clock
    with _message_lock:
        _message_clock = max(time_ns(), _message_clock + 1)
        stamp = _message_clock
    return f'{stamp:016x}' + uuid4().hex[:16]


@lru_cache(maxsize=1)
def _zones():
    from zoneinfo import available_timezones
    return frozenset(available_timezones())


def valid_zone(zone):
    """An IANA zone name the server's tz database knows (the list is read once per process)."""
    return isinstance(zone, str) and zone in _zones()


def tenant_zone(db, tenant_id):
    """P10.7: the organization's IANA timezone, the one source for wall-clock time on the server and in the browser."""
    row = one(db, 'SELECT timezone FROM tenants WHERE id=?', (tenant_id,))
    zone = (row or {}).get('timezone')
    return zone if valid_zone(zone) else 'Asia/Riyadh'
