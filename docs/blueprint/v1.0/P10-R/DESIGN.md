# P10-R R1 — workspace design system refresh

**Owner feedback 7:** the workspace felt dated and grey/purple-heavy.

**Direction:** a calm, premium, Arabic-first workspace.

## What the workspace looks like now
- **Surfaces:** cool neutral surfaces with hairline structure.
- **Accent:** one deep-teal accent for action, focus and the current place.
- **AI:** marked in slate blue instead of purple.
- **Shadows:** only on things that float.

**Unchanged:**
- the logo and marketing pages;
- the fonts and type scale (ADR-006);
- the brand-coloured channel badges.

## Tokens
The tokens are in `workspace-controls.css`, Signal block. Light and dark use the same token names.

| Token | Light | Dark | Contrast (AA) |
|---|---|---|---|
| `--text` on `--canvas` | `#172024` / `#f5f7f7` | `#e6ecec` / `#0e1416` | 15.4 / 15.6 |
| `--secondary` on `--panel-alt` | `#55636a` / `#eef2f2` | `#9fadb1` / `#1a2327` | 5.5 / 6.9 |
| `--on-action` on `--action` | `#fff` / `#0b6b63` | `#fff` / `#11786f` | 6.4 / 5.3 |
| `--accent-text` on `--soft` | `#0a5f58` / `#e2f1ee` | `#74d3c6` / `#12302d` | 6.5 / 8.0 |
| `--edge` (control border) on `--panel` | `#7c898f` | `#6c7a80` | 3.6 / 3.9 (≥ 3) |
| `--ai-text` on `--ai-surface` | `#2b4a70` / `#e8eef6` | `#b4cbe8` / `#1b2a3d` | 7.8 / 8.8 |
| `--focus-ring` on `--panel` | `#0b6b63` | `#74d3c6` | 6.4 / 9.7 |

## Shared patterns changed
- **Status chip.**
  - Before, every status used the accent colour.
  - Now the chip is compact: a 20 px pill with a 6 px dot.
  - It is neutral by default. Colour appears only for success, attention or failure, from the semantic tokens.
  - One rule now serves the workspace and dialogs in both themes.
- **Active tabs and filters.** Only the pressed or current tab or filter uses the soft accent, which was already the
  shared pattern.
- **Radii.** The leftover 15–18 px card radii, and the 17 px gradient setup hero, now use `--radius-card`. The
  hero's decorative skew gradient was removed.
- **Fallback colours.** Hard-coded fallbacks to the old blue were removed, and these rules read the tokens directly.
- **Icons.**
  - `icon()` (the sprite) is the one UI icon component.
  - `channelBadge()` is the one brand-mark component.
  - The brand marks are drawn in their brand colours and in fixed sizes: 18, 22 and 28 px.

## Evidence
- Contrast was computed from the token values; see the table above.
- `npm run qa:a11y`: axe WCAG 2.2 AA, 168/168, light and dark, ar and en.
- No test pins a colour value.

## Limit
`workspace-controls.css` (201 KB of P8 layers) was not folded wholesale. Rules move onto the tokens as each R2–R7
screen is rebuilt, and superseded rules are deleted in that screen's workpack.
