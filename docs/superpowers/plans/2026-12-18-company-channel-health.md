# Company channel health implementation plan

**Spec:** docs/superpowers/specs/2026-12-18-company-channel-health-design.md

1. `labbily/channel_health.py`: `GET /api/v2/channel-health`, `POST /api/v2/channel-health/{id}/test`; register in main.py.
   Tests `tests/test_channel_health.py`: roles (sales/reader 403), two tenants (admin-b never sees tenant a ids; test on a's
   account from b → 404), status rules (broken, pending, quiet, ok), week series, Zernio included, no body text, test
   message 409 when simulation is off. Regenerate docs/openapi.json.
2. UI in `channel-directory.js` + `channel-health.js`: "My channels" section, cards, test message; CSS `.ch-*` in service.css.
3. Alert bar on home and inbox (admin only, localStorage dismissal by broken-id set); notification click for kind `channel`
   opens `/app/channels?account=<id>` and focuses the card.
4. Playwright `tests/browser/channel-health.spec.cjs` (en/ar, reconnect, test message, alert bar dismissal, notification
   link, axe); run affected specs and qa:a11y. Update STATE.md and P15 records; push.
