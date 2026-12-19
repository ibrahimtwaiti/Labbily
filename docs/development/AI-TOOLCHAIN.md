# Labbily AI development toolchain (P8-SETUP)

Set up on 2026-12-04 on `docs/blueprint-v1.0` (Claude Code cloud). This file records what is installed, where it comes from, how it is used, and what was proven to work. `CLAUDE.md` holds the short routing table that sessions load. Update this file when a tool, version or status changes.

## Inventory
| Tool | Kind | Source (pinned) | Licence | Scope / location | Status |
|---|---|---|---|---|---|
| Frontend Design | Skill | `anthropics/skills@6e83444` `skills/frontend-design` | see its `LICENSE.txt` | project: `.claude/skills/frontend-design/` | Installed & Verified (loads in a new session, see Verification) |
| MCP Builder | Skill | `anthropics/skills@6e83444` `skills/mcp-builder` | Apache-2.0 | project: `.claude/skills/mcp-builder/` | Installed & Verified (loads in a new session) |
| Labbily QA | Skill (project-authored) | this repository | project | `.claude/skills/labbily-qa/` | Installed & Verified (loads in a new session) |
| PR Review Toolkit | Subagents + command | `anthropics/claude-plugins-official@e599fbc` `plugins/pr-review-toolkit` v1.0.1 | Apache-2.0 (`.claude/agents/LICENSE-pr-review-toolkit`) | project: `.claude/agents/*.md` (code-reviewer, silent-failure-hunter, pr-test-analyzer, comment-analyzer, type-design-analyzer, code-simplifier), `.claude/commands/review-pr.md` | Installed & Verified (agents and command listed in a new session) |
| Code Review | Built-in skill | Claude Code | — | `/code-review` | Built-in & Available |
| Code Simplifier | Built-in skill + subagent | Claude Code `/simplify`; toolkit `code-simplifier` agent | — | built-in / project | Built-in & Available |
| Security Review | Built-in skill | Claude Code `/security-review` | — | built-in | Built-in & Available |
| security-guidance plugin | Plugin (hooks) | `claude-plugins-official/plugins/security-guidance` | Apache-2.0 | — | Not Required: hooks run on every prompt and edit, pip-install at each session start and add a model review on every stop (recurring cost). `/security-review` covers the need on demand |
| Playwright MCP | MCP server (stdio) | npm `@playwright/mcp@0.0.86` (bundles Playwright 1.66 alpha) | Apache-2.0 | project: `.mcp.json` → `playwright` | Installed & Verified (protocol smoke) |
| Playwright Test + CLI | Testing library / CLI | npm `@playwright/test` 1.56.1 (lockfile; CI image `v1.56.1-noble`) | Apache-2.0 | devDependency, `playwright.config.cjs`, `playwright.qa.config.cjs` | Installed & Verified |
| Playwright agent CLI | CLI + skill | npm `@playwright/cli@0.1.25` (Apache-2.0, bundles Playwright 1.66 alpha); skill written by its own `playwright-cli install --skills` | Apache-2.0 | skill: `.claude/skills/playwright-cli/`; binary not in `package.json` (keeps the CI lockfile and `@playwright/test` 1.56.1 untouched): `npm i --prefix <scratch> @playwright/cli@0.1.25`, or `npx -y @playwright/cli@0.1.25` | Installed & Verified (P9-R-SETUP: `--help`, `open` + `snapshot` + `close` on a page; uses `/opt/pw-browsers/chromium`) |
| Playwright Test Agents | Subagents + MCP server (stdio) | `npx playwright init-agents --loop=claude` from `@playwright/test` 1.56.1 (the pinned version) | Apache-2.0 | project: `.claude/agents/playwright-test-{planner,generator,healer}.md`, `.mcp.json` → `playwright-test` (`playwright run-test-mcp-server`). Patched: healer stops after 3 attempts and never uses `test.fixme`/waits; seed is an existing `.spec.cjs` (no `seed.spec.ts` added); `.mcp.json` merged, not overwritten | Installed & Verified (MCP `tools/list`: planner/generator/test_run/test_debug tools) |
| Design skills (P9-R) | Skills | `anthropics/knowledge-work-plugins@93a4bd1` `design/skills/{design-critique,design-system,ux-copy,accessibility-review}`. The brief's `design-system-management` and `ux-writing` are named `design-system` and `ux-copy` upstream | Apache-2.0 (`.claude/skills/LICENSE-knowledge-work-plugins-design`) | project: `.claude/skills/<name>/`; local note appended (no connectors, WCAG 2.2 AA, Signal tokens); the CONNECTORS.md link removed; no connectors installed | Installed & Verified (listed and loaded in the session that installed them) |
| Feature Development agents | Subagents | `anthropics/claude-plugins-official@0222014` `plugins/feature-dev/agents/{code-architect,code-explorer}.md` | Apache-2.0 (`.claude/agents/LICENSE-feature-dev`) | project: `.claude/agents/`. Its `code-reviewer` is not copied (name clash with the toolkit's, same purpose); the `/feature-dev` command is not copied (full cycle not wanted per change) | Installed |
| Skill Creator | Skill | Built into this Claude Code account (`anthropic-skills:skill-creator`, same content as `claude-plugins-official/plugins/skill-creator`) | Apache-2.0 | not vendored | Used once in P9-R-SETUP to author the Labbily skills (no eval loop) |
| Labbily engineering skills | Skills (project-authored) | this repository | project | `.claude/skills/labbily-{ui-engineering,rtl-localization,workflow-engineering,task-engineering,widget-engineering,saas-security,token-efficiency}/` | Installed (see Verification) |
| Visual regression | Playwright `toHaveScreenshot` | `tests/qa/visual.spec.cjs`, `scripts/qa/visual-baseline.sh` | — | baselines ignored by Git | Installed & Verified |
| axe-core | Testing library | npm `@axe-core/playwright@4.14.1` (axe-core 4.14.1) | MPL-2.0 | devDependency, `tests/qa/a11y.spec.cjs` | Installed & Verified |
| Lighthouse | Testing library / CLI | npm `lighthouse@13.7.0` (Node ≥ 22.19) | Apache-2.0 | devDependency, `scripts/qa/lighthouse.mjs` | Installed & Verified |
| Context7 | MCP server (HTTP) | `https://mcp.context7.com/mcp` (Upstash, hosted) | MIT client; hosted service | project: `.mcp.json` → `context7` | Installed & Verified (protocol smoke; works without an API key, under anonymous rate limits) |
| 21st | MCP server (HTTP) | `https://21st.dev/api/mcp` (21st.dev, hosted; UI components, themes, landing-page sections, design-rule `check`) | hosted service | project: `.mcp.json` → `21st`, header `x-api-key: ${API_KEY_21ST:-proxy-injected}` | Installed & Verified 2026-12-17 (`initialize` ok; `tools/list` → `find`, `show`, `create`, `check`, `more`; usage check: free plan, 21st AI off, so `create` is unavailable) |

Dev tools are devDependencies only. The production runtime is Python on Vercel. Vercel deploys `main` only and does not bundle Node packages into the app.

## Project configuration
| File | Purpose |
|---|---|
| `CLAUDE.md` | Refers to `AGENTS.md`, which Claude Code loads on its own; an `@AGENTS.md` import loaded it twice and was removed. Adds resume steps, the tool routing table, the token economy and safety rules |
| `.claude/settings.json` | Enables the project MCP servers `playwright`, `context7` and `21st`. Allows the read-only and test commands, and denies reading `.env*`, force pushes and `vercel --prod`. Registers the P10 policy-guard `PreToolUse` hook (`tools/ai-engineering/policy_guard.py`) |
| `.mcp.json` | `playwright` runs headless, isolated and sandbox-less, pinned to 0.0.86, with `--executable-path ${PLAYWRIGHT_MCP_EXECUTABLE:-/opt/pw-browsers/chromium}`, viewport 1440×1000 and output in `.playwright-mcp/`. `context7` and `21st` run over HTTP; `21st` reads its key from `API_KEY_21ST` and otherwise sends a placeholder that the cloud proxy replaces |
| `.claude/skills/`, `.claude/agents/`, `.claude/commands/` | Vendored official skills and agents (pinned above) plus the `labbily-qa` and `labbily-quality-engineering` skills |
| `playwright.qa.config.cjs`, `tests/qa/` | QA suites: Chromium desktop 1440×1000, tablet 820×1180 and Pixel 7. Reports go to `qa-reports/` |
| `package.json` scripts | `qa:a11y`, `qa:visual`, `qa:visual:baseline`, `qa:lighthouse` |
| `.gitignore` | `.playwright-mcp/`, `qa-reports/`, `tests/visual/__screenshots__/`, `.claude/settings.local.json` |

Environment requirements outside Git:
- The cloud environment must allow `mcp.context7.com` and `context7.com`. These were added to the owner's Default environment with approval on 2026-12-04.
- The cloud environment must allow `21st.dev`, and its 21st API key is saved there as a network secret for `21st.dev` (header `x-api-key`), which the proxy injects. Both were added to the owner's Default environment with approval on 2026-12-17. Locally, export `API_KEY_21ST` instead; never commit the key.
- Package registries must be allowed (npx fetches `@playwright/mcp`).
- Outside this container, set `PLAYWRIGHT_MCP_EXECUTABLE` and `PW_CHROMIUM_PATH` to a local Chromium, or run `npx playwright install chromium`.

## When each tool is used
The routing table in `CLAUDE.md` is the authority. In short:
- `frontend-design` for every UI task.
- Playwright MCP to inspect and debug interactively; Playwright Test to prove behaviour.
- `qa:visual` plus `qa:a11y` for redesigns.
- `qa:lighthouse` on both revisions for performance claims.
- `/code-review` on each workpack diff.
- `/security-review` for sensitive surfaces.
- Context7 for library details, matched to the installed version.
- `mcp-builder` only when an MCP server is the right design.
- `/review-pr` at the end of a phase.

## Quality workflow (failures, flakes, async code)
1. `labbily-quality-engineering` skill first: its known root-cause classes and `docs/blueprint/v1.0/QUALITY-AUDIT.md`.
2. Evidence once (job log grep or the `browser-report-<project>` trace), one local repro on the failing project, one probe.
3. Regression test that fails on the old code, then the fix at the owning layer (product → fixture → spec).
4. ≤10 targeted repeats per affected project, then one full CI run. Stop and report after two refuted hypotheses.
5. Agents only where they add something: `playwright-test-healer` for mechanical repairs, planner/generator for new
   coverage, `silent-failure-hunter` for catch/fallback changes, `pr-test-analyzer` for coverage, `code-architect` for a
   shared-layer design question, `code-simplifier` after the fix. Superpowers skills when the plugin is enabled.
6. CI: the `accessibility` job runs the full `qa:a11y` matrix only for interface changes (the `scope` job's `interface`
   output) and is part of the required `browser` check.
7. Superpowers is optional and not installed in the repository: enable the "Superpowers" plugin (upstream
   `obra/superpowers`, Anthropic plugin directory) in Claude settings when wanted. Nothing depends on it.

## Verification results (2026-12-04, cloud container, synthetic data)
| Check | Evidence |
|---|---|
| Playwright MCP | Started from `.mcp.json`, MCP `initialize` → server "Playwright 1.66.0-alpha", 25 tools, `browser_navigate` returned a page snapshot, `browser_close` ok |
| Context7 | `initialize` ok, `tools/list` → `resolve-library-id`, `query-docs`; `resolve-library-id("playwright")` → `/microsoft/playwright` |
| axe-core | `npm run qa:a11y` across 168 checks (14 screens × ar/en × light/dark × 3 viewports): 150 pass, 18 fail on real "serious" findings (`target-size` on `/login` ×12; `scrollable-region-focusable` on campaigns and workflows ×6). These are fixed in P8l, not hidden |
| Visual regression | 168 baseline screenshots of the pre-P8 UI at `423c91d`, then a second run 168/168 identical (stable masks and fixture) |
| Lighthouse | `qa:lighthouse pre-p8` (desktop, simulated throttling, median of 3): see the baseline table below. The runner checks that it audited the intended screen, not the login page |
| Playwright Test | Existing suites unchanged; the QA suites run through it |
| Skills, agents, command, MCP in a new session | Fresh cloud session on `988d2ec` (read-only check): `frontend-design`, `mcp-builder` and `labbily-qa` listed, and `labbily-qa` invoked; all six toolkit agents listed; `/review-pr` available; Context7 `resolve-library-id` → `/microsoft/playwright`; Playwright MCP `browser_navigate` returned a snapshot (it connects a few seconds after start); `CLAUDE.md` and `AGENTS.md` both loaded |

### Pre-P8 lab baseline (Lighthouse 13.7, desktop, warm signed-in session, local fixture)
| Screen | Perf | A11y | LCP ms | CLS | TBT ms | Scripts | JS KB (decoded) | CSS KB | Requests |
|---|---|---|---|---|---|---|---|---|---|
| home | 98 | 100 | 1071 | 0.001 | 0 | 10 | 192 | 144 | 36 |
| inbox | 97 | 98 | 1178 | 0.001 | 0 | 13 | 282 | 144 | 41 |
| contacts | 98 | 98 | 1073 | 0.001 | 0 | 12 | 217 | 144 | 39 |
| workflows | 98 | 98 | 1068 | 0.001 | 0 | 14 | 271 | 144 | 41 |
| agents | 98 | 100 | 1068 | 0.001 | 0 | 12 | 245 | 144 | 37 |
| reports | 98 | 100 | 1069 | 0.001 | 0 | 12 | 203 | 144 | 39 |
| settings | 98 | 100 | 1061 | 0.001 | 0 | 12 | 240 | 144 | 36 |

These are lab numbers from one container, not Vercel CPU, Neon compute or field Web Vitals. Compare them only against a run of the same command on the same kind of machine.

### P9-R-SETUP verification (2026-12-05)
- Design skills: the session's skill list picked up `design-critique`, `design-system`, `ux-copy`, `accessibility-review` and `playwright-cli` right after they were written.
- Labbily skills: see STATE.md (P9-R-SETUP) for the load result. A SKILL.md on disk is not taken as proof of loading.
- `playwright-cli`: `--help` lists the commands; `open data:…`, `snapshot` (accessibility tree with refs), `close` ran headless in the cloud container.

## P10 — LTEES and runtime plugins (2026-12-05)
Code: `tools/ai-engineering/` (README there lists commands). Tests: `tests/test_ltees.py` (25 tests; throwaway git repos, no network or model).

### Adopted
| Tool | Status | Evidence |
|---|---|---|
| `ltees.py status` / `context --files` | Verified | resume preflight in a new process; context 10–17 KB per workpack |
| Incremental index (`index`, `find`, `deps`) | Verified | 444 files: cold 142–168 ms, warm 23 ms with 444/444 reused; one edited file re-parsed; parser change invalidates the cache |
| Test selection + structured reports (`select`, `test`) | Verified | real failure surfaced as one line with the test name; it found a real collision bug in its own report names (fixed) |
| Transcript usage tracker (`usage --transcript`) | Verified | counts once per API response. Streamed entries repeat the message id: on this session's transcript a naive per-line sum over-counted by 2.4–3.0× depending on the counter (measured on the same file) |
| Policy guard hook (`policy_guard.py`) | Verified live | the running client picked it up from `.claude/settings.json` and denied a real command; a fresh `claude -p` child also ran it (see below) |
| Fresh headless sessions (`session_manager.py`) | Verified (pilot) | three bounded `claude -p` sessions in this cloud container |

### Fresh-session pilot (`claude -p`, Claude Code 2.1.337, cloud container)
| Run | Task | Turns | Input | Output | Cache write | Cache read | Reported cost |
|---|---|---|---|---|---|---|---|
| 1 | `ltees.py next` → answered `wp00` | 2 | 4 | 134 | 41 145 | 40 903 | $0.34 |
| 2 | guard probe (project settings only) | 2 | 4 | 356 | 24 038 | 57 929 | $0.21 |
| 3 | guard probe (`--settings` hook file) | 2 | 4 | 581 | 147 | 81 822 | $0.03 |

Findings: a new session costs about 41k cache-write tokens to start, and later sessions in the 1-hour cache window reuse that prefix (run 3: 147). An untrusted workspace ignores the project `permissions.allow` rules in `-p` mode, so the runner passes an explicit `--allowedTools` list; hooks still run there, and the runner also passes them through `--settings`. "Reported cost" is the CLI's own figure and is not an invoice; on this plan usage counts against the subscription quota. The cloud runtime's auto-mode classifier also refused one probe (asking a child to read a secrets file): a second, independent layer.

### Measured context reduction (same machine, same commit)
| Way to orient a session | Bytes |
|---|---|
| Before: AGENTS, CLAUDE, STATE, START-P10, EXECUTION-POLICY, AI-TOOLCHAIN, MASTER-ORIGINAL, workpacks.json, LTEES README read in full | 152 412 |
| After: `ltees.py status` + `ltees.py context --files` (wp00) | 17 654 (11.6 %) |
| Per-workpack context incl. working set, against the 56 993-byte specification | 10 424–17 370 (18–31 %) |
| Test output read: LTEES suite with `-v` vs `ltees test` summary | 2 883 vs 174 |

These are byte counts, not tokens; no tokenizer was called. The session that built WP-00 is measured with `usage --transcript auto` and reported in STATE.md. No saving percentage for whole workpacks is claimed: that needs comparable workpacks run both ways.

### Runtime plugin inventory
See `docs/blueprint/v1.0/P10/INTAKE.md`. In short: Engineering 1.2.0 and Design 1.2.0 skills available, their MCP connectors blocked by the network policy; Superpowers 7.0.2 (MIT, one SessionStart hook); no Product Management or Data plugin in this account; Vercel and Neon MCP connected (Neon in write mode) and fenced to reads by the guard; Cloudflare Workers Bindings MCP is deprecated and unused.

### Gate lifecycle (2026-12-06)
States: implementation committed → verification running (frozen candidate) → quality gate passed (report on the candidate SHA, tree unchanged during the run) → accepted (`ltees checkpoint`). `ltees candidate --base REF` freezes HEAD and the selected suites; `ltees test --candidate` refuses a dirty tree and marks a report `invalidated` if the tree changes while it runs; `checkpoint` rejects a report whose SHA is stale for the suites it covers. Docs-only commits keep evidence valid; tooling changes select the Python suite and do not.
Verified environment behaviour (cloud container): a background Bash command notifies once on exit; a Monitor notifies on matching lines and again on expiry (redundant with the exit notice, so one background command per gate is the rule); ScheduleWakeup works only under `/loop`. The Stop hook is environment-managed and requires pushing commits at turn end, so pushes are recovery points, not acceptance.
Measured on the P10.2–3 gate: the six suites ran unattended in 47 min (Python 109 s, Chromium 637 s, Firefox 677 s, WebKit 977 s, axe 426 s) and produced one completion notice. Usage counters of the active session window (`ltees usage --by-workpack`, local transcripts): 240 API responses, 244 tool calls, 146 k output tokens, 0.46 M cache-creation and 54.5 M cache-read tokens. `repeated_file_reads` counts only the Read tool, so re-reads through `sed` are not in it; counters a transcript does not report are omitted, not zero. Known parser gap: the `qa:a11y` line reporter's cursor codes hide its counts ("no counts parsed"); the log showed 168 passed.

1. `npm ci` installs the pinned dev tools. The skills, agents, command and MCP config come with the checkout.
2. Check that `/mcp` lists `playwright`, `context7` and `21st`. If not, approve the project servers and confirm the network allowlist above.
3. Set `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium` in the cloud container.
4. Visual baselines are not in Git. Recreate them with `npm run qa:visual:baseline -- <ref>`: for P8 the reference is `423c91d` (pre-P8), and later the previous accepted workpack.

## Updating tools
- Change one tool at a time and pin the exact version or commit.
- Read its release notes, and Context7 for API changes.
- Rerun its smoke check from the table above and update this file and `STATE.md`.
- Keep `@playwright/test` aligned with the CI image tag.
- Never use `@latest` in shared configuration.
- Re-vendor skills and agents by copying from a newer commit and recording that commit here.

## Security
- MCP servers get no credentials in Git. The one exception is the 21st API key: the cloud proxy injects it as a network secret, or a local `API_KEY_21ST` supplies it.
- 21st receives UI code passed to `check` and the search prompts. Do not send secrets, customer data or private business logic; component code taken from 21st is adapted to the Signal design system, not pasted in as-is.
- Playwright MCP runs isolated, with an in-memory profile and no saved session, against local or fixture URLs. Do not sign it into real customer workspaces or production.
- Context7 receives only library names and documentation queries. Never send code containing secrets or customer data.
- The vendored agents and skills are plain Markdown and scripts from Anthropic's repositories. Review the diff when re-vendoring.
