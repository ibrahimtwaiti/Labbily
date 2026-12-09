#!/usr/bin/env python3
"""Opt-in, bounded Claude Code session runner; never bypasses permissions.

One fresh headless session per workpack (`claude -p`), started only from a clean,
non-diverged checkout. Each session gets: the selective workpack context, the P10
policy-guard hook passed explicitly with --settings (an untrusted workspace drops
project allow rules but still runs hooks: verified 2026-12-05), an explicit tool
allow-list instead of a permission bypass, and the model/effort hints of
context-map.json. The runner stops on any failure, quota or turn limit, missing
checkpoint or dirty tree, and never retries automatically.
"""
import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ltees  # noqa: E402

# Credentials that would turn a session into paid API use or reach live services.
FORBIDDEN_ENV = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX",
                 "DATABASE_URL", "BACKUP_DATABASE_URL", "VERCEL_TOKEN", "NEON_API_KEY",
                 "CLOUDFLARE_API_TOKEN", "META_ACCESS_TOKEN", "OPENAI_API_KEY", "STRIPE_SECRET_KEY")
# Tools a workpack session may use without a prompt. Everything else is refused in -p mode.
ALLOWED_TOOLS = ["Read", "Edit", "Write", "Glob", "Grep",
                 "Bash(python tools/ai-engineering/ltees.py:*)", "Bash(python -m unittest:*)",
                 "Bash(PYTHONPATH=tests python -m unittest:*)", "Bash(python -m compileall:*)",
                 "Bash(node --test:*)", "Bash(node --check:*)", "Bash(node scripts/i18n/check.cjs)",
                 "Bash(npm run check)", "Bash(npm run qa:*)", "Bash(npx playwright test:*)",
                 "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git add:*)",
                 "Bash(git commit:*)", "Bash(git show:*)", "Bash(grep:*)", "Bash(ls:*)", "Bash(sed -n:*)"]
QUOTA_MARKERS = ("usage limit", "rate limit", "quota", "credit balance", "overloaded")
LEDGER = Path(".ltees/sessions.jsonl")


def credential_problem(environ):
    found = [key for key in FORBIDDEN_ENV if environ.get(key)]
    # A hosted runtime routes the CLI through its own endpoint; elsewhere a custom
    # base URL usually means direct API billing.
    if environ.get("ANTHROPIC_BASE_URL") and not environ.get("CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST"):
        found.append("ANTHROPIC_BASE_URL")
    return found


def classify(result, returncode):
    """Map a claude -p JSON result to passed | quota | turn_limit | error."""
    if not isinstance(result, dict):
        return "error"
    text = str(result.get("result", "")).lower()
    if any(marker in text for marker in QUOTA_MARKERS) and (result.get("is_error") or returncode):
        return "quota"
    if result.get("subtype") == "error_max_turns":
        return "turn_limit"
    if returncode or result.get("is_error") or result.get("subtype") != "success":
        return "error"
    return "passed"


def build_command(claude, hints, args, settings_file):
    command = [claude, "--print", "--output-format", "json", "--max-turns", str(args.max_turns),
               "--settings", str(settings_file), "--allowedTools", *ALLOWED_TOOLS]
    model = args.model or hints.get("model")
    if model:
        command += ["--model", model]
    effort = args.effort or hints.get("effort")
    if effort:
        command += ["--effort", effort]
    if args.max_budget_usd:
        command += ["--max-budget-usd", str(args.max_budget_usd)]
    return command


def prompt_for(plan, lines, task, root):
    includes = ["skills"] if task["id"] in ("intake", "wp00") else []
    return ("Work only on the active P10 workpack: " + task["id"] + ". Follow AGENTS.md, CLAUDE.md, "
            "existing quality rules and P10 policy. Run `python tools/ai-engineering/ltees.py status` first. "
            "Use real verification (`ltees.py test`, full suites at gates) and commit only on "
            "docs/blueprint-v1.0. Do not create branches, merge, push, deploy, install paid tools, change live "
            "services or bypass permissions. Update STATE.md and record a checkpoint only with actual gate "
            "evidence (tools/ai-engineering/README.md). Commit the progress file separately; stop after this "
            "workpack.\n\n" + ltees.context(plan, lines, task, includes, ltees.working_set(root, task["id"])))


def record(root, entry):
    path = root / LEDGER
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry) + "\n")


def run():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--isolated-environment-confirmed", action="store_true")
    parser.add_argument("--handover", action="store_true", help="print the fresh-session prompt and exit")
    parser.add_argument("--max-sessions", type=int, default=1)
    parser.add_argument("--max-turns", type=int, default=60)
    parser.add_argument("--max-budget-usd", type=float, help="per-session spend cap passed to the CLI")
    parser.add_argument("--model", choices=["sonnet", "opus", "haiku"])
    parser.add_argument("--effort", choices=["low", "medium", "high", "xhigh", "max"])
    args = parser.parse_args()
    if not 1 <= args.max_sessions <= 15 or not 1 <= args.max_turns <= 200:
        parser.error("Invalid session or turn limit")
    root = Path(ltees.git(Path.cwd(), "rev-parse", "--show-toplevel"))
    ltees.PHASE = ltees.active_phase(root)
    plan = ltees.load(root / ltees.PHASE / "workpacks.json")
    lines = (root / plan["source"]).read_text(encoding="utf-8").splitlines()
    ltees.validate(plan, lines)
    state = ltees.status(root, plan, lines, fetch=args.execute)
    if not state["ok"]:
        raise ValueError("Preflight failed: " + "; ".join(state["problems"]))
    task = next((t for t in plan["tasks"] if t["id"] == state["next"]), None)
    if not task:
        print("No pending workpack; independent final verification required.")
        return
    cmap_path = root / ltees.PHASE / "context-map.json"
    hints = ltees.load(cmap_path)["tasks"].get(task["id"], {}) if cmap_path.is_file() else {}
    if args.handover:
        print(prompt_for(plan, lines, task, root), end="")
        return
    if not args.execute:
        print("Dry run:", state["branch"], task["id"], "max sessions", args.max_sessions,
              "model", args.model or hints.get("model", "default"), "effort", args.effort or hints.get("effort", "default"))
        return
    if not args.isolated_environment_confirmed:
        parser.error("Confirm separately enforced isolated credentials, permissions and network boundaries")
    problem = credential_problem(os.environ)
    if problem:
        raise ValueError("Potential API billing or live-service credentials present: " + ", ".join(problem))
    if state["uncommitted_files"]:
        raise ValueError("Start from a clean committed checkout")
    claude = shutil.which("claude")
    if not claude:
        raise ValueError("Claude CLI not available; use --handover in a fresh session instead")
    help_text = subprocess.check_output([claude, "--help"], text=True)
    for flag in ("--print", "--output-format", "--max-turns", "--settings", "--allowedTools"):
        if flag not in help_text:
            raise ValueError("Installed Claude CLI does not advertise " + flag)
    hooks = json.loads((root / ".claude/settings.json").read_text(encoding="utf-8")).get("hooks")
    if not hooks:
        raise ValueError("The policy-guard hook is not configured; refusing to start unguarded sessions")
    # Raw output can contain sensitive material. Keep it outside the repository.
    with tempfile.TemporaryDirectory(prefix="labbily-ltees-") as scratch:
        settings_file = Path(scratch) / "guard.json"
        settings_file.write_text(json.dumps({"hooks": hooks}), encoding="utf-8")
        for _ in range(args.max_sessions):
            _, before = ltees.get_progress(root, plan, lines)
            task = ltees.next_task(plan, set(before["completed"]))
            if not task:
                break
            hints = ltees.load(cmap_path)["tasks"].get(task["id"], {}) if cmap_path.is_file() else {}
            out = Path(scratch) / (task["id"] + ".json")
            started = datetime.now(timezone.utc).isoformat(timespec="seconds")
            with out.open("w", encoding="utf-8") as handle:
                proc = subprocess.run(build_command(claude, hints, args, settings_file),
                                      input=prompt_for(plan, lines, task, root), text=True, cwd=root,
                                      stdout=handle, stderr=subprocess.DEVNULL, timeout=3 * 3600)
            try:
                result = json.loads(out.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                result = None
            outcome = classify(result, proc.returncode)
            usage = ltees.usage(out)["reported_counters"] if isinstance(result, dict) and result.get("usage") else None
            entry = {"task": task["id"], "started": started, "outcome": outcome,
                     "turns": (result or {}).get("num_turns"), "usage": usage,
                     "reported_cost_usd": (result or {}).get("total_cost_usd")}
            record(root, entry)
            print(json.dumps(entry))
            if outcome == "quota":
                raise ValueError("Usage limit reached; state is preserved. Resume later with `ltees.py status`.")
            if outcome != "passed":
                raise ValueError(f"Session ended with {outcome}; inspect status and resume manually. No auto-retry.")
            after_state = ltees.status(root, plan, lines, fetch=False)
            if after_state["branch"] != state["branch"] or after_state["uncommitted_files"]:
                raise ValueError("Branch changed or uncommitted files remain; stop")
            _, after = ltees.get_progress(root, plan, lines)
            if set(after["completed"]) != set(before["completed"]) | {task["id"]}:
                raise ValueError("No valid new checkpoint; stop instead of repeating the task")
            print("Checkpoint attested for", task["id"], "; the next session starts with a fresh context.")
    print("Session limit or task queue reached. Review evidence and push manually after review.")


if __name__ == "__main__":
    try:
        run()
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        print("LTEES:", error, file=sys.stderr)
        sys.exit(1)
