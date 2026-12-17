# Development handover — start here (Blueprint V1.0, 2026-12-05)

## P13_REVISION · PR #51 · docs/blueprint-v1.0

Owner authorized P13 on this existing branch only. [P13.21 · Z-Q22](P13/evidence/P13.21.md) locally verified at `08cd34429842bebff38b3cfecd688ccf7c11226b`.
Ready for final owner review. P13 execution stops here.
[Review and 118 requirement dispositions](P13/REVIEW.md) · [Arabic operations and rollback](P13/OPERATIONS-AR.md) · [Integrated gate](P13/evidence/P13.20.md).
22 local gates verified. External verification BLOCKED. COMMERCIAL_BLOCKED. [Checkpoint history](P13/progress.json). No live, paid or release authorization.

## P12_OWNER_APPROVED_AND_CLOSED · 2026-12-15 UTC

The owner approved all 14 workpacks, 42 requirements and P12-C01 through C03 on [PR #51](https://github.com/ibrahimtwaiti/Labbily/pull/51). Approved protected Preview `f572561b0e07f7aef72eb0cbd4c72c4116ed6469`. No P12 work remains. [Decision and limits](P12/CLOSURE.md) · [Final matrix](P12/REQUIREMENTS-MATRIX.json) · [Evidence and rollback](P12/evidence/README.md). Release and P13 remain outside this approval.

### Historical review milestones

## P12-C03 · P12_PREVIEW_READY_FOR_OWNER_ACCEPTANCE

P12 owner review reopened. [Unified loading and Tajawal](P12/evidence/unified-loading.md) verified on protected Preview at `f572561`. C01 and C02 retained on PR #51. The historical C01 acceptance remains on record. No new phase or release authorization.

## P12-C02 · Protected Preview ready · 2026-12-13

[Complete Emoji Picker](P12/evidence/emoji-picker.md) follows C01 on PR #51. The tested application at `a5c2cce033f1d47139c915b2d289c6b91148e556` is on protected Preview. Prior approval applies through C01. No P13 or release authorization.

## P12_OWNER_APPROVED_AND_CLOSED · 2026-12-13

Owner acceptance took effect after P12-C01 passed at `96ed9105b9de30bf75d502944153ac9751201ec9`. Both V1 entries removed, protected Preview updated. [Closure, checks and remaining limits](P12/CLOSURE.md). PR #51 remains open. No release or P13.

### P12 development history
[Owner review and scorecard](P12/OWNER-REVIEW.md) · [Evidence and rollback](P12/evidence/README.md) · [Native progress](P12/progress.json).
Tested app `0db1f4415061aa952ef42e2dc8d45c8e3c0f908f` on docs/blueprint-v1.0 and PR #51. CI 49062795589 and 49062795641 passed. This was the initial review candidate. The closure record above supersedes it.

The entry point for a new Claude Code session. Short on purpose: follow the links for detail and check every SHA
against `git log` before relying on it. No secrets, credentials, preview URLs or customer data are in this file or in Git.

## 1. P11 handover at closure (historical)
| Item | State |
|---|---|
| Development branch | `docs/blueprint-v1.0` · closure records follow the accepted application |
| Approved application and full CI | `9c76f834fbb6a587fa79eb4f4bc7f0cc8b9fb745` · [checks](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49018892017) |
| PR #51 | `docs/blueprint-v1.0` → `main`, **open, not merged**. Merge, deploy and production migrations are owner decisions |
| Merged into the development branch | #55 route loader + WebKit stabilization (`e90630c`), #56 route lifecycle (`a173c19`), #57 widget preview a11y race (`e6210a4`), #58 quality engineering + coverage A–D (`b54651e`) |
| Phases | P0–P9 and P9-R delivered, plus quality engineering (P9-Q). Per-phase SHAs and evidence: `STATE.md` |
| **Previous phase** | **P11_OWNER_APPROVED_AND_CLOSED** · 2026-12-12. The closure record remains intact. |

The owner accepted the six reports, four dashboards, all reviewed functionality and the three UI fixes. [Closure and rollback](P11/CLOSURE.md) supersedes older review and intake notes. Q08 is closed for the product. No automatic phase transition or release. Older operational guidance below is historical where superseded.

## 2. Read first (in this order, targeted)
1. `AGENTS.md` and `CLAUDE.md` (rules, gates, tool routing).
2. This file, then `STATE.md` → "P9-Q", "P10" and "Next"; for P10 work, `P10/START-P10.md`.
3. `RELEASE-READINESS.md` → "External blockers" and "Known limitations".
4. `.claude/skills/labbily-quality-engineering/SKILL.md` before touching tests, timers, fetches, animations or dialogs.
5. The spec for the area in hand (`specs/01`–`11`); for UI also `specs/10-visual-transformation.md` and `p8/EVALUATION.md`.

## 3. Architecture (current)
- **Backend:** Python 3.12, FastAPI (`labbily/main.py` routes and shell), SQLite locally and PostgreSQL on Neon. Migrations in
  `labbily/db.py` (historical baseline v32, see P11 closure for staging). Domain modules: `inbox_workspace.py`, `customer_workspace.py`,
  `flows.py` + `graph_runtime.py` (durable workflow runtime), `agent_*.py` (AI agents, knowledge, retrieval, jobs),
  `campaign_delivery.py`, `task_engine.py`, `wa_widget.py`, `access_policy.py`, `entitlements.py`, `identity.py`.
- **Frontend:** a static SPA with no build step. `labbily/static/app.js` is the shell (routing, role menus, `api()`,
  session); route chunks are loaded on demand by `route-loader.js` (`routeScripts` map, ordered `async=false`, no preload
  hints). Each workspace screen is a module, e.g. `service.js` (inbox), `customers.js` (CRM), `agents.js`, `workflows.js` +
  `workflow-graph.js` + `studio-directory.js`, `wa-widget-builder.js`, `provider-console.js`.
- **Requests, navigation, cancellation** (keep this contract):
  - every GET goes through `api()` with `routeReads.signal`; `beginWorkspaceRoute()` aborts it on each route change;
  - `workspaceCache.read` rejects a superseded caller even if the network answers later;
  - `routeVersion` plus `main.isConnected` checks after each `await` in `renderDashboard`;
  - each route renders into its own cloned `#main`, and `aria-busy` marks the route while it renders;
  - in-app links use `history.pushState`, then `scrollTo(0,0)` and focus `#main` (`preventScroll`);
  - drafts saved on `pagehide` use `keepalive`;
  - session switches announce `identity-pending` before a 401 may redirect.
- **Embeds:** `wa-widget.js` (shadow DOM, the same code in the builder preview and on customer sites), `webchat.js`.

## 4. Design system and shared components
- Design System V2 "Signal": tokens and component rules in `labbily/static/workspace-controls.css`, scoped to
  `body:not(:has(.public-site))`; contrast pairs enforced by `tests/test_design_tokens.cjs`. Base: `workspace.css`,
  `product-identity.css`, motion in `motion.css` + `motion.js` (reduced motion respected everywhere).
- Shared Components V3 (`components.js`, loaded before every workspace route; `ui-components.js`): select/combobox,
  date & time, menu, confirm dialog, drawer (`dialog.v3-drawer`, a bottom sheet below 600px), popover (`.v3-pop`, a sheet on
  phones). Gallery for tests: `/__test__/components`. Icons: one semantic registry (`p8/P8c-iconography.md`).
- Do not edit marketing files (list in `STATE.md` header and `AGENTS.md`).

## 5. RTL/LTR rules
Arabic first (RTL) and English (LTR) everywhere: logical CSS properties (`inset-inline-*`, `margin-inline-*`), `[dir=rtl]`
variants for directional motion, icons that point with the reading direction, `<bdi>` around names and numbers, Arabic
copy for every label and node name. `node scripts/i18n/check.cjs` must pass; skill `labbily-rtl-localization`.

## 6. Fixes to preserve (do not reopen without new evidence)
| Area | Fix | Where |
|---|---|---|
| WebKit pointer stability | instant scrolling by default in tests; specs opt in with `test.use({smoothScroll:true})` | `tests/browser/fixture.cjs` |
| WebKit cancelled-fetch `pageerror` | `page.goto` waits for `aria-busy` to clear | `fixture.cjs`, `route-lifecycle.spec.cjs` |
| Route chunks | ordered loading, no preload reuse | `route-loader.js` |
| Widget preview | skip unchanged renders; Escape closes only the widget panel | `wa-widget-builder.js`, `wa-widget.js` |
| Reduced-motion events (Chromium) | second `MediaQueryList` for reads | `motion.js` |
| Session switch race | `identity-pending` window | `app.js` |
| Clock-dependent policy test | frozen clock | `tests/test_channel_policy.py` |
Full root-cause history (12 classes): `QUALITY-AUDIT.md`.

## 7. Lessons from the engines
- WebKit: smooth scrolling moves the page between press and release; console errors from cancelled fetches become
  `pageerror`; a failed preload is never retried; Linux WebKit has no `navigator.mediaDevices`.
- Firefox runs the tablet layout (820×1180): master-detail inbox and a floating rail, so tests must follow that layout.
- Chromium: `MediaQueryList` change events can be swallowed after a `.matches` read.
- All engines: scan accessibility at rest (reduced motion, or after `getAnimations()` finish), never mid-animation.

## 8. Tests and commands
| Suite | Command |
|---|---|
| Python unit + acceptance | `python -m unittest discover -s tests -v` |
| Node (tokens, i18n helpers) | `node --test tests/test_*.cjs` and `node scripts/i18n/check.cjs` |
| Browser, three engines | `npx playwright test --project chromium-desktop\|firefox-tablet\|webkit-mobile` (locally add `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium`; Firefox and WebKit are installed through `npx playwright install firefox webkit`, with `cdn.playwright.dev` allowed) |
| Accessibility (WCAG 2.2 AA, 168 checks) | `npm run qa:a11y` |
| Visual / performance | `npm run qa:visual`, `npm run qa:lighthouse -- <label> <screens>` |
CI (`.github/workflows/ci.yml`, pull requests only): scope, acceptance, postgres, evidence, browser per project, a
conditional `accessibility` job (interface changes only), and the required `browser` check. Budget: ≤10 targeted
repeats per scenario, then one full CI run.

## 9. Skills, agents and tools (use the minimum)
- Project skills in `.claude/skills/`: `labbily-quality-engineering`, `labbily-qa`, `labbily-ui-engineering`,
  `labbily-rtl-localization`, `labbily-saas-security`, `labbily-task-engineering`, `labbily-widget-engineering`,
  `labbily-workflow-engineering`, `labbily-token-efficiency`, plus the design skills (`frontend-design`, `design-critique`,
  `design-system`, `accessibility-review`, `ux-copy`) and `playwright-cli`. Routing: `CLAUDE.md`.
- Agents in `.claude/agents/`: code-reviewer, code-architect, code-explorer, code-simplifier, silent-failure-hunter,
  pr-test-analyzer, comment-analyzer, type-design-analyzer, playwright-test-planner/generator/healer (healer patched).
- MCP (`.mcp.json`): Playwright MCP, `playwright-test` (Test Agents), Context7.
- Superpowers (optional, not required): enable the "Superpowers" plugin (upstream `obra/superpowers`) from the Anthropic
  plugin directory in Claude settings; the quality skill names which of its skills to use. Details: `AI-TOOLCHAIN.md`.

## 10. Staging and data
- Protected Vercel preview of `docs/blueprint-v1.0` (Vercel Authentication). URL and demo credentials are given in chat
  only. Database `labbily_p9_preview` on the staging endpoint (not production), DML-only runtime role, schema v38 at the P11 review,
  synthetic data only (two tenants, seven users). The preview has no media storage, worker, AI key or Meta tokens.
- Before merging PR #51: remove or review the branch-scoped preview variables (including `LABBILY_PREVIEW_SIMULATION`), the preview pair in `db.pg_url()` and `simulation.preview()`.

## 11. Incomplete, partial or deferred
- Owner decisions: merge of PR #51 and production deployment; production migrations 022–033; Meta app review and live
  channels; payment gateway and referral payouts; Google login (deferred); AI model and pricing changes.
- Partial: website chat (text only, polling); campaigns (WhatsApp templates only); notifications (in-app only); task
  attachments need private storage and scanning approval.
- Operations: scheduled production workflows on `main` are failing (health, queue health, retention, backup). Recorded in
  `OPERATIONS-OBSERVATIONS.md`, not investigated; an operational audit needs owner authorization.
- Housekeeping: the temporary branch `claude/diag-gallery-webkit` could not be deleted from the agent session (refused by
  the proxy); the owner can delete it on GitHub.

## 12. Resuming
1. `git fetch` and check `origin/docs/blueprint-v1.0` against the "Last update" line in `STATE.md`; read `git log` since.
2. P10 commits go directly on `docs/blueprint-v1.0` (owner directive, see `CLAUDE.md`); other approved batches use one PR into it.
3. P10: follow `P10/START-P10.md` and `ltees.py status`/`context` (binding scope `P10/MASTER-ORIGINAL.md`); route UI work
   through `frontend-design` + `labbily-ui-engineering` + `labbily-rtl-localization`, with `labbily-quality-engineering` for tests.
4. Never: merge into `main`, deploy, run production migrations, touch production infrastructure or marketing files, or
   weaken a test.
