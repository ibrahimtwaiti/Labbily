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

## Amendment 1 — Radical redesign directive (owner, 2026-12-04, mandatory)
The owner's "P8 — Mandatory Radical Visual Transformation Directive" supersedes any reading of P8 as a refinement.

- **Goal.** A structural redesign of the workspace product, not a recolour. These may all change: layout architecture, app shell, information architecture, navigation, component architecture, hierarchy, type, icons, identity, colour, density, interaction patterns, motion, illustrations and UX.
- **Old screens.** Existing screens are a reference for the functions to keep, not for the design. Functions, permissions, tenant isolation and data contracts stay. Button positions and old layouts do not need to.
- **Foundations are not enough.** Tokens, colours, fonts, radii, shadows, icon swaps, spacing, animation or an extra CSS layer over old markup do not complete P8 on their own. Redesigned screens get new markup and shared components in HTML/JS. Old rules for replaced markup are deleted, not overridden.
- **Reference.** Flovoo's public material is studied per screen for space, order, tool placement, density, sizes, hierarchy, menus and windows, access to functions, icon meaning, motion, states, data display and daily-use details. Findings: [p8/REFERENCE-STUDY.md](../p8/REFERENCE-STUDY.md). The result is original; nothing is copied.
- **UX engineering.** Fewer steps for common tasks, faster comprehension, better use of space, contextual actions, clear state, comfort for long sessions, and instant feedback.
- **Priority screens:** Workspace shell, Unified inbox, CRM, Automation builder, AI agents.
- **Tools used for real.** `frontend-design`, Playwright MCP and Test, visual regression, axe, Lighthouse, `/code-review` and `/simplify`. Using a tool is not evidence of design quality.

### Visual acceptance gate per screen
1. Capture the old design.
2. Review the reference.
3. Redesign.
4. Capture the new design under the same conditions.
5. Compare layout, hierarchy, components and details.
6. Walk the real user journey and count its steps.
7. Check that functions and performance have not regressed.
8. Do another round if the result is still close to the old design.

Passing Playwright is not design acceptance.

### Evidence
- `docs/blueprint/v1.0/p8/EVALUATION.md` holds one row per main screen: Before, After, Reference, layout, component, interaction and operational improvements, accessibility, performance, and remaining gaps.
- Screenshots: the `visual-evidence` GitHub Actions workflow captures before (`423c91d`) and after on PR #51 and uploads them as an artifact, with no paid service.

### Re-sequenced packs
P8a (audit), P8b (tokens) and P8c (icons) are foundations and are kept. P8d and P8e delivered fixes on the old markup. Under this amendment, the shell and the inbox are rebuilt structurally:

| Pack | Structural redesign |
|---|---|
| P8d-R | Shell: a labelled rail grouped by job, with admin pages behind Settings; top bar with page title, command palette (Ctrl/⌘ K) and organization chip; profile menu |
| P8e-R | Inbox: list with view tabs, quick filters and rich rows; conversation header with assignee, stage and overflow menu; composer with Reply/Note tabs and a toolbar (Enter sends); collapsible details panel |
| P8f | CRM: one toolbar, counter, profile drawer, stage-coloured board, tasks and notes in the profile |
| P8g | Automation builder: a dedicated canvas with a node library, distinct node types, a clear branch path and an inspector |
| P8h | AI agents: a studio with tabs, the playground beside the configuration, and knowledge sources |
| P8i–P8l | As listed above, under the same gate |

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
