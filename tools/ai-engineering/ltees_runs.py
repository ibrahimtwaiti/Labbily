"""Gate run lifecycle for LTEES: identifiers, persistent state, one idempotent completion event.

A gate run is a detached OS process (its own session and process group) that executes the
frozen candidate's suites and records its state in .ltees/runs/<run-id>.json. When it ends it
appends exactly one completion event to .ltees/events.jsonl. `wait` blocks in a script (not in
the model) until the run is terminal, rejects stale runs (candidate or HEAD moved) and reports a
completion once: a second wait on the same event says "already delivered" in one line.
A run whose process died without a terminal state is marked crashed on the next look.
No queue, database or service: files, PIDs and process groups only.
"""
import json
import os
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import ltees_report

RUNS = Path(".ltees") / "runs"
EVENTS = Path(".ltees") / "events.jsonl"
DELIVERED = Path(".ltees") / "delivered.json"
TERMINAL = {"passed", "failed", "invalidated", "timeout", "crashed", "stopped"}
RETRYABLE = {"timeout", "crashed"}  # infrastructure outcomes only; failing tests are never retried
_SPAWNED = []  # detached executors outlive the handle; keeping it avoids a spurious ResourceWarning


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def new_id(label, sha):
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f") + "-" + sha[:8] + "-" + label


def path_of(root, run_id):
    return root / RUNS / (run_id + ".json")


def read(root, run_id):
    return json.loads(path_of(root, run_id).read_text(encoding="utf-8"))


def alive(pid):
    try:
        os.kill(pid, 0)
    except (OSError, TypeError):
        return False
    try:  # a zombie child of this process is not alive
        return not os.waitpid(pid, os.WNOHANG)[0]
    except ChildProcessError:
        return True


def emit(root, state):
    """Append the run's completion event once (idempotent by event id)."""
    event_id = state["run_id"] + ":" + state["status"]
    events = root / EVENTS
    if events.is_file() and any(json.loads(line).get("id") == event_id
                                for line in events.read_text(encoding="utf-8").splitlines() if line.strip()):
        return False
    events.parent.mkdir(parents=True, exist_ok=True)
    with events.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps({"id": event_id, "run_id": state["run_id"], "status": state["status"],
                                 "sha": state["sha"], "label": state["label"], "report": state.get("report"),
                                 "at": now()}) + "\n")
    return True


def refresh(root, run_id):
    """Recover a run whose process vanished without writing a terminal state."""
    state = read(root, run_id)
    if state["status"] not in TERMINAL and not alive(state.get("pid")):
        state.update(status="crashed", finished=now())
        _atomic(path_of(root, run_id), state)
        (root / ".ltees" / "running.json").unlink(missing_ok=True)
        emit(root, state)
    return state


def runs(root):
    folder = root / RUNS
    return [refresh(root, p.stem) for p in sorted(folder.glob("*.json"))] if folder.is_dir() else []


def start(root, candidate, label, timeout=3600, retries=0, tool=None):
    """Spawn the detached executor for a frozen candidate; return its state immediately."""
    active = [r for r in runs(root) if r["status"] == "running" and r["sha"] == candidate["sha"] and r["label"] == label]
    if active:  # idempotent: the same candidate and label are already being verified
        return active[-1] | {"reused": True}
    run_id = new_id(label, candidate["sha"])
    state = {"run_id": run_id, "label": label, "sha": candidate["sha"], "base": candidate.get("base"),
             "plan": candidate.get("plan"), "suites": candidate["suites"], "timeout": timeout, "retries": min(int(retries), 2),
             "attempts": 0, "status": "starting", "created": now()}
    _atomic(path_of(root, run_id), state)
    with (root / RUNS / (run_id + ".log")).open("w") as log:  # the child keeps its own descriptor
        process = subprocess.Popen([sys.executable, str(tool or Path(__file__).with_name("ltees.py")), "_execute", run_id],
                                   cwd=root, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    _SPAWNED.append(process)
    state.update(status="running", pid=process.pid, pgid=process.pid, started=now())
    _atomic(path_of(root, run_id), state)
    return state


def execute(root, run_id):
    """Child side: run the suites, retry only infrastructure outcomes, record and emit once."""
    state = read(root, run_id)
    state.update(pid=os.getpid(), status="running")
    _atomic(path_of(root, run_id), state)
    while True:
        state["attempts"] += 1
        report = ltees_report.run_suites(root, state["suites"], state["label"], timeout=state["timeout"],
                                         candidate=state["sha"], base=state.get("base"), plan=state.get("plan"))
        outcome = report["status"]
        if outcome == "failed" and any(r["exit"] == 124 for r in report["results"]):
            outcome = "timeout"
        if outcome in RETRYABLE and state["attempts"] <= state["retries"]:
            continue
        break
    state.update(status=outcome, finished=now(), report=report["path"],
                 summary=ltees_report.summary_lines(report))
    _atomic(path_of(root, run_id), state)
    emit(root, state)
    return state


def stop(root, run_id):
    state = refresh(root, run_id)
    if state["status"] in TERMINAL:
        return state
    try:
        os.killpg(state["pgid"], signal.SIGTERM)
    except (OSError, KeyError):
        pass
    state.update(status="stopped", finished=now())
    _atomic(path_of(root, run_id), state)
    (root / ".ltees" / "running.json").unlink(missing_ok=True)
    emit(root, state)
    return state


def wait(root, run_id, head, candidate_sha, timeout=7200, interval=5.0):
    """Block until terminal; return one compact result, or 'stale' / 'already delivered'."""
    deadline = time.monotonic() + timeout
    state = refresh(root, run_id)
    while state["status"] not in TERMINAL:
        if time.monotonic() > deadline:
            return {"run_id": run_id, "status": "waiting", "note": f"still running after {timeout}s"}
        time.sleep(interval)
        state = refresh(root, run_id)
    result = {"run_id": run_id, "status": state["status"], "sha": state["sha"][:12], "report": state.get("report")}
    if state["sha"] != head or (candidate_sha and state["sha"] != candidate_sha):
        return result | {"stale": True, "note": "the candidate or HEAD moved since this run started; its result is not current"}
    event_id = run_id + ":" + state["status"]
    delivered_path = root / DELIVERED
    delivered = json.loads(delivered_path.read_text()) if delivered_path.is_file() else []
    if event_id in delivered:
        return result | {"duplicate": True, "note": "already delivered"}
    _atomic(delivered_path, delivered + [event_id])
    return result | {"summary": state.get("summary", [])}
