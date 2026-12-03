# Workspace icon system

The canonical sprite contains 52 named SVG symbols. Each symbol has a 24 × 24 view box, a 1.75-unit current-color stroke and unique geometry. The shared icon function emits an external sprite reference, removes the SVG from the focus order and hides it from the accessibility tree. The containing link or button supplies the visible or accessible name. Reusing one concept in the menu, overview and settings preserves its meaning.

| Destination or concept | Symbol | Destination or concept | Symbol |
|---|---|---|---|
| Overview | dashboard | Getting started | setup-checklist |
| Conversations | messages | Contacts | contacts |
| Current customer filter | customers | Lifecycle | lifecycle |
| Calendar and tasks | calendar | Service requests | customer-support |
| Service projects | project-folder | Companies | organization |
| Channels | cable | Provider integrations | integrations |
| AI agents | ai-assistant | Automations | workflow |
| Campaigns | campaigns | Agent access policy | agent-access |
| Meta data tools | catalog | Reports | analytics |
| Audit history | history | Teams | team |
| Workspace settings | settings | Personal account | user-profile |
| Workspace privacy | privacy-lock | Provider privacy jobs | mail-jobs |
| Site content | site-editor | Workspace billing | credit-card |
| Provider plans | plans | Operational health | pulse |

## Registry ownership

`workspaceIcons` in `ui-components.js` owns workspace destinations. `settingIcons` maps the 11 settings destinations to organization, profile, team, clock, lifecycle, custom fields, quick reply, notifications, file, library and receipt symbols. Billing and provider commerce have distinct meanings. The customer filter marks a subset of contacts and uses its own symbol. Five aliases support historic marketing references. Public brand illustrations are assets separate from the UI sprite. The same sprite supplies the theme-control glyphs. Legacy feature-specific controls also exist outside the registry.

To add a destination, choose its domain meaning, review the existing shapes, add the symbol if needed, register the key and give its containing control a bilingual name. Mirror a direction-dependent arrow using CSS. Keep organizational marks and non-directional objects in their natural orientation.

The unit checks parse the sprite and reject duplicate IDs, duplicate geometry, missing literal references, inconsistent strokes and duplicate destination mappings. Browser checks inspect the actual rendered menu and settings tiles. [Sprite](labbily/static/labbily/icons/sprite.svg) · [Registry](labbily/static/ui-components.js) · [Unit checks](tests/test_workspace_icons.py) · [Rendered controls](tests/browser/workspace-design.spec.cjs)
