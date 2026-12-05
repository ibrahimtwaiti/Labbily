#!/usr/bin/env python3
"""Opt-in, bounded Claude Code session runner; never bypasses permissions."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

import ltees


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--isolated-environment-confirmed", action="store_true")
    parser.add_argument("--max-sessions", type=int, default=1)
    parser.add_argument("--max-turns", type=int, default=25)
    parser.add_argument("--model", choices=["sonnet", "opus", "haiku"])
    args = parser.parse_args()
    if not 1 <= args.max_sessions <= 15 or not 1 <= args.max_turns <= 100:
        parser.error("Invalid session or turn limit")
    root = Path(ltees.git(Path.cwd(), "rev-parse", "--show-toplevel"))
    branch = ltees.check_branch(root)
    plan = ltees.load(root / ltees.P10 / "workpacks.json")
    lines = (root / plan["source"]).read_text(encoding="utf-8").splitlines()
    ltees.validate(plan, lines)
    _, state = ltees.get_progress(root, plan, lines)
    task = ltees.next_task(plan, set(state["completed"]))
    if not task:
        print("No pending workpack; independent final verification required.")
        return
    if not args.execute:
        print("Dry run:", branch, task["id"], "max sessions", args.max_sessions)
        return
    if not args.isolated_environment_confirmed:
        parser.error("Confirm separately enforced isolated credentials, permissions and network boundaries")
    # Reject common API-billing and live-service environment variables; this is
    # not a sandbox, nor a comprehensive secret scanner.
    forbidden = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL",
                 "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX",
                 "DATABASE_URL", "BACKUP_DATABASE_URL", "VERCEL_TOKEN",
                 "NEON_API_KEY", "CLOUDFLARE_API_TOKEN", "META_ACCESS_TOKEN",
                 "OPENAI_API_KEY", "STRIPE_SECRET_KEY")
    if any(os.environ.get(key) for key in forbidden):
        raise ValueError("Potential API billing or live-service credentials present; use a clean isolated environment")
    if ltees.git(root, "status", "--porcelain"):
        raise ValueError("Start from a clean committed checkout")
    claude = shutil.which("claude")
    if not claude:
        raise ValueError("Claude CLI not available; use manual next/context/checkpoint workflow")
    help_text = subprocess.check_output([claude, "--help"], text=True)
    for flag in ("--print", "--output-format", "--max-turns"):
        if flag not in help_text:
            raise ValueError("Installed Claude CLI does not advertise " + flag)
    if args.model and "--model" not in help_text:
        raise ValueError("Installed CLI does not advertise model selection")
    # Raw output can contain sensitive material. Keep it outside the repository.
    with tempfile.TemporaryDirectory(prefix="labbily-ltees-") as scratch:
        for _ in range(args.max_sessions):
            _, before = ltees.get_progress(root, plan, lines)
            task = ltees.next_task(plan, set(before["completed"]))
            if not task:
                break
            includes = ["quality"]
            if task["id"] in ("intake", "wp00"):
                includes.append("skills")
            prompt = (
                "Work only on the active P10 workpack: " + task["id"] +
                ". Follow AGENTS.md, CLAUDE.md, existing quality rules and P10 policy. "
                "Use real verification and commit only on docs/blueprint-v1.0 with an isolated development environment. Do not create a new branch. "
                "Do not merge, push, deploy, install paid tools, change live services or bypass permissions. "
                "Update canonical STATE.md and record a checkpoint only with actual gate evidence. "
                "Read tools/ai-engineering/README.md for the evidence format. "
                "Commit the progress file separately; stop after this workpack.\n\n" +
                ltees.context(plan, lines, task, includes)
            )
            command = [claude, "--print", "--output-format", "json", "--max-turns", str(args.max_turns)]
            if args.model:
                command += ["--model", args.model]
            out = Path(scratch) / (task["id"] + ".json")
            with out.open("w", encoding="utf-8") as handle:
                result = subprocess.run(command, input=prompt, text=True, cwd=root,
                                        stdout=handle, timeout=3600)
            if result.returncode:
                raise ValueError("Session stopped; inspect status and resume manually. No auto-retry.")
            try:
                print(json.dumps({"task": task["id"], **ltees.usage(out)}))
            except (ValueError, OSError):
                print("Usage unavailable for", task["id"])
            if ltees.check_branch(root) != branch or ltees.git(root, "status", "--porcelain"):
                raise ValueError("Branch changed or uncommitted files remain; stop")
            _, after = ltees.get_progress(root, plan, lines)
            if set(after["completed"]) != set(before["completed"]) | {task["id"]}:
                raise ValueError("No valid new checkpoint; stop instead of repeating the task")
            print("Checkpoint attested for", task["id"], "; next session will use a fresh context.")
            time.sleep(1)
    print("Session limit or task queue reached. Review evidence before further execution.")


if __name__ == "__main__":
    try:
        run()
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        print("LTEES:", error, file=sys.stderr)
        sys.exit(1)
