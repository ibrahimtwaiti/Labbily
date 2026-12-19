---
name: labbily-ui-engineering
description: Build or change Labbily workspace UI and shared components (Signal design system, Shared Components V3, conversation cards, ChannelBadge, custom selects/comboboxes, date & time pickers, dialogs, drawers, popovers, responsive grids). Use this whenever a workspace or provider-console screen, component, layout, overlap/clipping bug, long-text issue, spacing/radius/size inconsistency, or light/dark theme problem is touched, even if the user only says "fix the card" or "the list looks broken".
---
# Labbily UI engineering
Build with `frontend-design`; judge the result with `design-critique` on a screenshot, not on the code.

Where things live (read only the part you change):
- Tokens and theme: `labbily/static/workspace.css` (Signal tokens), `workspace-controls.css` (P8 layers; fold rules here rather than adding new override layers).
- Shared JS components: `labbily/static/ui-components.js` (`icon()`, `field`, `select`, `stateArt`, `empty`), V3 components in `labbily/static/components-v3.js` once present.
- Design rules and visual gate: `docs/blueprint/v1.0/specs/10-visual-transformation.md`, P9-R spec `specs/11-product-refinement.md`.

Rules that prevent the recurring bugs:
- Lay out with CSS grid/flex areas; `min-width:0` on flex/grid children and `minmax(0,1fr)` tracks so long names ellipsize instead of pushing neighbours. Absolute positioning only for small badges pinned to an avatar.
- Never fix overlap by shrinking fonts or hiding information.
- Logical properties only (`margin-inline-start`, `inset-inline-end`) so RTL and LTR both work without a second rule.
- Every component: hover, focus-visible, selected, disabled, loading, empty, error; light and dark; 24px minimum targets.
- Reuse one component per pattern; when you add a V3 component, delete the old markup and CSS it replaces.
- CSP forbids inline `style=""`; set CSS variables through data attributes as the existing hue observer does.
- Do not touch marketing files (list in `docs/blueprint/v1.0/STATE.md`); scope workspace CSS under the workspace root.

Prove it: a Playwright check for no horizontal overflow and no overlapping boxes at 390, 820 and 1440px in ar and en; `playwright-cli` screenshots for a quick look.
