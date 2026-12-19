# Labbily LTEES — local development tools

Python 3.12+ standard library only. Development tooling, never part of the SaaS runtime: no new dependencies, services, cloud resources or workflow triggers. AGENTS.md, CLAUDE.md, the quality skill, QA scripts and CI stay authoritative. Measured results and limitations: `docs/development/AI-TOOLCHAIN.md` (LTEES section).

## Resume in a fresh session (the whole protocol)
```sh
python tools/ai-engineering/ltees.py status              # branch, remote relation, dirty tree, checkpoints, next task
python tools/ai-engineering/ltees.py context --files     # shared policy + active workpack + gates + working set
```
`status` exits non-zero on a wrong branch, a diverged remote, a changed specification or a checkpoint missing from history. Stop there; never reset or force-push to get past it. Read only the files the working set lists, using `deps`/`find` to go further.

## P11 Revision 3 intake in Codex

Run `python tools/ai-engineering/ltees.py stage-p11 /path/to/Labbily-P11-Revision-3.zip` from `docs/blueprint-v1.0`. The command verifies the original bytes against the approval in STATE.md before unpacking into an ignored, private directory. It prints the digest and path to START-P11.md. It refuses to overwrite an existing review. Read that entry point and the owner references before integrating reviewed files. Keep raw media and private material outside Git.

Check the phase returned by `status`. Staging leaves the pointer and previous checkpoints intact. Once the approved P11 plan is active, use `next` and `context --files`, run the affected suites, then use `candidate`, `test --candidate`, `evidence` and `checkpoint` against each workpack's actual gates. Continue to the next ready workpack on acceptance. Stop for final owner parity approval at Q08. Codex can run these commands directly without a Claude session.

## Commands
| Command | What it does |
|---|---|
| `validate` | every specification line is mapped; dependencies are ordered |
| `next` / `context [--include skills\|quality] [--files] [--budget N]` | next dependency-ready workpack / its selective context. Stable policy comes first (cache-friendly prefix). `--files` adds paths, skills, candidate plugins and the model/effort hint from `P10/context-map.json`. The size goes to stderr; above the budget it warns, it never truncates |
| `status [--no-fetch]` | deterministic resume preflight (see above) |
| `index` / `find TERM` / `deps PATH` | incremental index in `.ltees/index.json` (ignored): files keyed by git blob id, Python/JS symbols with line numbers, FastAPI routes, API calls, `/app/` routes, `routeScripts` and `loadScripts` chunk maps, SQL tables, CSS variables, Markdown headings. Only changed files are re-parsed; a parser change invalidates the cache. `deps` gives direct and transitive importers and linked unit, route and browser tests |
| `select [--base SHA] [--closure]` | concrete commands for the changed files (working tree by default). Direct importers for iteration, `--closure` for the transitive set; schema changes and unclassified files select full suites; static chunks map to specs through routes, with a full-suite fallback. Phase gates still run everything |
| `test [--base SHA] [--closure] [--all] [--label L]` | runs the selection (or full Python + Node with `--all`), keeps full logs in `qa-reports/ltees/` and prints a few summary lines with counts and failing test names. Writes a JSON report bound to HEAD and the dirty flag |
| `candidate --base SHA [--add NAME::COMMAND]` | freezes a clean committed revision and its gate-level (`--closure`) selection in `.ltees/candidate.json`; `--add` appends suites the file selection cannot infer (other engines, `npm run qa:a11y`) |
| `test --candidate --label TASK-gate` | runs the frozen selection; refuses when HEAD or the tree differ from the candidate. The report records the tree state before and after; any change during the run marks it `invalidated` |
| `test --candidate --detach [--retries N] [--timeout S]` | starts the gate as a detached process (own session and process group) and returns a run id at once; the same candidate and label already running is reused, not started twice. State: `.ltees/runs/<id>.json`; one completion event per run in `.ltees/events.jsonl` (idempotent by id). `--retries` (max 2) applies only to timeouts and crashes, never to failing tests |
| `wait [RUN] [--timeout S]` | blocks in the script until the run is terminal, then prints the compact summary once. A run whose candidate or HEAD moved is reported `stale`; a second wait on the same completion prints `already delivered` (one line); a run whose process died is marked `crashed` |
| `runs` / `stop RUN` | list runs (recovering dead ones) / terminate a run's process group and record `stopped` |
| `evidence TASK --gate "GATE=REF" ... [--metric K=V]` | writes `.ltees/evidence/TASK.json` with the exact gate strings (unknown or missing gates are refused); `{report}` in a reference becomes the newest clean passing `TASK-gate` report still valid at HEAD |
| `report PATH` | failing suites only: failing test names, short excerpts (traceback, Playwright error, the first lines when no counts parsed) and the log path. Passing logs are never printed |
| `usage --transcript auto [--since T] [--until T]` / `usage RESULT.json` | token counters from the Claude Code transcript (one count per API response, subagents included) or a `claude -p --output-format json` result. A counter no response reported stays absent (unknown is not zero) |
| `usage --by-workpack` | the same counters for each checkpoint window across every session transcript of the project, with sessions, tool calls, repeated `Read` calls of one file, ltees test runs and reruns (same label). `Bash` reads are not counted as reads |
| `checkpoint TASK EVIDENCE.json` | records the next workpack only: clean tree, evidence for HEAD, `status: passed`, no blockers, every gate referenced. `report:<path>` references are verified (clean passing run on this history) and summarised in `progress.json` |
| `reconcile --reason TEXT` | adopts an edited plan or specification: keeps checkpoints whose workpack text and gates are unchanged, reopens the rest and their dependants, keeps the old evidence under `superseded` |
| `matrix` | line-level traceability; rows of attested workpacks carry the checkpoint SHA |
| `inventory` | project skills, agents and config presence (not proof of runtime availability) |

## Lifecycle (what each state means)
| State (`status` → `lifecycle`) | Meaning | Allowed |
|---|---|---|
| implementation committed | commits since the last checkpoint, no valid gate report | targeted `ltees test`; push (a recovery point, **not** acceptance) |
| verification running | a `test` run holds `.ltees/running.json` (cleared when it ends; a dead PID is ignored) | no edits to files in its scope; wait for the one completion notice, no polling |
| verification pending | a gate report exists but a later commit re-selects one of its suites | fix forward, refreeze the candidate, rerun |
| quality gate passed | a clean passing `TASK-gate` report whose evidence later commits did not invalidate (docs, ADRs and STATE do not) | checkpoint |
| accepted | the checkpoint is in `progress.json` | next workpack |

Pushing early is safe because acceptance is only the checkpoint: the environment's Stop hook asks for unpushed commits to be pushed at the end of a turn, and those pushes are recovery points. Reports keep their value across unrelated commits: `evidence_status` re-runs selection on the files changed since the report and expires it only when one of its suites would be selected again; a checkpoint refuses a stale report.

## Event-driven gates (who does what)
Scripts own deterministic work: running suites, watching processes, exit codes, report aggregation, evidence
validation, candidate checks, duplicate filtering, workpack eligibility. The model is activated for reasoning only.
- Start a gate with **one** background command (`test --candidate --label T-gate`, or `--detach` followed by one
  background `wait`). Its single completion notice is the activation; never add a Monitor or a polling loop on the same
  run, and never send progress messages while nothing changed. A notice for a superseded run is answered by `wait`
  with `stale` and needs no action.
- On failure read `report PATH` (failing tests and excerpts), not the log; follow the quality-engineering protocol.
- On pass: `evidence T --gate ...` → `checkpoint T .ltees/evidence/T.json` → commit `progress.json` → `status` → push.
- Verified in this Claude Code environment (2026-12-06): a background Bash command re-invokes the session once when it
  exits; a Monitor notifies on each matching line and also when it expires (expired watches produced the stale
  notices); scheduled wake-ups are only available in `/loop` mode, so a gate is not resumed without an active session.

## Checkpoint protocol
1. Implement, run `ltees.py test` (targeted), review the diff, commit.
2. Freeze and gate: `ltees.py candidate --base <last checkpoint sha> [--add ...]`, then `ltees.py test --candidate --label <task>-gate` in one background command. Do not edit files while it runs.
3. Write the evidence JSON outside the checkout (scratch directory). Use the exact gate strings from `next`; point test gates at `report:qa-reports/ltees/<file>.json`, and others at CI run ids, ADRs or documents. No credentials, customer data, private preview links or raw logs.
4. `ltees.py checkpoint TASK evidence.json`, then commit `progress.json` separately (avoids a self-referencing SHA) and push after `status`.

```json
{"task": "<id>", "sha": "<full HEAD>", "status": "passed", "blockers": [],
 "gates": {"<gate>": "report:qa-reports/ltees/<run>.json", "<gate>": "ADR path, CI run id or document"},
 "metrics": {"optional": "usage or measurements"}}
```
A report check proves a clean passing run happened on this history; attestations other than reports still need independent review and CI.

## Policy guard (`policy_guard.py`)
A `PreToolUse` hook registered in `.claude/settings.json` for Bash, file tools and the Vercel, Neon and Cloudflare MCP servers. It denies pushes to any branch but `docs/blueprint-v1.0`, force/delete/mirror pushes, merges and new PRs (including `gh api` field-implied POSTs), production Vercel actions and env pulls, hosted connection strings on a command line, production migrations, `.env` reads, package publishing and live payment/Meta/paid-model APIs. MCP: read tools pass, writes and secret-revealing reads are denied; `run_sql` and Neon branches ask. It asks before preview deploys, remote `psql` and hard resets to a remote ref. **Protected Preview deployment (P10.14, owner-approved 2026-12-09):** `mcp__Vercel__create_deployment` is the one Vercel write that can reach the owner as a question instead of a refusal. The request must hold only `teamId` and a body of `name`, `project` and `gitSource`. Any `target` (so no production or staging alias), custom environment, redeploy id, `withLatestCommit`, files, project settings, metadata or `forceNew` is refused. The project, team and name must be the existing Labbily ones. The source must be this GitHub repository, `docs/blueprint-v1.0` and a full 40-hex SHA. That SHA must equal the owner-authorized one in `docs/blueprint/v1.0/P10/staging-authorization.json`, read from the committed HEAD; a working-tree edit does not count. GitHub must show it on the branch with every required check `success`. If the record, git or GitHub cannot be read, the call is refused (fail closed). Every other Vercel write (settings, env, aliases, domains, protection, deletions, promotions, purchases) stays refused. Tests: `PolicyGuardTest` in `tests/test_ltees.py`. Malformed input fails closed. It scans the whole command text, so a forbidden literal inside a quoted argument is also refused: pass such text through a file. It is one layer, not a sandbox.

## Fresh sessions (`session_manager.py`)
Default is a dry run. `--handover` prints the prompt for a new session (any client). `--execute --isolated-environment-confirmed [--max-sessions N] [--max-budget-usd X]` starts one headless `claude -p` session per workpack from a clean, non-diverged checkout, with the guard hook passed through `--settings`, an explicit tool allow-list (no permission bypass), the context-map model/effort hints, and outcome classification (passed, quota, turn limit, error). It stops on anything but a new valid checkpoint, logs usage to `.ltees/sessions.jsonl`, and never pushes, merges, deploys or retries on its own.

The P11 pointer loads the original Revision 3 graph with read_plan. It concatenates workpack text in order, preserving exact line offsets via each range, and fingerprints task-specific requirements and references. Use phase-prefixed gate labels such as P11.0-gate. A checkpoint requires the current plan fingerprint and matching report label. P10 has its original graph, runner defaults, progress and guard. The owner reserved video-dependent checks for final review. Use written references only.

### P12 on PR #51

After explicit owner start, verify PR head, branch, P11 acceptance, clean checkout, no other writer or active run and run the package validator and LTEES tests. From the committed P11 pointer run `python tools/ai-engineering/ltees.py activate-p12`. This checks both prior checkpoint graphs and writes native progress before switching the pointer. Commit both files together. To suspend, stop any active gate and commit only the pointer back to P11. Preserve progress and evidence, archive inactive private candidates, and use the same activation command to resume after authorization. Never edit historical graphs or hashes.

Use `status`, `context --files --budget 25000` and `select`. Freeze once per gate, with extra suites when needed. P12 uses .ltees/p12.json and requires a nonempty clean candidate report at the actual HEAD with matching plan and TASK-gate label. An explicit specification reconciliation supersedes all P12 checkpoints because the entire plan is bound. Use the existing evidence and checkpoint commands. Keep reports private. No P10 Preview record applies. Only a separately committed P12/staging-authorization.json under the exact-SHA protocol can reach the confirmation step.
