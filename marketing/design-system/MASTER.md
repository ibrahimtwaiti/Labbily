# Labbily marketing — design system (MASTER)

Decided once in P14.04. Tokens live in `assets/css/tokens.css`; base rules in `assets/css/base.css`; components in `assets/css/site.css`. Inputs: the official Labbily identity (`labbily/static/labbily/`, P12-C03), the `frontend-design` skill, and UI UX Pro Max 2.15.0 recommendations (pattern and accessibility rules only; its palette and Plus Jakarta Sans were rejected in favour of the brand). No 21st components.

## Idea
The visitor is an Arabic team lead. The page proves one thing: a customer message reaches the right person and stays visible until it is closed. The product scene carries the page; type and colour stay quiet around it. The lime dot of the logo becomes the **signal**: it marks the one live message in any scene and the active step of the demo. It is never decoration and never text.

## Colour
| Token | Hex | Role |
|---|---|---|
| `--c-paper` | #FFFFFF | page background (white, per brief) |
| `--c-ink` | #0B0F14 | body text |
| `--c-navy` | #0B1A5C | headings, outbound messages, dark band |
| `--c-blue` | #2F5BFF | primary action, links, focus ring |
| `--c-signal` | #D4F53C | live marker only (dot, active step) |
| `--c-mist` | #F6F7F9 | product surfaces |
| `--c-tint` | #ECF0FF | selected row |
| `--c-line` | #E2E4EC | hairlines |
| `--c-muted` | #4A5170 | secondary text |

Measured contrast (WCAG): ink/paper 19.2, navy/paper 16.0, white/blue 5.17 (button label ≥ 4.5), muted/paper 7.8, muted/mist 7.3, ink/signal 15.5, on-navy-muted/navy 9.8. Lime never carries text on white.

## Type
- Arabic: **Tajawal** 400/500/700 (OFL, local subset of the Arabic block). English: **Inter** variable 400–700, subset to Latin (OFL, 22 KB). Fallbacks: Tahoma / Segoe UI / system-ui.
- Scale: display `clamp(36→64px)`, h2 `clamp(28→42px)`, h3 20px, lede `clamp(17→20px)`, body 17px AR / 16px EN, small 15px, micro 13px.
- Arabic headings: line-height 1.32, no letter-spacing. Latin headings: 1.12 with −0.012em tracking. Body 1.7 AR / 1.6 EN. Measure ≤ 62ch.
- Not used: all-caps labels, eyebrow labels above headings, single highlighted words in headlines, arrows appended to link text.

## Space and layout
4/8/12/16/24/32/48/64/96/128. Gutter `clamp(20px,5vw,64px)`, max width 1240px. Sections are separated by space, not by boxes. Logical properties only (`inline-start/end`) so RTL and LTR share one stylesheet.

## Shape and depth
Radius grows with surface size: chip 999, control 10, button 12, panel 16, product frame 22. One shadow (`--shadow-frame`, navy-tinted) belongs to product frames only. Cards are used only where the content is a set of comparable items (channels, plans).

## Motion
Durations 160 / 260 / 480 ms, ease `cubic-bezier(.22,.8,.24,1)`. One orchestrated moment: the demo moving a message through its states. Everything else responds to user action (menu, step change, focus). `prefers-reduced-motion: reduce` sets all durations to 0, stops demo autoplay and shows the final state of each step.

## States
- Link: blue, underline on hover. Button primary: blue → hover #284DD9 → pressed #203EAD. Secondary: navy text on hairline.
- Focus: double ring (`--focus`, 3px paper + 2px blue) on every interactive element, visible on paper, mist and navy.
- Current page: `aria-current="page"` with a 2px navy underline.
- No disabled or dead buttons: an action without a confirmed destination is not rendered.

## Content rules
Every claim maps to `docs/blueprint/v1.0/P14/evidence/P14.02.md`. Product scenes use synthetic data and carry the label «محاكاة ببيانات مصطنعة / Simulation with sample data». No testimonials, customer logos, statistics or prices. Third-party channels are named in text; their logos are not used.
