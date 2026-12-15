#!/usr/bin/env python3
"""Labbily local execution coordinator. Standard library only; no cloud writes."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ltees_index  # noqa: E402
import ltees_report  # noqa: E402
import ltees_runs  # noqa: E402

P10 = Path("docs/blueprint/v1.0/P10")
PHASE_POINTER = Path("docs/blueprint/v1.0/ltees-phase.json")
PHASE = P10  # the active phase directory; main() reads the committed pointer


def active_phase(root):
    """Directory of the active phase plan (workpacks.json, progress.json); P10 when no pointer is committed."""
    pointer = root / PHASE_POINTER
    if not pointer.is_file():
        return P10
    phase = Path(load(pointer)["phase"])
    if phase.is_absolute() or ".." in phase.parts or not phase.as_posix().startswith("docs/blueprint/v1.0/"):
        raise ValueError("Invalid phase pointer")
    return phase
APPROVED_BRANCH = "docs/blueprint-v1.0"


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


P11 = P10.with_name("P11")
CORRECTIONS = P11 / "CORRECTIONS"
P12 = P10.with_name("P12")
P13 = P10.with_name("P13")
FROZEN_PHASES = (P12, P13)
AUTHORED_PHASES = (P11, CORRECTIONS, *FROZEN_PHASES)


def read_plan(root, phase):
    """Keep the authored graph intact. Map each workpack file into one virtual source."""
    directory = root / phase
    plan = load(directory / "workpacks.json")
    if phase not in AUTHORED_PHASES:
        return plan, (root / plan["source"]).read_text(encoding="utf-8").splitlines()
    if phase == P13:
        names = [f"P13.{i}" for i in range(22)]
        expected = {f"Z{i:03}" for i in range(1, 119)}
        shared = {"QUALITY-GATES.md", "EXECUTION-POLICY.md", "SKILL-ROUTING.md"}
        if plan["schema"] != "p13-zernio-authoring-v1" or [t["id"] for t in plan["tasks"]] != names:
            raise ValueError("Invalid P13 graph")
        for i, task in enumerate(plan["tasks"]):
            if (task["deps"] != names[max(0, i-1):i] or task["gates"] != [f"Z-Q{i+1:02}"]
                    or task["file"] != f"workpacks/{names[i]}.md"
                    or f"Z{97+i:03}" not in task["requirements"]):
                raise ValueError("P13 dependency, source, experience or gate mismatch")
    elif phase == P12:
        names = [f"P12.{i}" for i in range(14)]
        expected = {f"A{i:02}" for i in range(1, 43)}
        shared = {"QUALITY-GATES.md", "EXECUTION-POLICY.md", "SKILL-ROUTING.md"}
        if plan["schema"] != "p12-engineering-ux-authoring-v1" or [t["id"] for t in plan["tasks"]] != names:
            raise ValueError("Invalid P12 graph")
        for i, task in enumerate(plan["tasks"]):
            if (task["deps"] != names[max(0, i-1):i] or task["gates"] != [f"E-Q{i+1:02}"]
                    or task["file"] != f"workpacks/{names[i]}.md"
                    or task["requirements"] != [f"A{j:02}" for j in range(i*3+1, i*3+4)]):
                raise ValueError("P12 source, dependency, requirement or gate mismatch")
    elif phase == CORRECTIONS:
        names = [f"P11-C{i:02}" for i in range(8)]
        expected = {"F00","F01","F02","F03","F05","F06","F07", *("F04"+x for x in "ABCDE")}
        shared = {"QUALITY-GATES.md","OWNER-GATE-AMENDMENT.md","EXECUTION-POLICY.md","OWNER-FEEDBACK.md"}
        if plan["schema"] != "p11-owner-corrections-authoring-v1" or [t["id"] for t in plan["tasks"]] != names:
            raise ValueError("Invalid correction graph")
        for i, task in enumerate(plan["tasks"]):
            if task["deps"] != names[max(0,i-1):i] or task["gates"] != [f"C-Q{i+1:02}"]:
                raise ValueError("Correction dependency or gate mismatch")
    else:
        expected = {f"R{i:02d}" for i in range(1,54)}
        shared = {"QA-GATES.md","MASTER.md","SKILL-ROUTING.md"}
        if plan["schema"] != "p11-revision3-authoring" or [t["id"] for t in plan["tasks"]] != [
                f"P11.{n}" for n in range(13)]:
            raise ValueError("Expected P11 Revision 3 workpacks in order")
    requirements = load(directory / "REQUIREMENTS-MATRIX.json")["requirements"]
    by_id = {r["id"]: r for r in requirements}
    ids = [rid for task in plan["tasks"] for rid in task["requirements"]]
    if len(requirements) != len(expected) or len(ids) != len(expected) or set(ids) != set(by_id) or set(ids) != expected:
        raise ValueError("Expected each authored requirement exactly once")
    routing = load(directory / "context-map.json")["tasks"]
    if phase in FROZEN_PHASES and set(routing) != set(names):
        raise ValueError(f"{phase.name} routing mismatch")
    lines = []
    plan.update(common_ranges=[], on_demand_ranges={}, phase=str(phase))
    for task in plan["tasks"]:
        start = len(lines) + 1
        lines.extend((directory / task["file"]).read_text(encoding="utf-8").splitlines())
        task["range"] = [start, len(lines)]
        task["criteria"] = [by_id[rid] for rid in task["requirements"]]
        if any(r["workpack"] != task["id"] or not set(r["gates"]) <= set(task["gates"])
               for r in task["criteria"]):
            raise ValueError("Workpack requirement or gate mismatch")
        spec = routing[task["id"]]
        if phase == P13:
            required = {"MOTION-DESIGN.md", "UX-CONTRACT.md", "EXPERIENCE-TESTS.md"}
            if not required <= set(spec["read"]) or not spec.get("experience_cases"):
                raise ValueError("Missing P13 experience routing")
            for name in spec["read"]:
                ref = (directory / name).resolve()
                if not any(ref.is_relative_to((root / p).resolve()) for p in (P12, P13)):
                    raise ValueError("Reference outside P13 and prior baseline")
        if phase in FROZEN_PHASES:
            if task["file"] not in spec["read"] or any(r["gates"] != task["gates"] for r in task["criteria"]):
                raise ValueError(f"{phase.name} routing or gate mismatch")
            for name in spec["read"]:
                if not (directory / name).resolve().is_relative_to(directory.parent.resolve()):
                    raise ValueError("Reference outside blueprint")
        task["routing"] = spec
        task["references"] = {name: hashlib.sha256((directory / name).read_bytes()).hexdigest()
                              for name in set(spec["read"]) | shared}
    return plan, lines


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


def task_digest(task, lines):
    """Digest of one workpack's source text and gates, used to keep evidence across plan edits."""
    body = json.dumps({"gates": task["gates"], "deps": task["deps"]}, sort_keys=True) + "\n" + section(lines, task["range"])
    if "references" in task:
        body += json.dumps(task, sort_keys=True)
    return hashlib.sha256(body.encode()).hexdigest()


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


def context(plan, lines, task, include, working_set=None):
    # Stable shared policy first (cache-friendly prefix); large skills and QA sections are opt-in.
    chunks = [section(lines, r) for r in plan["common_ranges"]]
    chunks.append(section(lines, task["range"]))
    if "criteria" in task:
        chunks.append("\n".join(r["id"] + " " + r["description"] for r in task["criteria"]))
    for name in dict.fromkeys(include):
        if name in plan["on_demand_ranges"]:
            chunks.append(section(lines, plan["on_demand_ranges"][name]))
        elif "routing" in task:
            chunks.append(", ".join(task["routing"]["skills"]) if name == "skills" else
                          ", ".join(p for p in task["references"] if "GATES" in p))
    chunks.append("## Workpack acceptance gates\n" + "\n".join("- " + g for g in task["gates"]))
    if working_set:
        chunks.append(working_set)
    return "\n\n".join(chunks) + "\n"


def working_set(root, task_id):
    """Files, routing and model hint for the active workpack, from context-map.json and the index."""
    cmap_path = root / PHASE / "context-map.json"
    if not cmap_path.is_file():
        return None
    cmap = load(cmap_path)
    spec = cmap["tasks"].get(task_id, {})
    index, _ = ltees_index.update(root)
    files = index["files"]
    tracked = sorted(ltees_index.blob_ids(root))  # tracked plus untracked, unignored work
    patterns = cmap.get("always", []) + spec.get("paths", [])
    patterns += [os.path.normpath(PHASE / name) for name in spec.get("read", [])]
    matched = [p for p in tracked if any(Path(p).match(pat) or p == pat for pat in patterns)]
    routes = load(root / PHASE / "plugin-routing.json")["routes"].get(task_id, []) if (
        root / PHASE / "plugin-routing.json").is_file() else []
    out = [f"## Working set for {task_id}",
           f"Model hint: {spec.get('model', 'session default')}, effort {spec.get('effort', 'default')} (quality first).",
           "Skills: " + (", ".join(spec.get("skills", [])) or "none required") +
           ("; candidate plugins: " + ", ".join(routes) if routes else ""),
           "Files (open with targeted reads; `ltees deps PATH` for dependents and tests):"]
    for path in matched[:60]:
        e = files.get(path, {})
        detail = [f"{e['lines']} lines"] if "lines" in e else []
        for key in ("symbols", "routes", "tables"):
            if e.get(key):
                detail.append(f"{len(e[key])} {key}")
        out.append(f"- {path}" + (f" ({', '.join(detail)})" if detail else ""))
    if len(matched) > 60:
        out.append(f"- … {len(matched) - 60} more")
    return "\n".join(out)


def budget_report(text, budget):
    size = {"chars": len(text), "bytes": len(text.encode()), "lines": text.count("\n")}
    note = f"LTEES context: {size['chars']} chars, {size['bytes']} bytes, {size['lines']} lines"
    if budget and size["chars"] > budget:
        note += f" — above the {budget}-char budget: drop --include sections or read files on demand"
    print(note, file=sys.stderr)
    return size


def trace_matrix(plan, lines, completed=None):
    completed = completed or {}
    rows = []
    for task in plan["tasks"]:
        first, last = task["range"]
        record = completed.get(task["id"])
        status = "attested:" + record["sha"][:12] if record else "unverified"
        for n in range(first, last + 1):
            line = lines[n - 1].strip()
            if line and line != "---":
                rows.append({"id": task["id"] + ":" + str(n), "line": n,
                             "task": task["id"], "text": line, "status": status})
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
    if branch != APPROVED_BRANCH:
        raise ValueError("LTEES requires docs/blueprint-v1.0")
    return branch


def get_progress(root, plan, lines):
    path = root / PHASE / "progress.json"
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
        if PHASE in FROZEN_PHASES:
            reports = record.get("verified_reports", {})
            if (record.get("task_digest") != task_digest(task, lines) or not reports
                    or any(r["label"] != task["id"] + "-gate" or r["sha"] != record["sha"]
                           or r["plan"] != digest for r in reports.values())):
                raise ValueError(f"Invalid {PHASE.name} checkpoint report")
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
    if PHASE in AUTHORED_PHASES and report.get("plan") != fingerprint(plan, lines):
        raise ValueError("Evidence belongs to a different phase or specification")
    if report.get("task") != task_id or report.get("sha") != git(root, "rev-parse", "HEAD"):
        raise ValueError("Evidence must identify this task and the actual committed HEAD")
    if report.get("status") != "passed" or report.get("blockers") != []:
        raise ValueError("Evidence reports a failure or blocker")
    gates = report.get("gates", {})
    if set(gates) != set(task["gates"]) or any(
        not isinstance(v, str) or not v.strip() for v in gates.values()
    ):
        raise ValueError("Each acceptance gate requires a nonempty evidence reference")
    # Gate references of the form report:<path> must point to a clean passing ltees test
    # report run on this history; other references are attestations for independent review.
    verified = {}
    for gate, ref in gates.items():
        for token in re.findall(r"report:(\S+\.json)", ref):
            info = ltees_report.verify_report(root, token, report["sha"])
            if PHASE in AUTHORED_PHASES and info["label"] != task_id + "-gate":
                raise ValueError("Wrong workpack report")
            if PHASE in FROZEN_PHASES:
                run = load(root / token)
                if run.get("plan") != report["plan"]:
                    raise ValueError("Wrong report specification")
                if (run.get("candidate") != report["sha"] or info["sha"] != report["sha"]
                        or not info["suites"] or any(r["exit"] for r in run["results"])):
                    raise ValueError(f"Expected a passing frozen {PHASE.name} candidate at HEAD")
                info["plan"] = run["plan"]
            validity = evidence_status(root, info["sha"], info["suites"], report["sha"])
            if not validity["valid"]:
                raise ValueError(f"Report {token} is stale: later changes re-select its suites "
                                 f"({', '.join(validity['invalidating'][:5])})")
            verified[token] = info
    record = {"sha": report["sha"], "gates": gates,
              "evidence": hashlib.sha256(evidence.read_bytes()).hexdigest(),
              "task_digest": task_digest(task, lines),
              "recorded": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    if verified:
        record["verified_reports"] = verified
    if isinstance(report.get("metrics"), dict):
        record["metrics"] = report["metrics"]
    if PHASE in FROZEN_PHASES and not verified:
        raise ValueError(f"{PHASE.name} requires a verified test report")
    if PHASE == CORRECTIONS and not verified:
        raise ValueError("Correction checkpoint requires a verified test report")
    data["completed"][task_id] = record
    atomic_json(path, data)
    return path


def reconcile(root, plan, lines, reason):
    """Adopt an edited plan or spec: keep checkpoints whose workpack text and gates are unchanged."""
    check_branch(root)
    path = root / PHASE / "progress.json"
    data = load(path)
    digest = fingerprint(plan, lines)
    if data["spec_sha256"] == digest:
        return {"kept": sorted(data["completed"]), "reopened": [], "changed": False}
    tasks = {t["id"]: t for t in plan["tasks"]}
    kept, reopened = {}, []
    for task_id, record in data["completed"].items():
        task = tasks.get(task_id)
        if PHASE not in FROZEN_PHASES and task and record.get("task_digest") == task_digest(task, lines):
            kept[task_id] = record
        else:
            reopened.append(task_id)
    # A kept task whose dependency was reopened must be re-verified too.
    changed = True
    while changed:
        changed = False
        for task_id in list(kept):
            if not set(tasks[task_id]["deps"]) <= set(kept):
                reopened.append(task_id)
                del kept[task_id]
                changed = True
    data.setdefault("reconciliations", []).append({
        "date": datetime.now(timezone.utc).isoformat(timespec="seconds"), "reason": reason,
        "from": data["spec_sha256"], "to": digest, "reopened": sorted(reopened)})
    data.setdefault("superseded", {}).update({t: data["completed"][t] for t in reopened})
    data["completed"], data["spec_sha256"] = kept, digest
    atomic_json(path, data)
    return {"kept": sorted(kept), "reopened": sorted(reopened), "changed": True}


def status(root, plan, lines, fetch=True):
    """Deterministic resume preflight: branch, tree, remote relation, checkpoints, next task."""
    problems = []
    try:
        branch = check_branch(root)
    except ValueError as error:
        branch, _ = git(root, "branch", "--show-current"), problems.append(str(error))
    head = git(root, "rev-parse", "HEAD")
    remote = None
    if fetch:
        try:
            subprocess.run(["git", "-C", str(root), "fetch", "-q", "origin", APPROVED_BRANCH],
                           check=True, capture_output=True, timeout=120)
            remote = git(root, "rev-parse", "FETCH_HEAD")
        except (subprocess.SubprocessError, OSError):
            problems.append("could not fetch origin/" + APPROVED_BRANCH)
    relation = "unknown"
    if remote:
        ahead = int(git(root, "rev-list", "--count", remote + "..HEAD"))
        behind = int(git(root, "rev-list", "--count", "HEAD.." + remote))
        relation = ("equal" if not ahead and not behind else f"ahead {ahead}" if not behind
                    else f"behind {behind} (fast-forward)" if not ahead else f"diverged +{ahead}/-{behind}")
        if ahead and behind:
            problems.append("local and remote diverged: stop and reconcile, never force")
    dirty = git(root, "status", "--porcelain", "--untracked-files=no").splitlines()
    try:
        _, data = get_progress(root, plan, lines)
        completed = data["completed"]
        task = next_task(plan, set(completed))
    except ValueError as error:
        problems.append(str(error))
        completed, task = {}, None
    last = max(completed.values(), key=lambda r: r.get("recorded", ""), default=None)
    since = int(git(root, "rev-list", "--count", last["sha"] + "..HEAD")) if last else None
    result = {"phase": PHASE.as_posix(), "branch": branch, "head": head, "remote": remote, "relation": relation,
              "uncommitted_files": len(dirty), "completed": sorted(completed),
              "commits_since_last_checkpoint": since, "next": task["id"] if task else None,
              "problems": problems, "ok": not problems}
    if task:
        # Pushed is not accepted: only a checkpoint accepts a workpack (README "Lifecycle").
        result["lifecycle"] = lifecycle(root, task["id"], last["sha"] if last else None)
    return result


def inventory(root):
    # Names only: never open local settings, .env files, MCP credentials or plugin logs.
    return {
        "skills": sorted(p.parent.name for p in (root / ".claude/skills").glob("*/SKILL.md")),
        "agents": sorted(p.stem for p in (root / ".claude/agents").glob("*.md")),
        "project_mcp_config_present": (root / ".mcp.json").is_file(),
        "project_settings_present": (root / ".claude/settings.json").is_file(),
        "note": "Disk inventory is not proof of runtime availability. Verify /mcp, plugins and hooks in the active client."
    }


def changed_files(root, base=None):
    if base:
        return git(root, "diff", "--name-only", base + "...HEAD").splitlines()
    tracked = git(root, "diff", "--name-only", "HEAD").splitlines()
    return sorted(set(tracked) | set(git(root, "ls-files", "-o", "--exclude-standard").splitlines()))


def affected(root, base=None, closure=False):
    files = changed_files(root, base)
    index, _ = ltees_index.update(root)
    return {"changed_files": files, **ltees_index.select(index["files"], files, closure, root)}


def evidence_status(root, report_sha, suites, head=None):
    """Is evidence produced at report_sha still valid at head?

    Valid when nothing changed since, or when the files changed since select none of the
    report's suites (for example a docs or ADR commit after the gate). A change that would
    select one of them invalidates the evidence: the suite has to run again.
    """
    head = head or git(root, "rev-parse", "HEAD")
    if report_sha == head:
        return {"valid": True, "changed_since": [], "invalidating": []}
    changed = git(root, "diff", "--name-only", report_sha + "..." + head).splitlines()
    index, _ = ltees_index.update(root)
    invalidating = []
    for path in changed:
        picked = {s["name"] for s in ltees_index.select(index["files"], [path], root=root)["suites"]}
        if picked & set(suites):
            invalidating.append(path)
    return {"valid": not invalidating, "changed_since": changed, "invalidating": invalidating}


CANDIDATE = Path(".ltees") / "candidate.json"


def candidate_path():
    if PHASE in FROZEN_PHASES:
        return CANDIDATE.with_name(PHASE.name.lower() + ".json")
    return CANDIDATE.with_name("p11-corrections.json") if PHASE == CORRECTIONS else CANDIDATE


def make_candidate(root, base, closure=True, extra=()):
    """Freeze a clean, committed revision and its gate-level selection for comprehensive runs.

    `extra` adds gate suites the file selection cannot infer (other engines, the a11y matrix),
    each as "name::command"; they run on the same frozen revision and land in the same report.
    """
    if git(root, "status", "--porcelain"):
        raise ValueError("A candidate must be a clean committed tree: commit first")
    head = git(root, "rev-parse", "HEAD")
    selection = affected(root, base, closure)
    for item in extra:
        name, sep, command = item.partition("::")
        if not sep or not name.strip() or not command.strip():
            raise ValueError("extra suites are given as name::command")
        selection["suites"].append({"name": name.strip(), "commands": [command.strip()]})
    candidate = {"sha": head, "base": base, "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                 "suites": selection["suites"], "phase_gates": selection.get("phase_gates", []),
                 "changed_files": selection["changed_files"]}
    candidate["phase"] = str(PHASE)
    if PHASE in FROZEN_PHASES:
        check_branch(root)
        plan, lines = read_plan(root, PHASE)
        task = next_task(plan, set(get_progress(root, plan, lines)[1]["completed"]))
        if not task or not candidate["suites"]:
            raise ValueError(f"{PHASE.name} needs an active workpack and nonempty gate")
        candidate.update(plan=fingerprint(plan, lines), label=task["id"] + "-gate")
    atomic_json(root / candidate_path(), candidate)
    return candidate


def lifecycle(root, task_id, last_sha):
    """Where the active workpack stands: committed, verifying, gate passed (accepted = checkpoint)."""
    head = git(root, "rev-parse", "HEAD")
    since = int(git(root, "rev-list", "--count", last_sha + "..HEAD")) if last_sha else None
    state = {"task": task_id, "implementation_commits": since}
    for run in ltees_runs.runs(root):
        if run["status"] == "running" and run["label"] == task_id + "-gate":
            state.update(state="verification running", run_id=run["run_id"], running=run)
            return state
    running = root / ".ltees" / "running.json"
    if running.is_file():
        info = load(running)
        try:
            os.kill(info["pid"], 0)
            state.update(state="verification running", running=info)
            return state
        except (OSError, KeyError):
            running.unlink(missing_ok=True)  # a crashed run leaves no false "running" state
    reports = sorted((root / ltees_report.REPORT_DIR).glob(f"*-{task_id}-gate.json"))
    for path in reversed(reports):
        report = load(path)
        if PHASE in FROZEN_PHASES and (report.get("candidate") != head or report.get("sha") != head
                             or report.get("label") != task_id + "-gate"
                             or report.get("plan") != fingerprint(*read_plan(root, PHASE))):
            continue
        if report.get("status") != "passed" or report.get("dirty"):
            continue
        suites = sorted({r["suite"] for r in report.get("results", [])})
        if subprocess.run(["git", "-C", str(root), "merge-base", "--is-ancestor", report["sha"], head],
                          capture_output=True).returncode:
            continue
        validity = evidence_status(root, report["sha"], suites, head)
        if validity["valid"]:
            state.update(state="quality gate passed", report=str(path.relative_to(root)),
                         report_sha=report["sha"][:12])
            return state
        state.update(state="verification pending", stale_report=str(path.relative_to(root)),
                     invalidated_by=validity["invalidating"][:10])
        return state
    state["state"] = "implementation committed" if since else "not started"
    if since:
        state["next_step"] = f"ltees candidate --base {last_sha[:12]} && ltees test --candidate --label {task_id}-gate"
    return state


def latest_valid_report(root, task_id, head=None):
    """Newest clean passing <task>-gate report whose evidence is still valid at HEAD."""
    head = head or git(root, "rev-parse", "HEAD")
    for path in sorted((root / ltees_report.REPORT_DIR).glob(f"*-{task_id}-gate.json"), reverse=True):
        report = load(path)
        if PHASE in FROZEN_PHASES and (report.get("candidate") != head or report.get("sha") != head
                             or report.get("label") != task_id + "-gate"
                             or report.get("plan") != fingerprint(*read_plan(root, PHASE))):
            continue
        if report.get("status") != "passed" or report.get("dirty"):
            continue
        if subprocess.run(["git", "-C", str(root), "merge-base", "--is-ancestor", report["sha"], head],
                          capture_output=True).returncode:
            continue
        suites = sorted({r["suite"] for r in report.get("results", [])})
        if evidence_status(root, report["sha"], suites, head)["valid"]:
            return str(path.relative_to(root))
    return None


def build_evidence(root, plan, task_id, refs, metrics=None):
    """Checkpoint evidence with the exact gate strings; '{report}' becomes the valid gate report."""
    task = next((t for t in plan["tasks"] if t["id"] == task_id), None)
    if task is None:
        raise ValueError("Unknown workpack: " + task_id)
    unknown = set(refs) - set(task["gates"])
    missing = [g for g in task["gates"] if not refs.get(g, "").strip()]
    if unknown or missing:
        raise ValueError(f"Gates must match exactly. Unknown: {sorted(unknown)}; missing: {missing}")
    report = latest_valid_report(root, task_id) if any("{report}" in v for v in refs.values()) else None
    if any("{report}" in v for v in refs.values()) and not report:
        raise ValueError(f"No clean passing {task_id}-gate report is valid at HEAD")
    gates = {g: refs[g].replace("{report}", "report:" + report if report else "") for g in task["gates"]}
    evidence = {"task": task_id, "sha": git(root, "rev-parse", "HEAD"), "status": "passed",
                "blockers": [], "gates": gates}
    if PHASE in AUTHORED_PHASES:
        evidence["plan"] = fingerprint(*read_plan(root, PHASE))
    if metrics:
        evidence["metrics"] = metrics
    path = root / ".ltees" / "evidence" / (task_id + ".json")
    atomic_json(path, evidence)
    return path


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


def activate_p13(root):
    """Verify history before switching the pointer. Never rewrite a previous phase."""
    global PHASE
    check_branch(root)
    if active_phase(root) != P12 or git(root, "status", "--porcelain"):
        raise ValueError("Activation needs a clean P12 checkout")
    if (root / ".ltees/running.json").exists() or any(r["status"] == "running" for r in ltees_runs.runs(root)):
        raise ValueError("Verification in progress")
    if any((root / CANDIDATE.with_name(n)).exists() for n in
           ("candidate.json", "p11-corrections.json", "p12.json", "p13.json")):
        raise ValueError("Archive previous candidate before activating")
    if not (root / P12 / "CLOSURE.md").read_text().startswith("# P12_OWNER_APPROVED_AND_CLOSED"):
        raise ValueError("P12 closure missing")
    try:
        for PHASE in (P11, CORRECTIONS, P12):
            plan, lines = read_plan(root, PHASE)
            validate(plan, lines)
            if next_task(plan, set(get_progress(root, plan, lines)[1]["completed"])):
                raise ValueError("Prior checkpoints incomplete")
        PHASE = P13
        plan, lines = read_plan(root, PHASE)
        validate(plan, lines)
        path, data = get_progress(root, plan, lines)
        if not path.exists():
            atomic_json(path, data)
        atomic_json(root / PHASE_POINTER, {"phase": str(P13)})
    finally:
        PHASE = active_phase(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("activate-p13", "activate-p12", "validate", "next", "inventory", "matrix", "index"):
        sub.add_parser(name)
    intake = sub.add_parser("stage-p11", help="verify the approved ZIP and stage privately without changing the phase")
    intake.add_argument("archive", type=Path)
    c = sub.add_parser("context")
    c.add_argument("--include", choices=["skills", "quality"], action="append", default=[])
    c.add_argument("--files", action="store_true", help="append the workpack working set from context-map.json")
    c.add_argument("--budget", type=int, default=60000, help="warn (never truncate) above this many characters")
    for name in ("affected", "select", "test"):
        a = sub.add_parser(name)
        a.add_argument("--base", help="compare with this commit instead of the working tree")
        a.add_argument("--closure", action="store_true", help="transitive importers (gate-level selection)")
        if name == "test":
            a.add_argument("--all", action="store_true", help="full Python and Node suites")
            a.add_argument("--label", default="ltees")
            a.add_argument("--candidate", action="store_true",
                           help="run the frozen candidate's gate selection (clean tree, HEAD = candidate)")
            a.add_argument("--detach", action="store_true",
                           help="with --candidate: start a detached run and return its id (then 'wait')")
            a.add_argument("--retries", type=int, default=0, help="retry timeouts/crashes only (max 2)")
            a.add_argument("--timeout", type=int, default=3600, help="per command, seconds")
    cd = sub.add_parser("candidate")
    cd.add_argument("--base", required=True, help="last accepted commit (usually the previous checkpoint)")
    cd.add_argument("--add", action="append", default=[], metavar="NAME::COMMAND",
                    help="extra gate suite on the same revision (e.g. a11y::npm run qa:a11y)")
    w = sub.add_parser("wait")
    w.add_argument("run", nargs="?", help="run id (default: the newest run)")
    w.add_argument("--timeout", type=int, default=7200)
    sub.add_parser("runs")
    sp = sub.add_parser("stop")
    sp.add_argument("run")
    ex = sub.add_parser("_execute")
    ex.add_argument("run")
    ev = sub.add_parser("evidence")
    ev.add_argument("task")
    ev.add_argument("--gate", action="append", default=[], metavar="GATE=REF",
                    help="one per gate; '{report}' is replaced by the valid TASK-gate report")
    ev.add_argument("--metric", action="append", default=[], metavar="KEY=VALUE")
    rp = sub.add_parser("report")
    rp.add_argument("path", help="a qa-reports/ltees/*.json report")
    f = sub.add_parser("find")
    f.add_argument("term")
    d = sub.add_parser("deps")
    d.add_argument("path")
    u = sub.add_parser("usage")
    u.add_argument("result", type=Path, nargs="?", help="a claude --output-format json result")
    u.add_argument("--transcript", help="'auto' or a Claude Code transcript .jsonl")
    u.add_argument("--since")
    u.add_argument("--until")
    u.add_argument("--by-workpack", action="store_true", help="usage per checkpoint window, all sessions")
    st = sub.add_parser("status")
    st.add_argument("--no-fetch", action="store_true")
    r = sub.add_parser("reconcile")
    r.add_argument("--reason", required=True)
    k = sub.add_parser("checkpoint")
    k.add_argument("task")
    k.add_argument("evidence", type=Path)
    args = parser.parse_args()
    root = Path(git(Path.cwd(), "rev-parse", "--show-toplevel"))
    if args.command == "stage-p11":
        from ltees_intake import stage_p11
        check_branch(root)
        print(json.dumps(stage_p11(root, args.archive), indent=2))
        return
    global PHASE
    PHASE = active_phase(root)
    if args.command == "activate-p13":
        activate_p13(root)
        print("Activated", PHASE)
        return
    if args.command == "activate-p12":
        check_branch(root)
        if PHASE != P11 or git(root, "status", "--porcelain"):
            raise ValueError("Activation needs a clean P11 checkout")
        if (root / ".ltees/running.json").exists() or any(r["status"] == "running" for r in ltees_runs.runs(root)):
            raise ValueError("Verification in progress")
        if any((root / CANDIDATE.with_name(n)).exists() for n in
               ("candidate.json", "p11-corrections.json", "p12.json")):
            raise ValueError("Archive previous candidate before activating")
        for PHASE in (P11, CORRECTIONS):
            previous, source = read_plan(root, PHASE)
            validate(previous, source)
            if next_task(previous, set(get_progress(root, previous, source)[1]["completed"])):
                raise ValueError("Prior checkpoints incomplete")
        if "P11_OWNER_APPROVED_AND_CLOSED" not in (root / P11 / "CLOSURE.md").read_text():
            raise ValueError("P11 closure missing")
        PHASE = P12
    plan, lines = read_plan(root, PHASE)
    validate(plan, lines)
    emit = lambda value: print(json.dumps(value, ensure_ascii=False, indent=2))
    if args.command == "activate-p12":
        path, data = get_progress(root, plan, lines)
        if not path.exists():
            atomic_json(path, data)
        atomic_json(root / PHASE_POINTER, {"phase": str(P12)})
        print("Activated", PHASE)
    elif args.command == "validate":
        print("Validated source coverage and dependency order:", len(plan["tasks"]), "workpacks")
    elif args.command == "inventory":
        emit(inventory(root))
    elif args.command == "matrix":
        try:
            completed = get_progress(root, plan, lines)[1]["completed"]
        except ValueError:
            completed = {}
        emit(trace_matrix(plan, lines, completed))
    elif args.command == "index":
        _, stats = ltees_index.update(root)
        emit(stats)
    elif args.command == "find":
        emit(ltees_index.find(ltees_index.update(root)[0]["files"], args.term)[:80])
    elif args.command == "deps":
        emit(ltees_index.dependents(ltees_index.update(root)[0]["files"], args.path, root))
    elif args.command in ("affected", "select"):
        emit(affected(root, args.base, args.closure))
    elif args.command == "candidate":
        candidate = make_candidate(root, args.base, extra=args.add)
        emit({k: candidate[k] for k in ("sha", "base", "phase_gates")} |
             {"suites": [s["name"] for s in candidate["suites"]]})
    elif args.command == "_execute":
        ltees_runs.execute(root, args.run)
    elif args.command == "runs":
        emit([{k: r.get(k) for k in ("run_id", "status", "label", "sha", "attempts", "report")}
              for r in ltees_runs.runs(root)])
    elif args.command == "stop":
        emit({k: v for k, v in ltees_runs.stop(root, args.run).items() if k != "summary"})
    elif args.command == "wait":
        all_runs = ltees_runs.runs(root)
        run_id = args.run or (all_runs[-1]["run_id"] if all_runs else None)
        if not run_id:
            parser.error("no runs recorded")
        frozen = root / candidate_path()
        result = ltees_runs.wait(root, run_id, git(root, "rev-parse", "HEAD"),
                                 load(frozen)["sha"] if frozen.is_file() else None, args.timeout)
        if result.get("summary"):
            print("\n".join(result["summary"]))
        else:
            print(json.dumps({k: v for k, v in result.items() if k != "summary"}, ensure_ascii=False))
        if result["status"] != "passed" or result.get("stale"):
            sys.exit(1)
    elif args.command == "evidence":
        refs = dict(item.split("=", 1) for item in args.gate)
        metrics = dict(item.split("=", 1) for item in args.metric) or None
        print(build_evidence(root, plan, args.task, refs, metrics))
    elif args.command == "report":
        emit(ltees_report.failure_view(args.path, root))
    elif args.command == "test":
        candidate = base = None
        if args.candidate:
            path = root / candidate_path()
            if not path.is_file():
                parser.error("no candidate: run 'ltees candidate --base <sha>' first")
            frozen = load(path)
            if frozen.get("phase") != str(PHASE):
                parser.error("candidate belongs to a different phase")
            if PHASE in FROZEN_PHASES:
                check_branch(root)
                task = next_task(plan, set(get_progress(root, plan, lines)[1]["completed"]))
                if frozen.get("plan") != fingerprint(plan, lines):
                    parser.error("candidate specification changed")
                if not task or args.label != task["id"] + "-gate" or frozen.get("label") != args.label:
                    parser.error(f"wrong {PHASE.name} gate label")
            if git(root, "rev-parse", "HEAD") != frozen["sha"] or git(root, "status", "--porcelain"):
                parser.error("HEAD or the working tree differs from the candidate: commit, then refreeze")
            suites, candidate, base = frozen["suites"], frozen["sha"], frozen["base"]
            if args.detach:
                state = ltees_runs.start(root, frozen, args.label, args.timeout, args.retries)
                emit({k: state.get(k) for k in ("run_id", "status", "sha", "label", "pid", "reused")})
                return
        else:
            suites = ([{"name": "python", "commands": ["python -m unittest discover -s tests"]},
                       {"name": "node", "commands": ["node --test tests/test_*.cjs"]}]
                      if args.all else affected(root, args.base, args.closure)["suites"])
            base = args.base
        if not suites:
            print("No suites selected for the current changes.")
            return
        report = ltees_report.run_suites(root, suites, args.label, timeout=args.timeout,
                                         candidate=candidate, base=base,
                                         plan=frozen.get("plan") if args.candidate else None)
        print("\n".join(ltees_report.summary_lines(report)))
        if report["status"] != "passed":
            sys.exit(1)
    elif args.command == "usage":
        if args.by_workpack:
            _, data = get_progress(root, plan, lines)
            marks = sorted((r.get("recorded"), t) for t, r in data["completed"].items() if r.get("recorded"))
            windows, start = [], None
            for stamp, task_id in marks + [(None, "active")]:
                windows.append({"workpack": task_id, **ltees_report.window_usage(root, start, stamp)})
                start = stamp
            emit(windows)
        elif args.transcript:
            path = ltees_report.latest_transcript(root) if args.transcript == "auto" else Path(args.transcript)
            emit(ltees_report.transcript_usage(path, args.since, args.until))
        elif args.result:
            emit(usage(args.result))
        else:
            parser.error("give a result file or --transcript")
    elif args.command == "status":
        result = status(root, plan, lines, fetch=not args.no_fetch)
        emit(result)
        if not result["ok"]:
            sys.exit(1)
    elif args.command == "reconcile":
        emit(reconcile(root, plan, lines, args.reason))
    elif args.command == "checkpoint":
        print("Checkpoint written:", checkpoint(root, plan, lines, args.task, args.evidence))
    else:
        _, state = get_progress(root, plan, lines)
        task = next_task(plan, set(state["completed"]))
        if not task:
            print(f"{PHASE}: All planned workpacks attested. Final independent verification required.")
        elif args.command == "next":
            emit(task)
        else:
            text = context(plan, lines, task, args.include,
                           working_set(root, task["id"]) if args.files else None)
            budget_report(text, args.budget)
            print(text, end="")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        print("LTEES:", str(error), file=sys.stderr)
        sys.exit(1)
