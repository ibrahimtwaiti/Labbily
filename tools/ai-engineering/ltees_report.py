"""Structured test reports and usage accounting for LTEES.

Full logs are kept in qa-reports/ltees/ (ignored by Git); the agent reads the
short JSON summary and opens a log only for a failure. Usage comes from the
Claude Code session transcript (JSONL) when available; unknown counters are
reported as unknown, never as zero.
"""
import json
import os
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

REPORT_DIR = Path("qa-reports/ltees")
COUNTERS = ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")


def parse_output(text):
    """Extract counts and failing test names from unittest, node --test or Playwright output."""
    text = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", text)  # the line reporter redraws with cursor codes
    counts, failures = {}, []
    ran = re.findall(r"^Ran (\d+) tests? in ([\d.]+)s", text, re.M)
    if ran:
        counts["tests"] = sum(int(n) for n, _ in ran)
        for outcome in re.findall(r"^(OK|FAILED)(?: \(([^)]*)\))?$", text, re.M):
            for part in outcome[1].split(","):
                if "=" in part:
                    key, value = part.strip().split("=")
                    counts[key] = counts.get(key, 0) + int(value)
        failures += re.findall(r"^(?:FAIL|ERROR): (\S+ \([^)]+\))", text, re.M)
    tap = {k: int(v) for k, v in re.findall(r"^# (tests|pass|fail|skipped|cancelled|todo) (\d+)$", text, re.M)}
    if tap:
        for key, value in tap.items():
            counts["tests" if key == "tests" else key] = counts.get(key, 0) + value
        failures += [f.strip() for f in re.findall(r"^\s*not ok \d+ - (.+)$", text, re.M)]
    pw = re.findall(r"^\s+(\d+) (passed|failed|flaky|skipped|did not run|interrupted)\b", text, re.M)
    if pw:
        for n, key in pw:
            key = key.replace(" ", "_")
            counts[key] = counts.get(key, 0) + int(n)
        failures += re.findall(r"^\s+\d+\) (\[[\w-]+\] › .+?)\s*$", text, re.M)
    return counts, list(dict.fromkeys(failures))


def excerpts(text, limit=6, lines=14):
    """Short failure blocks (unittest tracebacks, node 'not ok' details, Playwright errors).

    They go into the JSON report so a failure can be diagnosed without reading the full log.
    """
    blocks = []
    for match in re.finditer(r"^(?:FAIL|ERROR): .+?(?=^-{20,}|^={20,}|\Z)", text, re.M | re.S):
        blocks.append(match.group(0))
    for match in re.finditer(r"^\s*not ok \d+ - .+?(?=^\s*(?:not )?ok \d+ |^# tests|\Z)", text, re.M | re.S):
        blocks.append(match.group(0))
    for match in re.finditer(r"^\s+\d+\) \[[\w-]+\] › .+?(?=^\s+\d+\) \[|^\s+\d+ (?:passed|failed)|\Z)", text, re.M | re.S):
        blocks.append(match.group(0))
    trimmed = []
    for block in blocks[:limit]:
        kept = [line.rstrip() for line in block.strip().splitlines() if line.strip()]
        trimmed.append("\n".join(kept[:lines]))
    return trimmed


def tree_state(root):
    """HEAD plus a digest of every uncommitted change (tracked and untracked files)."""
    head = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
    porcelain = subprocess.check_output(["git", "-C", str(root), "status", "--porcelain"], text=True)
    diff = subprocess.check_output(["git", "-C", str(root), "diff", "HEAD"], text=True) if porcelain else ""
    import hashlib
    return {"head": head, "clean": not porcelain.strip(),
            "digest": hashlib.sha256((porcelain + diff).encode()).hexdigest()[:16]}


def run_suites(root, suites, label, timeout=3600, candidate=None, base=None, plan=None):
    """Run each command, keep the full log on disk and return a compact report.

    With a candidate the tree must stay exactly as it was: if HEAD or any file changes while
    the suites run, the report is marked 'invalidated' and cannot back a checkpoint.
    """
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")  # unique per run
    out_dir = root / REPORT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    before = tree_state(root)
    head = before["head"]
    dirty = bool(subprocess.check_output(["git", "-C", str(root), "status", "--porcelain",
                                          "--untracked-files=no"], text=True).strip())
    running = root / ".ltees" / "running.json"
    running.parent.mkdir(exist_ok=True)
    running.write_text(json.dumps({"label": label, "sha": head, "pid": os.getpid(),
                                   "started": stamp}) + "\n", encoding="utf-8")
    results = []
    env = dict(os.environ, PYTHONWARNINGS="ignore", FORCE_COLOR="0", NO_COLOR="1")
    for suite in suites:
        for index, command in enumerate(suite["commands"]):
            log = out_dir / f"{stamp}-{label}-{suite['name']}-{index}.log"
            started = time.perf_counter()
            try:
                proc = subprocess.run(command, shell=True, cwd=root, env=env, text=True,
                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)
                code, text = proc.returncode, proc.stdout
            except subprocess.TimeoutExpired as error:
                code, text = 124, (error.stdout or "") if isinstance(error.stdout, str) else ""
                text += f"\nLTEES: timed out after {timeout}s"
            log.write_text(text, encoding="utf-8")
            counts, failures = parse_output(text)
            entry = {"suite": suite["name"], "command": command, "exit": code,
                     "seconds": round(time.perf_counter() - started, 1), "counts": counts,
                     "failures": failures[:25], "failure_count": len(failures),
                     "log": str(log.relative_to(root))}
            if code:
                entry["excerpts"] = excerpts(text)
                if not counts:  # the command itself failed (bad flag, missing tool): show why
                    entry["head"] = [line for line in text.splitlines() if line.strip()][:6]
            results.append(entry)
    running.unlink(missing_ok=True)
    after = tree_state(root)
    status = "passed" if results and all(r["exit"] == 0 for r in results) else "failed"
    if status == "passed" and after != before:
        status = "invalidated"  # code changed under the run: the evidence describes no single state
    report = {"schema": 2, "label": label, "sha": head, "dirty": dirty, "base": base,
              "candidate": candidate, "tree": {"before": before, "after": after},
              "finished": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "status": status, "results": results}
    if plan:
        report["plan"] = plan
        if not before["clean"] or candidate != head:
            report["status"] = "invalidated"
    path = out_dir / f"{stamp}-{label}.json"
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    report["path"] = str(path.relative_to(root))
    return report


def summary_lines(report):
    lines = [f"{report['status'].upper()} {report['label']} at {report['sha'][:7]}"
             f"{' (dirty tree)' if report['dirty'] else ''} -> {report['path']}"]
    for r in report["results"]:
        counts = " ".join(f"{k}={v}" for k, v in r["counts"].items()) or "no counts parsed"
        lines.append(f"  [{'ok' if r['exit'] == 0 else 'exit ' + str(r['exit'])}] {r['suite']}: {counts} "
                     f"({r['seconds']}s) {r['command'][:90]}")
        for name in r["failures"][:10]:
            lines.append("      - " + name)
        for line in r.get("head", []):
            lines.append("      | " + line[:160])
        if r["exit"]:
            lines.append("      log: " + r["log"] + "  (excerpts: ltees report " + report["path"] + ")")
    if report["status"] == "invalidated":
        lines.append("  HEAD or the working tree changed during the run: rerun on a stable candidate")
    return lines


def failure_view(report_path, root):
    """Only what a debugging step needs: failing tests and their excerpts, never passing logs."""
    report = json.loads((root / report_path).read_text(encoding="utf-8"))
    return {"status": report["status"], "sha": report["sha"], "label": report["label"],
            "failed": [{k: r.get(k) for k in ("suite", "command", "exit", "failures", "excerpts", "head", "log")}
                       for r in report["results"] if r["exit"]]}


def verify_report(root, reference, head):
    """Check a 'report:<path>' gate reference: passing, clean, and run on HEAD or an ancestor."""
    path = root / reference
    if not path.is_file():
        raise ValueError("Report not found: " + reference)
    report = json.loads(path.read_text(encoding="utf-8"))
    if report.get("status") != "passed" or report.get("dirty"):
        raise ValueError("Report is not a clean passing run: " + reference)
    sha = report.get("sha", "")
    if not re.fullmatch(r"[a-f0-9]{40}", sha) or subprocess.run(
            ["git", "-C", str(root), "merge-base", "--is-ancestor", sha, head],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        raise ValueError("Report was not run on this history: " + reference)
    return {"sha": sha, "label": report.get("label"),
            "suites": sorted({r["suite"] for r in report.get("results", [])}),
            "counts": [r["counts"] for r in report.get("results", [])]}


# ---- usage ---------------------------------------------------------------

def transcript_dir(root):
    slug = re.sub(r"[^A-Za-z0-9]", "-", str(Path(root).resolve()))
    return Path.home() / ".claude" / "projects" / slug


def latest_transcript(root):
    files = sorted(transcript_dir(root).glob("*.jsonl"), key=lambda p: p.stat().st_mtime)
    if not files:
        raise ValueError("No Claude Code transcript found; usage unavailable in this runtime")
    return files[-1]


def window_usage(root, since=None, until=None):
    """Usage over every session transcript of this project inside [since, until).

    Adds what one transcript cannot show: how many sessions touched the window, how many
    times the same file was read again, and how many ltees runs repeated a label (reruns).
    Unreported counters stay absent rather than zero.
    """
    totals, sessions, reads, repeated = {}, 0, {}, 0
    responses = tools = 0
    for path in sorted(transcript_dir(root).glob("*.jsonl")):
        part = transcript_usage(path, since, until)
        if not part["api_responses"]:
            continue
        sessions += 1
        responses += part["api_responses"]
        tools += part["tool_calls"]
        for key, value in part["counters"].items():
            totals[key] = totals.get(key, 0) + value
        for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
            if '"tool_use"' not in raw:
                continue
            try:
                entry = json.loads(raw)
            except json.JSONDecodeError:
                continue
            stamp = entry.get("timestamp") or ""
            if (since and stamp < since) or (until and stamp >= until):
                continue
            for block in (entry.get("message") or {}).get("content") or []:
                if isinstance(block, dict) and block.get("type") == "tool_use" and block.get("name") == "Read":
                    target = (block.get("input") or {}).get("file_path")
                    if target:
                        repeated += target in reads
                        reads[target] = reads.get(target, 0) + 1
    labels = {}
    for report in (root / REPORT_DIR).glob("*.json"):
        stamp = report.name[:15]
        iso = f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]}T{stamp[9:11]}:{stamp[11:13]}:{stamp[13:15]}"
        if (since and iso < since[:19]) or (until and iso >= until[:19]):
            continue
        label = report.name.split("Z-", 1)[-1].removesuffix(".json")
        labels[label] = labels.get(label, 0) + 1
    return {"since": since, "until": until, "sessions": sessions, "api_responses": responses,
            "tool_calls": tools, "counters": totals, "repeated_file_reads": repeated,
            "test_runs": sum(labels.values()), "test_reruns": sum(n - 1 for n in labels.values() if n > 1),
            "note": "Local Claude Code transcripts; subscription quota accounting may differ."}


def transcript_usage(path, since=None, until=None):
    """Sum usage once per API response (streamed entries repeat the same message id)."""
    per_message, models, tools, turns, compactions = {}, {}, 0, 0, 0
    first = last = None
    files = [Path(path)]
    sub = Path(path).with_suffix("") / "subagents"
    if sub.is_dir():
        files += sorted(sub.glob("*.jsonl"))
    for file in files:
        for raw in file.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                entry = json.loads(raw)
            except json.JSONDecodeError:
                continue
            stamp = entry.get("timestamp")
            if stamp and ((since and stamp < since) or (until and stamp > until)):
                continue
            if entry.get("type") == "user" and not entry.get("isMeta") and isinstance(
                    (entry.get("message") or {}).get("content"), str):
                turns += 1
            if entry.get("type") == "system" and entry.get("subtype") == "compact_boundary":
                compactions += 1
            message = entry.get("message")
            if entry.get("type") != "assistant" or not isinstance(message, dict):
                continue
            usage = message.get("usage")
            key = message.get("id") or entry.get("requestId") or entry.get("uuid")
            if isinstance(usage, dict):
                prior = per_message.get(key, {})
                per_message[key] = {k: max(prior.get(k, 0), usage[k]) for k in COUNTERS
                                    if isinstance(usage.get(k), int)} | {"model": message.get("model")}
            for block in message.get("content") or []:
                if isinstance(block, dict) and block.get("type") == "tool_use":
                    tools += 1
            if stamp:
                first, last = first or stamp, stamp
    # A counter no response reported stays absent: unknown is not zero.
    totals = {k: sum(m[k] for m in per_message.values() if k in m) for k in COUNTERS
              if any(k in m for m in per_message.values())}
    for m in per_message.values():
        models[m.get("model") or "unknown"] = models.get(m.get("model") or "unknown", 0) + 1
    return {"source": str(path), "api_responses": len(per_message), "tool_calls": tools,
            "user_prompts": turns, "compactions": compactions, "first": first, "last": last,
            "counters": totals, "models": models,
            "note": "Counts from the local Claude Code transcript; subscription quota accounting may differ."}
