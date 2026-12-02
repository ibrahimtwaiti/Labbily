# Modern Functional SaaS Design System

## Workspace surfaces and visual decisions

The authenticated overview uses a page heading, task actions and four labeled figures in a semantic definition list. This gives the tenant a starting point for daily work and the provider a summary of service operations. Overview metrics use tabular numbers. The public marketing experience retains its brand artwork and sample conversation. Tenant and provider workspaces use the same navigation, focus treatment and theme controls.

| Component | Implementation and use |
|---|---|
| Canvas, cards and text | CSS variables in `workspace.css` define canvas, panel, alternate panel, raised surface, text, secondary text, stroke, action and focus colors. The light canvas is #f1f4f8 and the dark canvas is #0d1422. Use the surface/foreground pairs together. Existing brand typography and locally hosted assets remain in use. |
| Header, navigation and current location | Each destination has text, a semantic symbol and a current-page attribute. The profile menu holds account actions. The sidebar toggle exposes its expanded state. Narrow screens use a collapsible, scrollable navigation panel. |
| Buttons and toggles | Primary and secondary actions use shared color tokens. Selected switcher controls expose their pressed state and gain a visual treatment. The target size token is 44 px for designated navigation, toolbar and summary controls on phone or coarse-pointer layouts. |
| Tables and discovery | Contact search, saved segments, filters and cursor-based load more share one directory. The list and board preserve the selected representation within the browser session. Table expansion is available through the shared table tool. |
| Forms and dialogs | Native labeled inputs, selects and text areas carry the data. The shared dialog uses a labeled heading, a close control, a submit action and an inline alert. Long-running writes show activity near the form. |
| Pending, empty and error states | Route loading stays inside the content outlet. Empty contact searches distinguish no records from no matches. A failed route exposes its error and a retry control. Status toasts use a polite live region. |
| Responsive layout | The desktop shell uses a 224 px sidebar and a flexible content column, with a 178 px sidebar at tablet sizes. At 760 px and below the inbox separates the list and thread and offers a back control. Summary cards reflow without horizontal page scrolling. |
| Locale, theme and motion | The document sets its language and direction. Logical margins, borders and inset properties support RTL and LTR. Directional arrows mirror in LTR. The early appearance script chooses the saved or system theme before CSS paints. Keyboard focus uses a three-pixel outline with dedicated light, dark and sidebar colors. |

## Acceptance and maintenance

Use the normal entry points when checking a change. Sign in to the tenant and provider portals, choose Arabic and English, open the collapsed sidebar and move through controls using Tab. Inspect both light and dark theme states, the selected navigation link, settings tiles, CRM filter state and a failed request. Check that meaningful text stays visible with long translations.

The automated design suite covers both locales, both roles, unique labels and symbols, touch-target heights, document width, CRM controls, settings and overview structure. The contrast suite checks the contact empty state, export action and keyboard focus. These samples do not establish a platform-wide accessibility certification. Screen-reader assessment, user testing and audits of legacy feature forms remain open. [Design tests](tests/browser/workspace-design.spec.cjs) · [Contrast tests](tests/browser/contacts-contrast.spec.cjs) · [Theme tests](tests/browser/appearance.spec.cjs)
