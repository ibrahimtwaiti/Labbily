# Motion Design · P13_REVISION
Use existing P12 tokens first. Map semantic roles to the nearest shared duration. Values below are suggested defaults in milliseconds for missing tokens, configurable centrally. Movement must clarify a state change, origin or destination. No marketing zoom, parallax, ornamental loops or forced waiting.

| Interaction | Default | Behavior and check |
|---|---:|---|
| Press / hover | 100 / 120 | State tint only. Focus ring immediate. No layout or target size change. |
| Menu / popover | 160 | Open at trigger, flip within viewport, Escape restores focus. No hover-only command. |
| Tabs / newly received item | 180 | Move selection indicator or fade one new item. Keep focus and scroll anchor. Silent on import. |
| Dialog | 220 | Accessible name, initial focus, return focus and dismiss. Do not cover validation errors. |
| Drawer / mobile details | 250 | Logical inline edge mirrored for RTL. Preserve list position and avoid obscuring keyboard or composer. |
| Refresh / chart | 0–180 | Keep measured bounds. Update text and table immediately. Do not replay entrance on filter refresh. |

- Prefer transform and opacity. Use existing easing or ease-out entering, ease-in exiting. Do not animate layout dimensions of long lists. No delayed click handling, fabricated progress, jump to bottom while reading or movement of selected rows.
- Interrupt/reverse from current state. Last valid intent wins. Cancel stale work on route, tenant or account changes. Guard commits against repeat clicks independently of animation. Never rely on transitionend alone for focus, unlock or network state.
- Under prefers-reduced-motion: reduce or the equivalent app setting, remove nonessential movement, shimmer, scale, animated counters and auto-scroll. Use immediate static updates and readable progress text. Preserve keyboard order, accessible announcements and identical side effects. Never animate a screen reader live region per frame.
- Test keyboard, touch and pointer during open-close-open, repeated submit, slow response and unmount. Check focus during transition and contrast at rest using stable state predicates, not arbitrary sleeps. Record computed durations, before/after bounds, scroll anchor, reduced-motion parity and submitted action count. Use a short synthetic trace for transient failures. No real customer data.
