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
| Shell | Foundations only (P8b/P8d) | `8a3b3c9` | old grid; navy rail | old nav markup | popovers on screen; Escape closes the drawer | 20+ flat nav items | axe pass | unchanged | structural rebuild P8d-R |
| Inbox | Foundations only (P8e) | `716aa20` | old three panes; tablet master-detail | message roles | header actions unclipped | composer uses selects for the mode | axe pass | unchanged | structural rebuild P8e-R |
| CRM | Not started | — | | | | | | | P8f |
| Automation builder | Not started | — | | | | | | | P8g |
| AI agents | Not started | — | | | | | | | P8h |
| Other screens | Foundations only (P8b tokens) | `478d764` | | | | | | | P8i |
