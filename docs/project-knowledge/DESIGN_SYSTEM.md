# Labbily design system

## 29 November workspace transformation

The workspace uses the Modern Functional SaaS Design System. The overview prioritizes actions and metrics. Tenant and provider share a responsive shell, localized states, focus styles, logical spacing and the semantic SVG registry. Current customers are a filtered view of contacts. Marketing artwork remains independent. The owner authorized justified visual changes and bilingual usability takes precedence in workspaces. [Design primitives](../../LABBILY_DESIGN_SYSTEM.md) · [Icon registry](../../LABBILY_ICON_SYSTEM.md) · [Information architecture](../../LABBILY_INFORMATION_ARCHITECTURE.md)

## Earlier record

Canonical observed tokens in labbily/static/labbily/brand-colors.css: Ink Black #0B0F14, Deep Navy #0B1A5C, Royal Blue #2F5BFF, Electric Lime #D4F53C, Pure White #FFFFFF. Use semantic light/dark tokens, not literal overrides. Arabic IBM Plex Sans Arabic (regular/medium/semibold/bold), English Inter, local WOFF2 with licenses; no Cairo substitution. Logos and icons in static/labbily/logos and icons/sprite.svg; brand-typography.css, product-identity.css, brand.css, loading.css, loading.svg. Respect RTL/LTR and consistent direction.
## UI and motion
Marketing: premium AI SaaS / editorial / interactive product storytelling; independent 3D elements, connection and conversation motifs, staged scroll where useful, no excessive CPU or misleading screenshots. Product: spacious inbox, clear hierarchy, organized settings, consistent navigation and controls; desktop and mobile responsive; contrast in customers screen, new shared loading and empty inbox art (historical fixes; regression check every workspace and provider console). Prefer existing components and reduced-motion; avoid flashes, gratuitous animation, inaccessible controls. Use Flovoo inspiration for product experience, not copied assets. Marketing brief Preznta-inspired; verify entire scope separately.
Refs: [brand verification](../BRAND_VERIFICATION_AR.md), [design system](../DESIGN_SYSTEM_AR.md), [branding](../BRANDING_AR.md). Existing docs may reference older Wasla palette; actual current tokens take precedence. Full source identity ZIP not independently inspected here.

The V1.3 tests exercise the theme across login/navigation, accessible contacts and loading states, and Arabic/English journeys at desktop, tablet and phone sizes. Full brand fidelity and the separate provider entrance still require owner review. See the [acceptance matrix](V13_ACCEPTANCE_MATRIX_AR.md).
