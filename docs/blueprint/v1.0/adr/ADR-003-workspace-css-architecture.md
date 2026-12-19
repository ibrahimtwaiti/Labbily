# ADR-003 — Workspace CSS: own stylesheet set, cascade layers, one token source

- **Status:** Accepted for development under the P10 engineering authority (2026-12-05). Implemented in the design workpack (P10.2–3).
- **Evidence:** [P10.1 audit](../P10/ARCHITECTURE-AUDIT.md) F1, F2, legacy UI audit.

## Context
Every page, marketing and workspace alike, loads the same 13 stylesheets from `index.html`. Three of them (`styles.css`, `brand.css`, `marketing.css`) and `index.html` itself belong to the marketing site, which P10 must not edit. They style `button`, `.button`, `.card`, `select`, `dialog` and `input` globally, so the workspace re-styles them in up to five files. Without cascade layers, each fix is a more specific selector: 169 selectors are defined in several files, 756 selectors have four or more compounds, 92 use ids, and decoded CSS per screen grew from 144 KB (pre-P8) to 305 KB, of which `workspace-controls.css` is 174 KB. This is the source of the "old and new component" conflicts the owner reported.

## Options
1. **Keep adding workspace overrides** — zero migration, but the cascade keeps growing and every component carries marketing defaults. Rejected: it is the cause.
2. **Scope everything under a workspace root class** (`.ws …`) — raises specificity further and still downloads marketing CSS.
3. **Own workspace stylesheet set + `@layer`** — the server renders authenticated workspace routes from a variant of the existing template (built in `static_assets.py` at startup, the same way the Arabic template already drops `en.js`) that links only workspace sheets; workspace CSS is ordered by `@layer reset, tokens, base, components, patterns, screens, utilities;`. Marketing pages keep their exact current markup and bytes.

## Decision
Option 3.
- `index.html`, `styles.css`, `brand.css`, `marketing.css` stay untouched; public and auth pages keep loading them.
- Workspace routes get `workspace-*.css` only: base rules the workspace actually uses are moved (not copied blindly) out of its dependence on `styles.css` into a workspace `base` layer, verified by visual and axe evidence.
- Tokens: `labbily/brand-colors.css` and `brand-typography.css` (plus the provider-console `/api/brand.css` override) are the only token sources; literal colours in workspace CSS are replaced by tokens as each component is rebuilt.
- Components own their selectors in the `components` layer at low specificity (single class); screens may only compose, not restyle primitives.
- A test asserts that workspace routes do not link marketing sheets and that marketing pages are byte-identical in markup.

## Consequences
- Easier: predictable cascade (layer order beats specificity), smaller per-screen CSS, components that look the same everywhere, safe deletion of dead rules.
- Harder: a one-time move of shell/base rules with careful visual comparison on 14 screens × ar/en × light/dark × 3 viewports.
- Watch: auth pages (`/login`, `/signup`, …) are in scope but share the public shell; they stay on it until a later decision.

## Migration and rollback
1. Template variant + `@layer` declaration with the current workspace sheets assigned to layers, still including the marketing sheets (no visual change; prove with the visual suite).
2. Remove marketing sheets from the workspace variant; fix every visual diff at its root in the workspace base layer.
3. Fold `product-identity.css`, `workspace.css`, `studio.css`, `workspace-controls.css` into layered component and screen files, deleting overridden rules.
- Measure: decoded CSS per screen (Lighthouse), `arch_metrics.py` CSS block, 168 axe checks, visual suite.
- Rollback: the variant is one switch in `static_assets.py`; reverting the commit restores the shared template. No data involved.
