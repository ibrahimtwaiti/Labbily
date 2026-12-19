# P8a — Visual audit and creative direction
Baseline: `423c91d` (pre-P8). Evidence: 168 screenshots (`npm run qa:visual:baseline -- 423c91d`; 14 screens × ar/en × light/dark × desktop 1440, tablet 820 and Pixel 7), the axe run and the Lighthouse table in `docs/development/AI-TOOLCHAIN.md`. Screenshots stay out of Git.

## Audit findings
| # | Finding | Where | Pack |
|---|---|---|---|
| A1 | Notification bell invisible in light mode: `.app-top` took the dark-theme `--night-text` colour | topbar, every screen | P8b (fixed) |
| A2 | Buttons use a raised "lift" gradient and shadow that reads dated next to flat fields | every screen | P8b (fixed) |
| A3 | Control heights and field fills vary (36–44px; grey, white and tinted fills) | forms, filters | P8b (fixed: 40px, panel fill, `--edge` border) |
| A4 | Cards, tiles and sheets each carry their own shadow and radius; nested cards double borders | home, settings, agents | P8b (fixed: hairline surfaces, shadow only on floating layers) |
| A5 | Generic blue accent; the brand's lime is unused inside the workspace | global | P8b (fixed: ink-navy rail plus lime location signal) |
| A6 | Inbox header is cramped: "New conversation" wraps or clips, "V1 archive" floats, filters stack | inbox, desktop and tablet | P8e |
| A7 | Too many equal-weight header actions | contacts, workflows | P8f / P8g |
| A8 | Rail is icon-only without a clear current-location marker | shell | P8b (marker), P8d (labels, collapse) |
| A9 | Empty-state art is glossy 3D, unlike the line icon set | empty states | P8k |
| A10 | axe serious: `target-size` on the sign-in reset link; `scrollable-region-focusable` on table scrollers | `/login`, campaigns, workflows | fixed in P8b (planned for P8l) |
| A11 | The sign-in page lives in the public shell and keeps the marketing theme | `/login` | out of V2 scope; only the accessibility fix applies |

The icon sprite (62 symbols, 24px grid, 1.75 stroke, round caps, `currentColor`) is already one coherent original outline set. P8c therefore covers gaps, mapping and RTL rules, not a redraw.

## Direction: "Signal"
A workspace for teams answering customers all day. It should feel calm and legible for hours, with one clear mark of where you are.

- **Canvas and surfaces.** Paper-cool canvas `#f5f6fa`, white panels, hairline `#e2e6ee` structure. Surfaces are flat. Shadows are reserved for layers that float: menus, dialogs, toasts.
- **Rail.** Ink navy `#0d1530`, the one dark mass on the page. The brand lime `#d4f53c` appears only as the 3px current-location signal, the single bold move.
- **Action.** Indigo `#2948c7` for primary actions and links. Hover `#213ba6`, press `#1b318b`. Secondary actions are outlined on the panel.
- **Dark mode.** Canvas `#0e1322`, panel `#151b2d`, text `#e8ecf4`, action `#3b5bdb`, accent text `#afc1ff`.
- **Type.** Inter (Latin) and IBM Plex Sans Arabic (Arabic), unchanged, because both are proven in RTL and LTR. Page titles are 22–26px at weight 650; body text is 14–15px; sentence case throughout, and no all-caps labels added.
- **Density.** Controls are 40px. Radii follow hierarchy: input 8, control 10, card 14, overlay 16.
- **Motion.** Spec 08 timings (150/200/280ms, `cubic-bezier(.16,1,.3,1)`) only for responses to a person's action. `prefers-reduced-motion` removes them.
- **Illustration (P8k).** Flat line drawings on the icon grid's stroke language, two tones from the tokens, with no gloss or 3D.

Contrast is enforced by `tests/test_design_tokens.cjs`: text 4.5:1 and control edges 3:1, in light and dark.
