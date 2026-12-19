# Marketing site (`marketing/`): mandatory 21st design workflow

Owner directive, 2026-12-17. Applies to every Claude Code session that touches `marketing/` or `docs/blueprint/v1.0/P14/`. It adds to the root `CLAUDE.md`, `AGENTS.md` and `docs/blueprint/v1.0/P14/` (START, PARALLEL, TOOLS, QA), which stay in force. It does not apply to P13, `labbily/`, the platform backend or the workspace UI. Where `P14/TOOLS.md` says to fall back to local design when 21st is missing, this file wins.

## Scope
Any task on: UI/UX design, landing pages, hero sections, interactive components, animated integrations, channel networks, backgrounds and gradients, motion design, visual effects, product showcases, responsive components.

## Workflow (in order, before any design code)
1. **Readiness.** Confirm that the 21st MCP tools (`mcp__21st__*`: `find`, `show`, `check`, `more`, `create`) are loaded, and make one real call (`more {tool: "get_usage"}`). Record the plan, whether AI is on, and the free code fetches left.
2. **Call 21st first.** Use the right tool for the task before writing design code: `find` for references, `show` when the owner should pick, `find {id}` only for a result that will be adapted, `create` only if the account has 21st AI.
3. **Search.** One screen, section or component per query, naming the product kind ("omnichannel inbox channel network"), without style words. Search Sites and components.
4. **Evaluate.** Judge previews against the approved identity (`design-system/MASTER.md`, `assets/css/tokens.css`), performance (no heavy runtime, no new framework) and responsiveness (RTL/LTR, mobile). Compare at least three. Drop broken or generic ones.
5. **Select and adapt.** Take structure and behaviour, not another brand's look, copy or logo. Rewrite in the site's stack: static HTML built by `build.mjs`, `src/*.mjs`, `assets/css`, vanilla `assets/js/site.js`. No React or other library just to use an example. Check the licence and record it in `P14/COMPONENTS.json`.
6. **Implement** without copy-paste or unneeded dependencies. Reuse `product.mjs` / `showcase.mjs` primitives and the shared `player`.
7. **Test** visually and functionally across chromium, firefox and webkit (`marketing/tests`, `P14/QA.md`): reduced motion, RTL/LTR, mobile, no overflow. Run 21st `check` on changed UI files only when the owner allows sending those files (the default under `P14/TOOLS.md` is no).
8. **Document** in the work pack's evidence file: each 21st tool called, the query or id, the results used (name, source, link), what was taken from each, what was rejected and why, and the call count.

## Enforcement
- Mentioning 21st in a report is not evidence. Only a real tool call with a recorded result counts.
- Do not start design implementation before step 1 passes.
- If the connection or sign-in fails: stop the affected design work pack, report the exact error to the owner, and do not retry the failing sign-in. Work outside design may continue.
- Do not replace 21st with hand-made design without the owner's approval.
- Never invent 21st results, components, ids or links.

## Token economy
- Targeted queries; reuse earlier results recorded in evidence when they still fit.
- Fetch code (`find {id}`, metered: 2 a day on the free plan) only for the one result you will adapt.
- Do not import whole libraries or components; do not build several full versions to compare. Take the best fit and refine it.
- Stay within the call budget in `P14/TOOLS.md` and record the actual count.
