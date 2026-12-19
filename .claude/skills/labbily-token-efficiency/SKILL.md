---
name: labbily-token-efficiency
description: How to work on Labbily with minimal wasted context. Use when planning a multi-step workpack, resuming from STATE.md, or when a session starts re-reading large files, running full suites repeatedly, or spawning several reviewers for the same diff. The short rules are already in CLAUDE.md; open this only when planning.
---
# Labbily token efficiency
- Resume from `docs/blueprint/v1.0/STATE.md` + `git log`; never re-analyse finished workpacks or reference material (Flovoo study, images).
- Locate with `grep -n`, read line ranges; the static JS is dense, so read the function, not the file.
- Review with `git diff` of the workpack only.
- While working: affected unit tests (`python -m unittest tests.test_x`) and one browser spec (`npx playwright test tests/browser/x.spec.cjs --project=chromium-desktop`). Full suites only at a phase gate.
- Look with `playwright-cli` (snapshot/screenshot to files under `qa-reports/`), not repeated MCP calls; read a screenshot only when judging design.
- One reviewer pass per workpack; subagents only for phase-end review or truly parallel work.
- Keep logs out of context: `> qa-reports/x.log 2>&1; tail -20`.
- Do not poll CI; read the final status once.
- STATE.md: a few lines per workpack plus the resume point.
