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

## R2 (2026-12-17) — what changed and why
Inputs added: UI UX Pro Max 2.15.0 run as an installed plugin (`--design-system`, B2B SaaS support inbox, rtl; `--domain landing` product demo; `--domain ux` motion), three structural 21st references (Crisp, Chatwoot, GitBook/Velt: structure only, no code), and local screenshots of the real workspace from the isolated fixture. Palette and type are unchanged: the brand wins over the tool's #2563EB/#EA580C and Plus Jakarta Sans.

### Idea, sharpened
The product itself is the hero. Every scene on the site is one **product window** (`src/product.mjs`, `assets/css/product.css`) that mirrors the workspace: icon rail with the official symbol, conversation list with stage pills and owner chips, a thread with the assignment event, an internal note with an @mention and the reply/note composer, and the customer card. One synthetic cast (Noura, Reem, Sara, Omar) tells the same story across pages. The lime **signal** still marks only the one live message.

### Product-mirror tokens (`tokens.css`)
| Token | Use | Contrast (text/fill) |
|---|---|---|
| `--st-new` / `-bg` #1E44D6 / #E8EEFF | stage pill: new | 6.35 |
| `--st-int` / `-bg` #6B2FC0 / #F2EAFE | interested, in progress | 6.44 |
| `--st-pay` / `-bg` #B3123F / #FDE8EE | payment | 5.84 |
| `--st-cust` / `-bg` #8A4A0B / #FDF0E3 | customer | 6.12 |
| `--st-done` / `-bg` #0E6B3B / #E7F6EE | resolved | 5.91 |
| `--st-lost` / `-bg` #3F4A5E / #EEF0F4 | not interested | 7.82 |
| `--note-bg` #FFF8E1, `--note-ink` #3D3209, `--note-tag` #735A05 | internal note, task | 11.92 / 6.19 |
Ratios computed with the WCAG formula. Also: unread #B3121A on white 6.96, muted on the app canvas 7.45 and on tint 6.84. Pills are text + dot in one hue, so meaning never depends on colour alone. Product type runs one step smaller than the page (`--fs-app` 13px, `-s` 12px, `-xs` 11px) because it is a mirror of a dense tool; anything a visitor must read to understand the page is also said in page text.

### Elevation and glass
Three levels only: flat (page), `--shadow-frame` (product window), `--shadow-float` (a card raised above a window). **Glass** (`--glass`, `--glass-blur`) is allowed in exactly two places: the sticky header and floating overlays on a product window. Not on sections, cards or buttons.

### Layout patterns
- **Hero = product stage** (P14.03 R2, direction A): centred two-line promise, two actions, a tab bar of product modules, then a wide product window that starts above the fold on a 1440×900 screen. The tab bar switches the window (inbox, assignment and teams, customers and follow-ups, reports, automation).
- **Journey** (`#demo`): the four-station ownership line (arrives, assigned, followed up, resolved) drives the inbox window step by step. All states are in the HTML; without JS the final state shows.
- **Capabilities** as a bento of small product fragments (not icon cards): sizes follow how much there is to show.
- Sections still separate by space, not boxes. Cards remain only for comparable sets (channels, plans).

### Motion (one orchestrated moment)
- The single unprompted moment: in the hero, the live message arrives and the "assigned to Reem" card rises over the window (`--dur-4`), once.
- Everything else answers the visitor: tab switch (cross-fade `--dur-2`), journey steps, menu, header gaining its hairline once the page scrolls.
- The journey plays one pass the first time it is seen, pauses off-screen and has a visible play/pause.
- No scroll-triggered fade-ups on sections, no parallax, no scroll-jacking. `prefers-reduced-motion` zeroes all durations, shows the final states and hides the play control.

### Accessibility of mirrors
A product window used as illustration is `aria-hidden`, and its tab panel carries a short visible-to-AT summary of what the screen shows. The journey window is readable (it is the explanation) and step changes are announced in a polite live region.
