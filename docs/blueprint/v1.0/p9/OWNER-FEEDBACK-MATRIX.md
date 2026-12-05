# P9-R owner feedback matrix
Status: Done (implemented and tested), Partial (what is missing is named), Blocked (external dependency named). Evidence is a test file, a commit or a CI job.

| # | Requirement | Status | Evidence | External dependency |
|---|---|---|---|---|
| R1.1 | Word-free SVG glyphs sized to the alert; text outside the art | Done | `ui-components.js` `feedbackGlyph`, `labbily/feedback/*.svg`; `component-gallery.spec` "feedback alerts…" | — |
| R1.2 | Inline alerts as the primary pattern; title, body, action | Done | `alertBox`, `errorState`; route boundary, notifications panel, CRM, support, agents | — |
| R1.3 | Error, warning, success, info, empty, loading, no results | Done | `alertBox`, `empty`, `loadingStatus`, `noResults` | — |
| R1.4 | Connection vs channel setup vs expired authorization vs permission vs session | Done | `errorKind` in the request layer; gallery test | — |
| R1.5 | No raw API errors; Arabic/English messages | Done | `readableError` (code catalogue → Arabic server text → generic next step); `describeError` hides code-like text | — |
| R1.6 | Light/dark; workspace and provider console | Done | theme tokens; scoped to `.app-layout`, `.app-main`, dialogs and auth pages (marketing untouched) | — |
| R2.1 | Overlap of name, time, preview, stage, unread and owner | Done | Root cause: rows were shrinkable flex items (`min-block-size:0`) in the scrolling list; now `flex:none`. Card rebuilt as three grid zones; `conversation-cards.spec` at 1440/1280/820 (and 390/320 on mobile) in ar/en with 13 dense rows | — |
| R2.2 | Avatar 40–44px with the channel badge over its lower edge (16–18px icon, ringed) | Done | 44px avatar, 20px badge with 2px ring; spec checks position and size | — |
| R2.3 | Badge from the backend channel type, not names/phones; real marks; no fake channels | Done | `channelRegistry` = `service_accounts.channel` values (whatsapp, instagram, messenger, tiktok, snapchat, webchat); spec compares each row with `/api/v2/tickets`. Email, SMS and Telegram are not supported by the backend, so they have no badge | — |
| R2.4 | Shared `ChannelBadge` + central registry; used in list, thread head, contact panel, CRM conversation links, channel accounts table, campaigns; channel directory tiles use the same marks | Done | `channelBadge`, `channelMark`, `channelName` in `ui-components.js` | — |
| R2.5 | Tooltip and accessible label (channel · account) | Done | `title` + `role=img aria-label`; spec | — |
| R2.6 | States: selected (tint + bar, same size), hover, read/unread, assigned/unassigned, AI, needs a person, snoozed, archived | Done | `data-state`; spec checks size on select and the state flags | — |
| R2.7 | Channel pickers and report filters | Partial → R4 | the Channel Picker component comes with R4 | — |
| R3.1 | Light, clean rail in the light theme; theme-appropriate rail in dark | Done | rail tokens (`--rail*`, `--rail-strong`, `--rail-active-text`, `--rail-indicator`) replace hard-coded white text; `brand-navigation.spec` checks rail luminance per theme | — |
| R3.2 | Logo variant per background, proportions kept | Done | on-light / on-dark wordmarks (or the provider-configured logos), symbol in the collapsed rail; spec checks which one is visible | — |
| R3.3 | Logo → unified inbox, internal navigation, no marketing page, no new tab, no reload, session kept | Done | `workspaceLogo()` in `app.js` (brand.js untouched, on the do-not-edit list); spec: same document, same tab, back works, ar/en | — |
| R3.4 | Collapsed, expanded, tablet, phone | Done | spec: collapsed desktop; the drawer path on tablet/phone through `revealLogo` (CI firefox-tablet, webkit-mobile) | — |
| R3.5 | Tooltip and accessible label; no inbox permission → nearest allowed page; provider → console overview | Done | `title`/`aria-label`; `workspaceHomeView`; provider spec | — |
| R1.7 | Passing interruptions (503 without a configuration code, 502, 504) read as "temporarily unavailable", not "not enabled" | Done | `errorKind` `temporary`; `collection-feedback.spec` and `flows.spec` now expect the classified, translated sentence instead of the raw server text (intended R1 contract) | — |
| R3.6 | Focus ring readable on the light rail | Done | `--focus-on-feature` maps to the rail indicator in the workspace; `workspace-design.spec` contrast check | — |
| R4.1 | Select, searchable select, combobox, multi-select; employee / contact / channel / stage / tag pickers through option data (`data-avatar`, `data-channel`, `data-color`, `data-icon`, `data-description`, `<optgroup>`) | Done | `components.js` enhances every workspace `<select>`; the native control stays the source of truth (forms, `change`, `selectOption`); `components-v3.spec` | — |
| R4.2 | Keyboard and ARIA: combobox/listbox, arrows, Home/End, Enter, Escape, typeahead, `aria-activedescendant`, focus returns; search over 8 options; loading/empty/disabled; flips above when there is no room; bottom sheet on phones | Done | spec in ar/en; triggers are `div[role=combobox]` so a form keeps one submit button | — |
| R4.3 | Date & Time Picker and Date / Time pickers: month grid, today (organization timezone via `/api/me`), selected and unavailable (min/max) days, hour / minute / ص-م (AM/PM) columns, summary footer, Apply / Cancel, Gregorian with Latin digits, week from Saturday (ar) / Monday (en) | Done | `input[type=datetime-local|date|time]` keep their value format (data contracts unchanged); spec; unit test for `/api/me` timezone | — |
| R4.4 | Confirmation dialog, side / full-height drawer (bottom sheet on phones), popover, context menu: focus trap and return, unsaved-changes warning, reduced motion | Done | `confirmDialog`, `openDrawer`, `openMenu`; spec | — |
| R4.5 | Roll-out to every screen and the provider console | Done for selects and date/time fields (automatic); dialogs/menus → R5–R8 call sites | all 129 Chromium browser tests pass with the enhancement on; `confirm()` call sites move in R8 | — |
| R2.7 | Channel pickers and report filters | Done (R4) | `data-channel` options render the shared ChannelBadge | — |
