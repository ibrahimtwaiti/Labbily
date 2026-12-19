---
name: labbily-rtl-localization
description: Arabic-first localization and bidirectional layout for Labbily. Use whenever UI text, error/success messages, node names, dates, times, time zones, number formats, icon direction or RTL/LTR layout are added or changed, or when English text shows up inside the Arabic UI (e.g. "Connection interrupted"), even for a one-line copy change.
---
# Labbily RTL & localization
- Arabic is the source language. Two mechanisms exist, use the one the file already uses: `tr()`/`tMarkup()` with the dictionary `labbily/static/en.js` (key = Arabic string; `node scripts/i18n/check.cjs` checks app.js and brand.js), or inline pairs `sv('عربي','English')` (`labbily/static/i18n.js`). Grep a changed screen for bare English or Arabic literals that bypass both.
- Never bake words into SVG or images; text sits beside the art and is translated.
- Server errors reach users only through mapped, translated messages (`ui-components.js` error helpers); never render raw API codes or English exception text.
- Customer names and messages in another script: wrap with `dir="auto"` (or `<bdi>`) so an English name inside Arabic UI does not reorder punctuation.
- Dates: Gregorian calendar, `Intl.DateTimeFormat(locale,{timeZone: org timezone})`; times in 12-hour with ص/م (ar) and AM/PM (en). Store UTC ISO; convert at the edge using the organization timezone from the session/organization settings, not the browser's.
- Layout: logical CSS properties; directional icons (arrows, chevrons, send) flip in RTL via `[dir=rtl]` transform; brand/channel icons never flip.
- Internal ids (node types, statuses, channel keys) stay English in data; map them to labels in one registry.
- Use `ux-copy` for wording of alerts, empty states and buttons.
Test both `ar` and `en` in Playwright for every changed screen.
