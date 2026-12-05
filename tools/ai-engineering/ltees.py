#!/usr/bin/env python3
"""P10 local execution coordinator. Standard library only; no cloud writes."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

P10 = Path("docs/blueprint/v1.0/P10")
PROTECTED = {"main", "master", "production", "docs/blueprint-v1.0"}


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def validate(plan, lines):
    tasks = plan["tasks"]
    ids = [t["id"] for t in tasks]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate workpack")
    seen = set()
    covered = set()
    ranges = list(plan["common_ranges"]) + list(plan["on_demand_ranges"].values())
    for task in tasks:
        if not set(task["deps"]) <= seen or not task["gates"]:
            raise ValueError("Invalid dependency order or missing gates: " + task["id"])
        seen.add(task["id"])
        ranges.append(task["range"])
    for first, last in ranges:
        if not 1 <= first <= last <= len(lines):
            raise ValueError("Invalid source range")
        covered.update(range(first, last + 1))
    if covered != set(range(1, len(lines) + 1)):
        raise ValueError("Unmapped specification lines")


def fingerprint(plan, lines):
    canonical = json.dumps(plan, sort_keys=True, ensure_ascii=False) + "\n" + "\n".join(lines)
    return hashlib.sha256(canonical.encode()).hexdigest()


def next_task(plan, completed):
    for task in plan["tasks"]:
        if task["id"] not in completed and set(task["deps"]) <= completed:
            return task
    if len(completed) != len(plan["tasks"]):
        raise ValueError("Blocked dependency graph")
    return None


def section(lines, interval):
    start, end = interval
    return "\n".join(lines[start - 1:end])


def context(plan, lines, task, include):
    # Shared policy is always included; large skills and QA sections are opt-in.
    chunks = [section(lines, r) for r in plan["common_ranges"]]
    chunks.append(section(lines, task["range"]))
    for name in dict.fromkeys(include):
        chunks.append(section(lines, plan["on_demand_ranges"][name]))
    chunks.append("## Workpack acceptance gates\n" + "\n".join("- " + g for g in task["gates"]))
    return "\n\n".join(chunks) + "\n"


def trace_matrix(plan, lines):
    rows = []
    for task in plan["tasks"]:
        first, last = task["range"]
        for n in range(first, last + 1):
            line = lines[n - 1].strip()
            if line and line != "---":
                rows.append({"id": task["id"] + ":" + str(n), "line": n,
                             "task": task["id"], "text": line, "status": "unverified"})
    for name, ranges in [("global", plan["common_ranges"]),
                         *[(key, [value]) for key, value in plan["on_demand_ranges"].items()]]:
        for first, last in ranges:
            for n in range(first, last + 1):
                line = lines[n - 1].strip()
                if line and line != "---":
                    rows.append({"id": name + ":" + str(n), "line": n,
                                 "task": name, "text": line, "status": "unverified"})
    return rows


def check_branch(root):
    branch = git(root, "branch", "--show-current")
    if not branch or branch.lower() in PROTECTED:
        raise ValueError("Use an isolated development task branch; protected/detached branch")
    return branch


def get_progress(root, plan, lines):
    path = root / P10 / "progress.json"
    digest = fingerprint(plan, lines)
    data = load(path) if path.exists() else {"schema": 1, "spec_sha256": digest, "completed": {}}
    if data["spec_sha256"] != digest:
        raise ValueError("Specification changed; review and reconcile checkpoints explicitly")
    known = {t["id"] for t in plan["tasks"]}
    completed = data["completed"]
    if not set(completed) <= known:
        raise ValueError("Unknown checkpoint")
    for task in plan["tasks"]:
        if task["id"] not in completed:
            continue
        record = completed[task["id"]]
        if not set(task["deps"]) <= set(completed):
            raise ValueError("Missing checkpoint dependency")
        if set(record["gates"]) != set(task["gates"]) or not record["evidence"]:
            raise ValueError("Incomplete checkpoint evidence")
        sha = record["sha"]
        if not re.fullmatch(r"[a-f0-9]{40}", sha):
            raise ValueError("Invalid checkpoint SHA")
        if subprocess.run(["git", "-C", str(root), "merge-base", "--is-ancestor", sha, "HEAD"],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
            raise ValueError("Checkpoint not in current history: " + task["id"])
    return path, data


def checkpoint(root, plan, lines, task_id, evidence):
    check_branch(root)
    if git(root, "status", "--porcelain"):
        raise ValueError("Commit or safely preserve changes before checkpointing")
    path, data = get_progress(root, plan, lines)
    task = next_task(plan, set(data["completed"]))
    if task is None or task["id"] != task_id:
        raise ValueError("Only the next dependency-ready workpack can be checkpointed")
    report = load(evidence)
    if report.get("task") != task_id or report.get("sha") != git(root, "rev-parse", "HEAD"):
        raise ValueError("Evidence must identify this task and the actual committed HEAD")
    if report.get("status") != "passed" or report.get("blockers") != []:
        raise ValueError("Evidence reports a failure or blocker")
    gates = report.get("gates", {})
    if set(gates) != set(task["gates"]) or any(
        not isinstance(v, str) or not v.strip() for v in gates.values()
    ):
        raise ValueError("Each acceptance gate requires a nonempty evidence reference")
    # Evidence is a human/agent attestation, not a replacement for actual tests.
    data["completed"][task_id] = {"sha": report["sha"], "gates": gates,
                                  "evidence": hashlib.sha256(evidence.read_bytes()).hexdigest()}
    atomic_json(path, data)
    return path


def inventory(root):
    # Names only: never open local settings, .env files, MCP credentials or plugin logs.
    return {
        "skills": sorted(p.parent.name for p in (root / ".claude/skills").glob("*/SKILL.md")),
        "agents": sorted(p.stem for p in (root / ".claude/agents").glob("*.md")),
        "project_mcp_config_present": (root / ".mcp.json").is_file(),
        "project_settings_present": (root / ".claude/settings.json").is_file(),
        "note": "Disk inventory is not proof of runtime availability. Verify /mcp, plugins and hooks in the active client."
    }


def affected(root, base):
    files = git(root, "diff", "--name-only", base + "...HEAD").splitlines()
    categories = set()
    for path in files:
        if path.startswith("labbily/static/") or path.endswith((".js", ".css", ".cjs", ".html")):
            categories.update(["node", "browser", "accessibility"])
        if path.endswith(".py"):
            categories.add("python")
        if "migration" in path.lower() or path.endswith(".sql") or path.startswith("labbily/db"):
            categories.update(["postgresql", "tenant-isolation"])
        if path.startswith((".github/", ".claude/", "tools/")):
            categories.add("tooling")
        if any(x in path.lower() for x in ("auth", "tenant", "security", "webhook", "billing")):
            categories.add("security")
    return {"changed_files": files, "suggested_suites": sorted(categories),
            "note": "Advisory only. Follow actual dependency map, CLAUDE.md and full phase gates."}


def usage(path):
    result = load(path)
    u = result.get("usage")
    if not isinstance(u, dict):
        raise ValueError("No supported usage object; report unavailable rather than estimating")
    keys = ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
    counters = {k: u[k] for k in keys if isinstance(u.get(k), int) and not isinstance(u[k], bool) and u[k] >= 0}
    if not counters:
        raise ValueError("No recognized token counters")
    return {"reported_counters": counters, "note": "Missing counters are unknown, not zero; subscription quota may differ."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("validate", "next", "inventory", "matrix"):
        sub.add_parser(name)
    c = sub.add_parser("context")
    c.add_argument("--include", choices=["skills", "quality"], action="append", default=[])
    a = sub.add_parser("affected")
    a.add_argument("--base", required=True)
    u = sub.add_parser("usage")
    u.add_argument("result", type=Path)
    k = sub.add_parser("checkpoint")
    k.add_argument("task")
    k.add_argument("evidence", type=Path)
    args = parser.parse_args()
    root = Path(git(Path.cwd(), "rev-parse", "--show-toplevel"))
    plan = load(root / P10 / "workpacks.json")
    lines = (root / plan["source"]).read_text(encoding="utf-8").splitlines()
    validate(plan, lines)
    if args.command == "validate":
        print("Validated source coverage and dependency order:", len(plan["tasks"]), "workpacks")
        return
    if args.command == "inventory":
        print(json.dumps(inventory(root), ensure_ascii=False, indent=2))
        return
    if args.command == "matrix":
        print(json.dumps(trace_matrix(plan, lines), ensure_ascii=False, indent=2))
        return
    if args.command == "affected":
        print(json.dumps(affected(root, args.base), ensure_ascii=False, indent=2))
        return
    if args.command == "usage":
        print(json.dumps(usage(args.result), indent=2))
        return
    if args.command == "checkpoint":
        print("Checkpoint written:", checkpoint(root, plan, lines, args.task, args.evidence))
        return
    _, state = get_progress(root, plan, lines)
    task = next_task(plan, set(state["completed"]))
    if not task:
        print("All planned workpacks attested. Final independent verification required.")
    elif args.command == "next":
        print(json.dumps(task, ensure_ascii=False, indent=2))
    else:
        print(context(plan, lines, task, args.include), end="")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        print("LTEES:", str(error), file=sys.stderr)
        sys.exit(1)
