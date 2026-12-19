# ADR-006 — Workspace typography and density system

- **Status:** Accepted for development (2026-12-06). Implements P10.2–3 (`P10/MASTER-ORIGINAL.md` lines 327–444) and the first step of ADR-003.
- **Evidence:** `qa-reports/design/` (local, ignored): before/after density metrics from `tools/ai-engineering/design_metrics.cjs`, the before/after screenshots from `scripts/qa/evidence.sh`, test reports. Gate report `qa-reports/ltees/20261206T004930.696763Z-design-gate.json` (candidate `7a9973b`).

## Context
The owner finds headings, cards, fields and sections oversized, and asks for an interface type matching the reference product's (Flovoo) or better, applied to the whole workspace and the provider console, without touching the marketing site. Measured before (1440 px, 12 screens × 2 languages):
- page titles 26 px, section titles 15–19 px, body 12–14 px, topbar 56 px, rail 244 px, card padding 20–23 px;
- 23 distinct literal font sizes in `workspace-controls.css` (290 in the four workspace sheets), up to 11 per screen;
- nine control heights between 24 and 49 px, because buttons inherited the body line-height (13 px × 1.65 + 7 px padding = 37.4 px in Arabic, 36.1 px in English);
- Inter shipped unsubset (345 KB), IBM Plex Sans Arabic as four static weights (≈ 298 KB).

The reference's public design system computes to **Noto Sans Arabic** (Arabic) and **Plus Jakarta Sans** (Latin), weights 400–800. Both are SIL OFL 1.1.

## Decision
1. **Families:** Noto Sans Arabic and Plus Jakarta Sans, self-hosted variable subsets (`labbily/static/labbily/fonts/`, licences beside them): Arabic 166 KB covering every weight, Latin 27 KB (+22 KB Latin Extended, fetched only for those characters through `unicode-range`). Digits and Latin words inside Arabic text use Plus Jakarta Sans, as in the reference.
2. **Surface marker:** `main.shell` marks workspace and sign-in documents with `<html data-surface="workspace">` from the first byte. The fonts are scoped to that attribute, so no marketing page fetches them and no workspace page fetches the old ones (both proved by `tests/browser/workspace-type.spec.cjs` and `tests/test_static_assets.py`). This is the hook ADR-003 needs for a workspace-only stylesheet set.
3. **One type scale:** `--fs-2xs … --fs-3xl` = 11 / 12 / 13 / 14 / 15 / 17 / 20 / 22 px, defined once at the top of `workspace-controls.css`. `tools/ai-engineering/type_scale.py` folded every literal size in the workspace sheets onto it and `--check` fails if a literal size returns. Display numbers ≥ 24 px stay literal. Workspace body base 14 px.
4. **Density:** topbar 48 px, rail 232 px (collapsed 64 px), card padding 16 px, controls 32 px (small) and 36 px (default) on fine pointers with a fixed line-height, so heights no longer depend on font metrics; touch (`pointer: coarse`) keeps 40/44 px targets. Radius: cards 12 px, controls and inputs 8 px, overlays 14 px.
5. **Colour unchanged** in this step: the P9-R palette is owner-approved and contrast-tested, and the brief's complaint is size and density.

## Consequences
- Every text size on a workspace screen comes from the scale (asserted on a real signed-in screen in three engines).
- Fewer font bytes on first visit; one font request per script instead of up to five.
- Rules shared with public pages resolve because the scale lives at `:root`; public selectors are skipped by the fold.
- Visual baselines of the old revision no longer match by design; the gate is the before/after evidence, not a refreshed baseline.

## Measured after (final code `7a9973b`, same fixture, 12 screens × ar/en, `qa-reports/design/final-1440-390.json`)
| 1440 px | Before | After |
|---|---|---|
| Page titles | 17 / 21 / 26 px | 17 / 20 / 22 px |
| Section titles | 13–19 px | 13 / 15 / 17 / 20 px |
| Body text (most frequent size) | 12–14 px, half sizes 12.5 / 13.5 | 12 / 13 / 14 px |
| Distinct font sizes on one screen (max) | 11 | 7 (6 at 390 px) |
| Distinct control heights | 17 values, 24–104 px | 12 values; buttons 24 / 29 / 32 / 36 px |
| Topbar / rail | 56 / 244 px (collapsed 68) | 48 / 232 px (collapsed 64) |
| Card padding | 20 / 23 px | 16 px (20 px on two screens) |
| Horizontal overflow | none | none (also none at 390 px) |

Known residuals, owned by later workpacks (not hidden by this gate):
- Inbox heading is a compact 17 px title and Settings uses 20 px (inbox and navigation workpacks).
- Arabic text inputs measure 36.4 px and some search/segmented controls 42–48 px: their height still comes from line metrics, not `--control-*` (shared components workpack).
- Campaigns and Channels keep 20 px padding on one card type each.

Verification of the frozen candidate `7a9973b` (one run, nothing changed during it): Python 368 OK (28 skipped), Node 3/3, Chromium 145 passed (1 skipped), Firefox 139 (7 skipped), WebKit 134 (12 skipped), axe matrix 168/168 (WCAG 2.2 AA, 12 screens + login × ar/en × light/dark × desktop/mobile). Before/after screenshots: `bash scripts/qa/evidence.sh 4ce1afb`, 140 pairs (ar/en, light/dark, desktop/tablet/mobile; 100 captures passed on each revision).

## Rollback
Revert the commit: fonts, tokens and the surface marker are self-contained; no data or schema change.
