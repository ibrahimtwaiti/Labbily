# 10 | P8 — Advanced Visual Transformation & Product Experience
Source: the owner's P8-SETUP / P8 instruction of 2026-12-04, recorded here as written. It adds no features. P8 changes how the authenticated workspace looks and feels; behaviour, contracts, routes, permissions and data stay as they are. Spec 08 still applies for security and performance. The owner's 2026-12-04 approval of a full internal visual identity redesign replaces 08's "keep Labbily tokens" for the workspace only.

## Scope
- **In scope:** the authenticated workspace and its auth and onboarding pages, both tenant and provider console. This covers:
  - the shell: sidebar, topbar and navigation;
  - the main screens: dashboard, unified inbox, CRM and Kanban, automation builder, AI agents and knowledge, campaigns, reports, settings;
  - the cross-cutting layers: empty, loading and error states, responsive layouts, RTL/LTR, and light and dark modes.
- **Allowed:**
  - new colours, typography, icon set, layouts, components, illustrations and motion;
  - Flovoo (and similar SaaS) as a reference for clarity, hierarchy and consistency.
- **Out of scope:**
  - the marketing site and its files (AGENTS.md exclusions, including `brand.*`), so the Labbily name and logo assets stay as they are;
  - copying any competitor code, logos, icons, illustrations or other owned assets;
  - new product features, API or contract changes, and new services or costs.

## Sub-packs (in order)
| Pack | Owner title | Output |
|---|---|---|
| P8a | Visual Audit & Creative Direction | Screenshot audit of the current UI (pre-P8 baseline `423c91d`). Issues list. Direction document: principles, palette, type, density, motion, illustration style |
| P8b | New Visual Identity & Design System V2 | Token set (colour roles for light and dark, type scale, spacing, radii, elevation, motion), with AA contrast proven. Core components restyled through tokens in `ui-components`/shared CSS, with no per-screen forks |
| P8c | Complete Iconography Transformation | One coherent original icon set in the shared semantic registry (`sprite.svg` + `icon()`). Every workspace icon mapped; RTL mirroring rules |
| P8d | Workspace Shell & Navigation | Sidebar, topbar, menus, organisation switcher, notifications, theme and language controls. Keyboard, focus, collapse and mobile drawer |
| P8e | Unified Inbox Transformation | List, conversation, composer, side panel; distinct inbound, outbound, AI and note styles; states |
| P8f | CRM & Customer Management | Directory, profile, Kanban, segments, import and export, tasks |
| P8g | Advanced Automation Builder | Canvas, node library, inspector, versions, test run; pan, zoom and keyboard preserved |
| P8h | AI Agents & Knowledge Experience | Studio, playground, knowledge, approvals, costs |
| P8i | Remaining Workspace Screens | Campaigns, reports, channels, settings, billing, support, provider console, auth, onboarding |
| P8j | Motion Design & Micro-interactions | Shared motion tokens; hover, focus, press, enter and exit; `prefers-reduced-motion` respected |
| P8k | Illustrations & Interface States | Original SVG illustrations for empty, error, success and onboarding states, through the shared state components |
| P8l | Performance & Accessibility | Fix axe findings (pre-P8: `target-size` on `/login`, `scrollable-region-focusable` on campaigns and workflows; both fixed early in P8b). Lighthouse comparison against the pre-P8 baseline, with no regression beyond noise. Bundle and CSS size review |

## Acceptance for every sub-pack
- Uses the `frontend-design` skill.
- Reuses tokens and shared components.
- Passes the affected functional Playwright suites.
- Before/after visual comparison is reviewed by eye:
  - no clipping, overlap or overflow;
  - icons, colour and type are consistent;
  - hover, focus, active and disabled states are present;
  - covered for ar and en, light and dark, desktop, tablet and mobile.
- Intended visual changes refresh the baselines only after that review. The commit message records why.
- `qa:a11y` has no new serious or critical finding.
- No new network polling, and no added runtime dependency without approval.

At the end of P8, rerun the P7 gates (spec 09) on the new candidate and stop before merge, deploy or production migrations.
