"""The one rule for where P13 channel and follow-up simulation may run.

Simulation runs locally (LABBILY_LOCAL_ONLY=1 outside Vercel) or on the owner-review
Preview of docs/blueprint-v1.0 bound to its synthetic database. Production, the staging
callback deployment and every other Preview are refused. No path here enables a live
provider: every simulated transport stays in-process.
"""
import os

PREVIEW_BRANCH = 'docs/blueprint-v1.0'
PREVIEW_DATABASE = ('labbily_p9_preview', 'labbily_p9_runtime')


def local():
    return os.getenv('LABBILY_LOCAL_ONLY') == '1' and not os.getenv('VERCEL_ENV')


def preview():
    """Owner-review Preview only: branch, explicit flag and the isolated synthetic database must all match."""
    # The review Preview runs with LABBILY_ENV=staging; the separate staging callback deployment is told apart by its database.
    if (os.getenv('VERCEL_ENV') != 'preview' or os.getenv('LABBILY_ENV', 'staging') != 'staging'
            or os.getenv('LABBILY_PREVIEW_SIMULATION') != '1'
            or os.getenv('VERCEL_GIT_COMMIT_REF') != PREVIEW_BRANCH
            or os.getenv('PGHOSTADDR') or os.getenv('PGSERVICE')):
        return False
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    from .db import STAGING_HOSTS
    url = os.getenv('DATABASE_URL') or os.getenv('LABBILY_DATABASE_URL') or ''
    try:
        target = conninfo_to_dict(url) if url else {}
    except (ValueError, psycopg.ProgrammingError):
        return False
    return (target.get('host') in STAGING_HOSTS and not target.keys() & {'hostaddr', 'service'}
            and (target.get('dbname'), target.get('user')) == PREVIEW_DATABASE)


def allowed():
    return local() or preview()
