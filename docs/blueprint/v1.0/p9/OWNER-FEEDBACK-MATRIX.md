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
