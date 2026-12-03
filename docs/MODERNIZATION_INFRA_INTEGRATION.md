# Modernization + infrastructure integration

Candidate joins PR #46 (036f3ee) and main (abe1b7b, including #47 and #48). Both are Git parents. All modernization-only files and all infrastructure-only files are retained. Three overlapping files were reconciled: db.py, main.py and docs/openapi.json. Schema checks now require versions 1–20, SQLite and PostgreSQL migrations 19–20 are restored, on-demand preview and local-only policies stay intact. The existing exact staging allowlist additionally permits the dedicated labbily_release_qa / labbily_release_qa_runtime pair only on the two named modernization branches, at the existing staging endpoint. New tests exercise the restrictions. No production database or schedule has been changed.

## Release gates

- Require fresh acceptance, PostgreSQL and full browser CI on this candidate. The previous #46 Firefox tablet stream reconnect test failed; do not skip or weaken it. Investigate and fix if reproduced.
- Verify existing protected QA database schema 20 and limited runtime role; bind only the integration preview branch, keep worker disabled and verify liveness/readiness, synthetic tenant/provider sessions and isolation. Do not use production secrets or send live messages.
- Before production rollout, confirm current production schema and fresh verified backup, rehearse additive 19/20 migration on isolated data and verify old/new app compatibility including queued jobs and positional inserts. Apply only reviewed, transactional, production-targeted migrations after these gates. No data deletion, scheduler disablement, or production secret changes. Do not merge or deploy before gates pass. Keep the existing production release until then.
- Rollback: previous compatible application release, no down-migrations or destructive rollback. Keep scheduler and data intact. Check queue lag and health after deployment; measure cost separately.
