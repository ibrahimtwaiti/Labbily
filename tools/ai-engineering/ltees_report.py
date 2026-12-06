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
            counts[key.replace(" ", "_")] = counts.get(key, 0) + int(n)
        failures += re.findall(r"^\s+\d+\) (\[[\w-]+\] › .+?)\s*$", text, re.M)
    return counts, list(dict.fromkeys(failures))


def run_suites(root, suites, label, timeout=3600):
    """Run each command, keep the full log on disk and return a compact report."""
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")  # unique per run
    out_dir = root / REPORT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    head = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
    dirty = bool(subprocess.check_output(["git", "-C", str(root), "status", "--porcelain",
                                          "--untracked-files=no"], text=True).strip())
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
            results.append({"suite": suite["name"], "command": command, "exit": code,
                            "seconds": round(time.perf_counter() - started, 1), "counts": counts,
                            "failures": failures[:25], "failure_count": len(failures),
                            "log": str(log.relative_to(root))})
    report = {"schema": 1, "label": label, "sha": head, "dirty": dirty,
              "finished": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "status": "passed" if results and all(r["exit"] == 0 for r in results) else "failed",
              "results": results}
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
        if r["exit"] and not r["failures"]:
            lines.append("      log: " + r["log"])
    return lines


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
    totals = {k: sum(m.get(k, 0) for m in per_message.values()) for k in COUNTERS}
    for m in per_message.values():
        models[m.get("model") or "unknown"] = models.get(m.get("model") or "unknown", 0) + 1
    return {"source": str(path), "api_responses": len(per_message), "tool_calls": tools,
            "user_prompts": turns, "compactions": compactions, "first": first, "last": last,
            "counters": totals, "models": models,
            "note": "Counts from the local Claude Code transcript; subscription quota accounting may differ."}
