# P8 evaluation matrix (spec 10, amendment 1)
One row per main screen. Screenshots:
- **Before:** `423c91d`.
- **After:** the commit named in the row.

They come from `npm run qa:evidence` locally, or from the `p8-visual-evidence` artifact of the "Visual evidence" workflow on PR #51. Each capture covers ar and en, light and dark, desktop and mobile, plus tablet in light. Reference: [REFERENCE-STUDY.md](REFERENCE-STUDY.md).

Status values:
- **Accepted:** passed the visual gate.
- **Foundations only:** tokens or fixes on the old markup.
- **Not started.**

| Screen | Status | After | Layout | Components | Interaction | Operational (steps) | Accessibility | Performance | Remaining gaps |
|---|---|---|---|---|---|---|---|---|---|
| Shell | Redesigned (P8d-R) | `b5f5c67` | new rail markup: labelled groups by job (daily work, Growth, Insights, Workspace), admin pages behind More, profile dock; 56px topbar with page title and search | new `ws-*` components; old shell CSS (~13 KB) removed | Ctrl/⌘ K command palette (any page in 2 keys + Enter, no reload); tablet overlay rail with scrim; phone drawer, Escape and scrim close | 4 daily items first instead of 20+ flat links; jump to any page in 1 step | axe pass (ar/en, 3 viewports) | no new requests beyond one memberships call | evidence capture on PR #51 artifact |
| Inbox | Foundations only (P8e) | `716aa20` | old three panes; tablet master-detail | message roles | header actions unclipped | composer uses selects for the mode | axe pass | unchanged | structural rebuild P8e-R |
| CRM | Not started | — | | | | | | | P8f |
| Automation builder | Not started | — | | | | | | | P8g |
| AI agents | Not started | — | | | | | | | P8h |
| Other screens | Foundations only (P8b tokens) | `478d764` | | | | | | | P8i |
