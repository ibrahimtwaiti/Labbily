# P12-C02 · Complete Emoji Picker · 2026-12-13

Follow-up to [P12-C01](../CLOSURE.md) on PR #51. Tested application `a5c2cce033f1d47139c915b2d289c6b91148e556`. This adds no workpack and changes no checkpoint, schema, channel or server code.

## Choice and cost

Compared @emoji-mart/data 1.2.1 (MIT, native set through Emoji 15, 83,155 bytes gzip with CLI gzip) with Emojibase 17.0.0 (MIT) plus Unicode CLDR 48.2.0 Arabic annotations and derived annotations (Unicode-3.0). The latter supplies Arabic labels and keywords alongside English, with Emoji 17 coverage and no runtime package, CDN, external font or framework. Native glyph appearance depends on the device. Old fonts can show separate parts or missing glyphs.

The pinned offline generator in scripts/build-emoji-data.cjs canonicalizes presentation selectors against Unicode 17 RGI. Generation checked 1,923 base entries and 2,030 tone variants, exactly 3,953 unique sequences including components, flags and mixed tones. Both license notices ship in the generated file.

Node gzip sizes before and after against 06c17eb, bytes

| Asset | Before | After |
|---|---:|---:|
| service.js | 24,199 | 23,818 |
| workspace-controls.css | 42,910 | 43,085 |
| emoji-data.js, first open | 0 | 102,061 |
| emoji-picker.js, first open | 0 | 3,504 |

The shell includes two more hashed asset paths. Chromium observed zero picker requests before opening, two on first use and no further requests on reopening within the page. Search renders up to 80 matches initially and appends pages on scroll or keyboard navigation. Recents contain up to 24 validated emoji per tenant and user locally. Search strings and message text do not enter that store.

## Verification

LTEES status and select guided iteration. Local synthetic SQLite fixtures with LABBILY_LOCAL_ONLY=1. Four syntax checks, dictionary coverage, six static asset tests and three design token tests passed. System Chromium passed 15 picker, composer and inbox layout scenarios including the C01 regression in both languages. A touch run at 390×844 passed in Arabic. After paging was added, all three affected Chromium cases passed again including scrolling, keyboard navigation and scoped axe WCAG 2 A/AA and 2.1 AA checks. Automated checks do not establish screen reader usability on every device.

[GitHub checks 49121761352](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49121761352) passed on the application SHA, including Chromium desktop, Firefox tablet, WebKit mobile, accessibility, acceptance and PostgreSQL. [Visual evidence 49121761326](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49121761326) passed on the same SHA.

## Protected Preview

The single-use record at 93c37b6 passed the exact-SHA guard. Deployment `dpl_Fs3Z9sTN8Uxjw5YUFJ93R1HT8VbG` reached READY for that tested application on docs/blueprint-v1.0 with Preview protection enabled. Read-only readiness, inbox shell and both picker assets returned HTTP 200 via the Vercel connector. Shell paths matched local asset hashes. Automatic review blocked a hosted tickets request because it could expose private data, so no hosted ticket access result is claimed. Login, insertion and draft persistence were exercised on local synthetic fixtures.

## Owner walkthrough

In Conversations, open the smiley beside the reply box. Search for السعودية or handshake, use the hand control for two different tones, then insert into selected text. Switch to an internal note, open recents and check the caret, draft and saved replies menu. Review in both directions, especially on a phone.

## Limits and rollback

The [P12 performance and provider limitations](../CLOSURE.md#limits-carried-forward) still apply. Short Responses p95 runs exceeded 500 ms. Live provider authorization, webhooks, delivery, receipts, media and recovery remain unverified. No hosted sign-in or draft writes. Reverting the application commit restores the previous picker while retaining C01. Any subsequent Preview requires its own exact-SHA authorization.
