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
| Inbox | Redesigned (P8e-R) | this commit | full-height three panes under the topbar; details pane toggles (floats below 1200px, master-detail below 1024px) | new list head, search with filter popover, All/Mine/Unassigned tabs, quick chips, rich rows (avatar + channel dot, time, snippet, flags, unread), conversation header with assignee control and ⋮ menu, Reply/Note composer with tool row, profile card | Enter sends, Shift+Enter new line; note mode tints the composer amber; menu closes on Escape; old inbox CSS (~17 KB) removed | reply 4→2 (type, Enter); assign 4→1 (header select); switch to Mine 2→1; archive 1→2 (now in ⋮) | axe pass on list and open thread with the menu open (ar/en, light/dark, 3 viewports) | no new requests; assignee uses the existing inbox-actions API | per-message reactions and delivery ticks not in the data model |
| Inbox (reference rework) | Redesigned to the owner's reference screens (2026-12-04) | this commit | list 320px of card rows, conversation with 64px header, details column 340px of collapsible cards; rail collapses to icons on the inbox | list head with count, (+), refresh and ⋮ (mark shown read, bulk, V1 archive); funnel opens a full-height filter sheet; "All conversations" and "Active" menus; quick-filter switches; rows with coloured avatar + channel badge, "You:" prefix, stage pill, unread badge, owner avatar; header stage picker (PUT stage with revision) and assignee picker (search, assign to me, team, AI status); day separators and incoming avatars; composer card with attach, template, saved-replies popover (also on "/"), AI, Reply/Note switch and round send; details: contact fields + "View all fields" deep link, tags add/remove, notes (CRM notes API), attachments, related conversations, "Create new conversation" | Deviations: our topbar stays (search, notifications, theme); Reply/Note switch kept (internal notes); no voice or emoji tools (no backing function). Browser suites 88/88, axe 12/12 |
| CRM | Redesigned (P8f) | this commit | one header (title, live count, import/export, add) and one toolbar (search, current-customers chip, labelled facet selects, segment, stage, List/Board switch) | person cell (avatar, name, email) as the row control, stage dot pills coloured per stage, tag chips, consent flag, hover row actions; board columns with stage-colour top rule, count, avatar cards and empty drop zones | profile opens as a side drawer (list stays visible); phone table collapses to stacked cards | open profile 1 click on the name (was a separate Profile button); filters always visible (no panel) | contacts axe and keyboard tests pass | no new requests | tasks screen restyle continues in P8i |
| Automation builder | Not started | — | | | | | | | P8g |
| AI agents | Not started | — | | | | | | | P8h |
| Other screens | Foundations only (P8b tokens) | `478d764` | | | | | | | P8i |
