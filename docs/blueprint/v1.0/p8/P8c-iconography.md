# P8c — Iconography
The workspace keeps its original sprite (`labbily/static/labbily/icons/sprite.svg`). It has 62 symbols on a 24px grid, a 1.75 stroke, round caps and joins, and `currentColor`. The audit found it already coherent (P8a), so P8c removes the places that bypassed it and fixes direction. Nothing was redrawn or copied from another product.

## Registry
- `icon(name)` in `ui-components.js` is the only way to draw an interface icon. It returns an `aria-hidden` SVG; the accessible name comes from the control's text or `aria-label`.
- Semantic maps are `workspaceIcons` (navigation), `settingIcons` (settings) and `iconAliases` (names kept for marketing). New screens add a semantic key there rather than naming a symbol inline.
- `studioButton(id, label, secondary, iconName)` takes an optional icon for create actions.

## Replaced text glyphs
| Before | After | Where |
|---|---|---|
| `＋` prefix in create buttons | `icon('plus')` | Tasks "Add task" and empty slots, Workflows "New workflow" and "Add step", Campaigns "New campaign" |
| `×` remove buttons | `icon('close')` | graph builder condition and link chips |
| `←`/`→` appended to links and buttons | `icon('arrow')` | sign-in "Enter workspace", home "View all", profile menu "Visit website" |
| fixed ` → ` in flow notation | `flowArrow()`, which follows `dir` | workflow links, run and test traces, graph edge list |

The website chat widget keeps its own `×`: it runs in a shadow root on customer sites and does not load the workspace sprite.

## Direction rules
- `arrow` is drawn for RTL, pointing to the reading end, and flips in LTR.
- `undo`, `redo` and `quick-reply` are drawn for LTR and flip in RTL.
- Every other symbol is direction-neutral and never mirrors. That includes clocks, checks, media, charts and the search glass.
- Flow notation in text uses `flowArrow()`. `focused-workspace.spec` checks `→` in English and `←` in Arabic; the Arabic check fails against the old fixed arrow.
