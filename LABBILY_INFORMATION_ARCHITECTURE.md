# Workspace information architecture

## One directory for people

A contact is the tenant-scoped person record used for name, channels, tags, consent and custom fields. A current customer is a contact whose lifecycle stage is `customer`. The **Current customers** control applies that existing filter to both the directory and stage board. Toggling it off returns to all stages. The stage selector and selected state stay synchronized. Search, marketing consent, saved segments, history and role-based CSV actions remain on the contacts page. The former opportunities URL resolves to the contacts page when available for the role.

A conversation is a ticket and message history on a channel, with its own state, assignment and activity. The inbox presents that operational history with customer context. CRM lifecycle and campaign planning operate on contacts or groups over time. They remain distinct destinations because their tasks and ownership differ. The service provider's companies are SaaS workspaces. They have a different authorization scope from a tenant's customers.

## Tenant navigation

| Group | Destinations by role | User task |
|---|---|---|
| Daily work | Overview, getting started, inbox, calendar and projects | Find assigned work and continue a conversation or task. |
| Relationships and campaigns | Contacts, lifecycle, campaigns | Maintain a person's record, select customers, review stages or plan outreach. |
| Channels and automation | Channels, AI agents, workflows, Meta data | Manage supported connections and automate authorized work. |
| Workspace management | Reports, plan and usage, settings, privacy and audit as permitted | Configure the workspace and inspect its activity. Team accounts are reachable under settings → members. |

Personal account settings, language, logout and a link to the public site belong in the profile menu. Workspace configuration is organized into 11 settings tiles. The members tile reuses the existing team editor. Consolidating navigation does not migrate or delete tenant records. Some destinations only appear for roles that hold their associated capability.

## Service provider navigation

| Group | Destinations | User task |
|---|---|---|
| Service desk | Overview, service requests, projects, companies | Manage service delivery and customer organizations. |
| Services and integrations | Integration center, Meta data, agent access and plans | Configure supported integrations and service access. |
| Operations and governance | Operational health, email/deletion jobs, audit and public site content as offered | Review service health and administer cross-workspace operations. |

Provider sign-in has its own entry at `/provider/login`. Protected deep links under `/provider` require a server-checked provider session. Ordinary tenant work starts at `/app`. Site discovery, public forms and legal pages remain public. The menu follows the authenticated role and the server checks resources on each protected API operation.

## Verification

The role-specific sidebar generator renders the registered items once, with explicit text, current state and a unique symbol per destination. The design checks exercise the real customer filter and board, inspect 11 settings controls, validate provider navigation symbols and role-specific paths, and check Arabic and English at desktop and phone widths. Complete role-specific route and history coverage belongs to the navigation suite. [Navigation grouping](labbily/static/app.js) · [CRM directory](labbily/static/customers.js) · [Workspace settings](labbily/static/workspace-settings.js) · [Design checks](tests/browser/workspace-design.spec.cjs) · [Navigation checks](tests/browser/navigation.spec.cjs)
