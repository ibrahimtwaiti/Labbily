# Binding design contract — workspace UX reset
This supersedes the previous P10-R design direction (horizontal settings tabs, external template preview, teal recolor). Scope is workspace, not public marketing. The numbers and typography below are proposed implementation defaults for the pilot, not an already approved identity. Validate them by owner review, not by subjective model assertions. Reference behavior/layout has been transcribed into this contract; use original Labbily implementation and licensed assets, not third-party code or branding.

## D1. Shell and navigation — fixed architecture
Desktop RTL, reading from the right:
`[56px icon rail] [232px contextual sidebar] [flexible content area]`.
LTR mirrors this exactly. One icon-only primary rail with brand/home at top, logical destinations, active state, tooltips and accessible names; profile/account and notifications below. No permanently expanded old primary navigation on the pilot routes. Contextual sidebar is a vertical hierarchy, not horizontal tabs or a separate giant header. Expand/collapse category groups, current page highlighted, scroll independently, preserve expanded group during route navigation; permission-filter items and deep-link directly. Use actual route registry, not duplicate placeholder links.
At 1280–1920 CSS px: rail 56–64px, contextual sidebar 224–248px. At 768–1023px: keep compact rail when room permits, contextual menu accessible from a button/overlay; at 390px: accessible mobile drawer and single-column content; no horizontal page overflow. No stacking three persistent navigation bars. Sidebar collapse is a real control. Settings header within content, aligned to content width; compact title/back, not a full-width oversized white block. Keep focus on route changes, Escape, keyboard navigation, RTL and LTR.
Pilot shell changes apply only to the two pilot routes until owner approval; other screens must remain usable. Reuse this shell in rollout, not a second permanent UI.

## D2. Layout and geometry
Use a 4px spacing grid: 4/8/12/16/20/24/32/40. Content gutters 24–32 desktop, 16 mobile. Section gap 16–20. General settings stack max-width 704–760px centered in **remaining content area**, not aligned against the sidebar or whole viewport. At 1440px, left/right free space around the form stack should differ by no more than 16px. Standard card padding 20–24; headings and helper text within card. Paired fields equal columns where space allows, single-column below 640. Page title 22–24, section title 15–16. No giant banners, wasted header space, or double panels.
Grid uses minmax(0,1fr); shared controls and cards have no accidental named-grid-area, global button-color leaks, or width-clipping. Content density deliberately comfortable, not oversized.

## D3. Typography — must actually change
Proposed pair: IBM Plex Sans Arabic for Arabic; Inter for Latin and numerals, with licensed self-hosted WOFF2 files, not runtime third-party font requests. Verify actual available assets/license; if unavailable obtain via authorized trusted source, or report blocker instead of claiming a different font. Mixed Arabic/English handled with correct bidi and fallbacks. Use 13–14px labels/body, 12px metadata (never unreadably tiny), 16px section headings, 22–24px page titles. Weights 400/500/600/700 used with hierarchy, Arabic line-height ~1.6, Latin ~1.45. Numeric/date fields use readable tabular numerals if available. Document font family/weights and verify computed style on actual pilot. Do not keep the old visual typography unchanged under renamed tokens.

## D4. Color and surfaces — proposed, subject to pilot approval
Reject the gray-green/teal recolor as the entire theme. Use a neutral light canvas and clear darker primary action with restrained blue for navigation/focus. Example fixed pilot tokens:
light canvas #F8F9FB; surface #FFFFFF; muted #F2F4F7; text #18212F; secondary #4B5563; border #E1E5EB; action #202631; action text #FFFFFF; nav-active bg #EAF1FF, text #244FB7; focus #315FCE; success #166534, danger #B42318.
dark canvas #11151C; surface #1B212B; muted #252D39; text #F2F4F8; secondary #B6C0CE; border #394352; action #E7EBF1, action text #18212F; nav-active bg #253653, text #B9D0FF; focus #91B2FF; danger #FDA4AF.
Use semantic status tokens; verify WCAG AA for actual text/control states, adjust minimally if needed and document. Brand logos retain authentic colors. Do not use nav accent as every button/card background, or use color alone to communicate status. No gradients/glass/3D decoration imposed on operational screens. Light/dark must cover every pilot component and preserve theme setting.

## D5. Components — shapes and states, not recoloring
One shared, reusable component implementation (existing system evolved in place):
- Buttons: 36–40px, touch target >=44px, radius 8px, primary filled, secondary outline, tertiary text/icon; consistent focus/disabled/loading.
- Inputs/selects: 38–40px, clear 1px neutral border, radius 8px, external label, validation/helper line, visible 2px focus ring; select menu searchable where appropriate; keyboard and scroll control. No heavy black borders on idle fields.
- Cards: radius 12px, restrained 1px border and subtle elevation if needed, stable heights, intentional header/body/footer; no multiple nested unnecessary frames. Compact 22–26px status chips with width fit-content, not full-width bars.
- Navigation: 36–40px rows, icon 18–20px, consistent alignment, active row with restrained background and indicator; expandable groups with chevron.
- Tables: clear header, 44–48px rows, stable actions, empty state with meaningful action; responsive behavior, not hidden essential fields.
- Dialogs for short tasks; full pages for multistep or complex editing; mobile sheet when appropriate. Clear hierarchy for destructive actions and unsaved changes.
- Use shared loading/empty/error/success patterns; real content and data, never decorative placeholders as functionality.
- Motion 120–180ms hover/focus/expand, no layout jumps or heavy looping animation; honor prefers-reduced-motion. Icon library existing authorized system, consistent stroke; real full-color approved service marks, no improvised monochrome substitutes.
Inspect conflicting old CSS rules at targeted routes. Replace obsolete rules, do not append broad !important overrides or duplicate a design system. Preserve layout stability; verify no unintended global style bleed.

## D6. Acceptance is visual AND functional
Automated DOM/style/accessibility tests establish geometry, computed font, semantics and behavior, not attractiveness. A successful test suite does not approve this contract. Owner must review actual protected Preview in light/dark, settings and template card interactions, desktop/mobile. No reference-image or screenshot comparison demanded from Claude; owner may inspect the actual rendered pages directly. If screenshots are automatically required by existing CI, don't analyze them with the model, skip required tests or indiscriminately rewrite baselines.
