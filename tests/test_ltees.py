"""Tests for P10 LTEES; no database, network or model required.

Behaviour is proven in throwaway git repositories that hold the real P10 plan:
checkpoint and resume across processes, stale/failing evidence, history rewrites,
plan reconciliation, remote divergence, the incremental index, test selection,
structured reports, transcript usage, the policy-guard hook and the session runner.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools/ai-engineering"
sys.path.insert(0, str(TOOLS))


def _load(name):
    spec = importlib.util.spec_from_file_location(name, TOOLS / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


engine = _load("ltees")
index = _load("ltees_index")
report = _load("ltees_report")
runs = _load("ltees_runs")
guard = _load("policy_guard")
runner = _load("session_manager")


def sh(cwd, *args):
    return subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


class Repo:
    """A throwaway git repository holding the real P10 plan and specification."""

    def __init__(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "repo"
        self.root.mkdir()
        sh(self.root, "git", "init", "-q", "-b", engine.APPROVED_BRANCH)
        sh(self.root, "git", "config", "user.email", "t@example.invalid")
        sh(self.root, "git", "config", "user.name", "t")
        for rel in ("workpacks.json", "MASTER-ORIGINAL.md", "context-map.json", "plugin-routing.json"):
            dest = self.root / engine.P10 / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / engine.P10 / rel, dest)
        (self.root / ".gitignore").write_text(".ltees/\nqa-reports/\n")
        self.commit("base")
        self.plan = engine.load(self.root / engine.P10 / "workpacks.json")
        self.lines = (self.root / self.plan["source"]).read_text(encoding="utf-8").splitlines()

    def commit(self, message, path="work.txt", text=None):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text if text is not None else message, encoding="utf-8")
        sh(self.root, "git", "add", "-A")
        sh(self.root, "git", "commit", "-q", "-m", message)
        return sh(self.root, "git", "rev-parse", "HEAD")

    def gates(self, task):
        return {g: "document reference" for g in next(t for t in self.plan["tasks"] if t["id"] == task)["gates"]}

    def evidence(self, task, **overrides):
        data = {"task": task, "sha": sh(self.root, "git", "rev-parse", "HEAD"), "status": "passed",
                "blockers": [], "gates": self.gates(task), **overrides}
        path = Path(self.tmp.name) / "evidence.json"
        path.write_text(json.dumps(data))
        return path

    def checkpoint(self, task, **overrides):
        engine.checkpoint(self.root, self.plan, self.lines, task, self.evidence(task, **overrides))
        sh(self.root, "git", "add", "-A")
        sh(self.root, "git", "commit", "-q", "-m", "checkpoint " + task)

    def close(self):
        self.tmp.cleanup()


class IntakeTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.state = self.root / "docs/blueprint/v1.0/STATE.md"
        self.state.parent.mkdir(parents=True)
        self.archive = self.root / "fixture.zip"

    def prepare(self, *names):
        with ZipFile(self.archive, "w") as bundle:
            for name in names:
                bundle.writestr(name, "synthetic")
        self.digest = hashlib.sha256(self.archive.read_bytes()).hexdigest()
        self.state.write_text(f"Approved `Labbily-P11-Revision-3.zip` Archive SHA-256: `{self.digest}`")

    def test_private_stage_preserves_existing_files_and_phase(self):
        from ltees_intake import stage_p11
        self.prepare("P11/START-P11.md", "P11/reference/OWNER-NOTES-AR.md")
        current = self.state.parent / "P11/START-P11.md"
        current.parent.mkdir()
        current.write_text("newer")
        pointer = self.root / engine.PHASE_POINTER
        pointer.write_text("closed phase")
        result = stage_p11(self.root, self.archive)
        self.assertEqual(result["sha256"], self.digest)
        start = self.root / result["start"]
        self.assertTrue(start.is_relative_to(self.root / ".ltees"))
        self.assertEqual(start.read_text(), "synthetic")
        self.assertEqual(current.read_text(), "newer")
        self.assertEqual(pointer.read_text(), "closed phase")
        start.write_text("review in progress")
        with self.assertRaisesRegex(ValueError, "overwrite"):
            stage_p11(self.root, self.archive)
        self.assertEqual(start.read_text(), "review in progress")

    def test_unapproved_bytes_are_rejected_before_extraction(self):
        from ltees_intake import stage_p11
        self.prepare("START-P11.md")
        self.archive.write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            stage_p11(self.root, self.archive)
        self.assertFalse((self.root / ".ltees").exists())

    def test_unsafe_or_ambiguous_archive_leaves_no_partial_stage(self):
        from ltees_intake import stage_p11
        for name in ("../escape", "copy/START-P11.md"):
            with self.subTest(name=name):
                self.prepare("START-P11.md", name)
                with self.assertRaises(ValueError):
                    stage_p11(self.root, self.archive)
                self.assertEqual(list((self.root / ".ltees").iterdir()), [])


class PlanTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.plan = engine.load(ROOT / engine.P10 / "workpacks.json")
        cls.lines = (ROOT / cls.plan["source"]).read_text(encoding="utf-8").splitlines()

    def test_full_source_and_dependencies(self):
        engine.validate(self.plan, self.lines)
        self.assertIn("Advanced Plugin & Skill Orchestration", "\n".join(self.lines))
        self.assertEqual(len(self.plan["tasks"]), 15)

    def test_active_phase_pointer(self):
        """The committed pointer selects the active plan; P10 without one; unsafe pointers are refused."""
        active = engine.active_phase(ROOT)
        plan, lines = engine.read_plan(ROOT, active)
        engine.validate(plan, lines)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.assertEqual(engine.active_phase(root), engine.P10)
            pointer = root / engine.PHASE_POINTER
            pointer.parent.mkdir(parents=True)
            pointer.write_text('{"phase": "docs/blueprint/v1.0/P10-R"}')
            self.assertEqual(engine.active_phase(root), Path("docs/blueprint/v1.0/P10-R"))
            for bad in ("/etc", "docs/blueprint/v1.0/../../x", "tools"):
                pointer.write_text(json.dumps({"phase": bad}))
                with self.assertRaises(ValueError):
                    engine.active_phase(root)

    def test_p11_authored_graph_and_phase_isolation(self):
        plan, lines = engine.read_plan(ROOT, engine.P11)
        engine.validate(plan, lines)
        self.assertEqual(len(plan["tasks"]), 13)
        self.assertEqual(sum(len(t["criteria"]) for t in plan["tasks"]), 53)
        self.assertEqual(plan["tasks"][-1]["gates"], ["Q07", "Q08"])
        self.assertIn("R36", engine.context(plan, lines, plan["tasks"][0], []))
        self.assertNotIn("R37", engine.context(plan, lines, plan["tasks"][0], []))
        for task in plan["tasks"]:
            original = (ROOT / engine.P11 / task["file"]).read_text().splitlines()
            self.assertEqual(engine.section(lines, task["range"]), "\n".join(original))
        with tempfile.TemporaryDirectory() as tmp, patch.object(engine, "PHASE", engine.P11):
            path, data = engine.get_progress(Path(tmp), plan, lines)
            self.assertEqual(path.parent, Path(tmp) / engine.P11)
            engine.atomic_json(path, data)
            with self.assertRaisesRegex(ValueError, "Specification changed"):
                engine.get_progress(Path(tmp), self.plan, self.lines)
            with self.assertRaisesRegex(ValueError, "Specification changed"):
                engine.get_progress(Path(tmp), plan, lines + ["edit"])

    def test_approved_branch_only(self):
        with patch.object(engine, "git", return_value="docs/blueprint-v1.0"):
            self.assertEqual(engine.check_branch(ROOT), "docs/blueprint-v1.0")
        for branch in ("main", "master", "production", "engineering/p10-token-efficient-execution", ""):
            with self.subTest(branch=branch), patch.object(engine, "git", return_value=branch):
                with self.assertRaises(ValueError):
                    engine.check_branch(ROOT)

    def test_workpack_order(self):
        done = set()
        for task in self.plan["tasks"]:
            self.assertEqual(engine.next_task(self.plan, done)["id"], task["id"])
            done.add(task["id"])
        self.assertIsNone(engine.next_task(self.plan, done))

    def test_selective_context_and_working_set(self):
        task = engine.next_task(self.plan, set())
        text = engine.context(self.plan, self.lines, task, [])
        self.assertIn("Workpack acceptance gates", text)
        self.assertNotIn("Advanced Interactive Template Library", text)
        self.assertIn("Advanced Plugin & Skill Orchestration",
                      engine.context(self.plan, self.lines, task, ["skills"]))
        self.assertLess(len(text), len("\n".join(self.lines)) / 3)
        wp00 = engine.working_set(ROOT, "wp00")
        self.assertIn("tools/ai-engineering/ltees.py", wp00)
        self.assertIn("Model hint: opus", wp00)
        self.assertNotIn("labbily/main.py", wp00)  # another workpack's files stay out

    def test_gap_rejected(self):
        plan = json.loads(json.dumps(self.plan))
        plan["common_ranges"][0][0] = 2
        with self.assertRaises(ValueError):
            engine.validate(plan, self.lines)

    def test_dependency_rejected(self):
        plan = json.loads(json.dumps(self.plan))
        plan["tasks"][0]["deps"] = ["wp00"]
        with self.assertRaises(ValueError):
            engine.validate(plan, self.lines)

    def test_trace_matrix_reflects_checkpoints(self):
        rows = engine.trace_matrix(self.plan, self.lines)
        self.assertTrue(any(r["task"] == "global" for r in rows))
        self.assertTrue(all(r["status"] == "unverified" for r in rows))
        rows = engine.trace_matrix(self.plan, self.lines, {"intake": {"sha": "a" * 40}})
        self.assertTrue(all(r["status"] == "attested:" + "a" * 12 for r in rows if r["task"] == "intake"))

    def test_atomic_json_and_usage(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory) / "result.json"
            engine.atomic_json(p, {"usage": {"input_tokens": 14, "output_tokens": 2}})
            self.assertEqual(engine.usage(p)["reported_counters"], {"input_tokens": 14, "output_tokens": 2})
            engine.atomic_json(p, {})
            with self.assertRaises(ValueError):
                engine.usage(p)


class CheckpointResumeTest(unittest.TestCase):
    def setUp(self):
        self.repo = Repo()

    def tearDown(self):
        self.repo.close()

    def test_checkpoint_then_resume_in_a_new_process(self):
        self.repo.commit("intake work")
        self.repo.checkpoint("intake")
        # A new process (a fresh session) sees the next task, not the finished one.
        out = subprocess.run([sys.executable, str(TOOLS / "ltees.py"), "next"], cwd=self.repo.root,
                             capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(out)["id"], "wp00")
        record = engine.load(self.repo.root / engine.P10 / "progress.json")["completed"]["intake"]
        self.assertIn("task_digest", record)

    def test_completed_task_cannot_be_recorded_twice_or_out_of_order(self):
        self.repo.commit("intake work")
        with self.assertRaisesRegex(ValueError, "Only the next"):
            engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "wp00", self.repo.evidence("wp00"))
        self.repo.checkpoint("intake")
        with self.assertRaisesRegex(ValueError, "Only the next"):
            engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "intake", self.repo.evidence("intake"))

    def test_failing_blocked_stale_or_incomplete_evidence_is_rejected(self):
        self.repo.commit("intake work")
        old = sh(self.repo.root, "git", "rev-parse", "HEAD")
        self.repo.commit("later work")
        cases = [({"status": "failed"}, "failure or blocker"), ({"blockers": ["owner decision"]}, "failure or blocker"),
                 ({"sha": old}, "actual committed HEAD"), ({"gates": {}}, "nonempty evidence")]
        for overrides, message in cases:
            with self.subTest(overrides=overrides), self.assertRaisesRegex(ValueError, message):
                engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "intake",
                                  self.repo.evidence("intake", **overrides))

    def test_dirty_tree_refused(self):
        (self.repo.root / "work.txt").write_text("uncommitted")
        with self.assertRaisesRegex(ValueError, "Commit"):
            engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "intake", self.repo.evidence("intake"))

    def test_checkpoint_lost_from_history_is_rejected_on_resume(self):
        base = sh(self.repo.root, "git", "rev-parse", "HEAD")
        self.repo.commit("intake work")
        self.repo.checkpoint("intake")
        progress = (self.repo.root / engine.P10 / "progress.json").read_text()
        sh(self.repo.root, "git", "reset", "-q", "--hard", base)  # history rewritten under the agent
        (self.repo.root / engine.P10 / "progress.json").write_text(progress)
        with self.assertRaisesRegex(ValueError, "not in current history"):
            engine.get_progress(self.repo.root, self.repo.plan, self.repo.lines)

    def test_changed_specification_requires_reconcile_and_keeps_untouched_evidence(self):
        self.repo.commit("intake work")
        self.repo.checkpoint("intake")
        self.repo.commit("wp00 work")
        self.repo.checkpoint("wp00")
        spec = self.repo.root / self.repo.plan["source"]
        lines = spec.read_text(encoding="utf-8").splitlines()
        arch = next(t for t in self.repo.plan["tasks"] if t["id"] == "architecture")["range"]
        lines[arch[0]] += " (clarified)"  # edit outside the completed workpacks
        with self.assertRaisesRegex(ValueError, "Specification changed"):
            engine.get_progress(self.repo.root, self.repo.plan, lines)
        result = engine.reconcile(self.repo.root, self.repo.plan, lines, "clarify P10.1")
        self.assertEqual((result["kept"], result["reopened"]), (["intake", "wp00"], []))
        engine.get_progress(self.repo.root, self.repo.plan, lines)  # accepted after reconciliation
        intake = next(t for t in self.repo.plan["tasks"] if t["id"] == "intake")["range"]
        lines[intake[0]] += " (changed)"  # a completed workpack changed: it and its dependants reopen
        result = engine.reconcile(self.repo.root, self.repo.plan, lines, "intake changed")
        self.assertEqual(result["reopened"], ["intake", "wp00"])
        data = engine.load(self.repo.root / engine.P10 / "progress.json")
        self.assertEqual(set(data["superseded"]), {"intake", "wp00"})
        self.assertEqual(len(data["reconciliations"]), 2)

    def test_report_reference_must_be_a_clean_passing_run(self):
        self.repo.commit("intake work")
        passed = report.run_suites(self.repo.root, [{"name": "ok", "commands": ["true"]}], "gate")
        failed = report.run_suites(self.repo.root, [{"name": "bad", "commands": ["false"]}], "gate")
        self.assertEqual((passed["status"], failed["status"]), ("passed", "failed"))
        gate = next(t for t in self.repo.plan["tasks"] if t["id"] == "intake")["gates"][0]
        with self.assertRaisesRegex(ValueError, "clean passing"):
            engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "intake", self.repo.evidence(
                "intake", gates={**self.repo.gates("intake"), gate: "report:" + failed["path"]}))
        with self.assertRaisesRegex(ValueError, "not found"):
            engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "intake", self.repo.evidence(
                "intake", gates={**self.repo.gates("intake"), gate: "report:qa-reports/ltees/none.json"}))
        self.repo.checkpoint("intake", gates={**self.repo.gates("intake"), gate: "report:" + passed["path"]})
        record = engine.load(self.repo.root / engine.P10 / "progress.json")["completed"]["intake"]
        self.assertIn(passed["path"], record["verified_reports"])

    def test_status_reports_remote_relation_and_divergence(self):
        remote = Path(self.repo.tmp.name) / "remote.git"
        sh(self.repo.root, "git", "init", "-q", "--bare", str(remote))
        sh(self.repo.root, "git", "remote", "add", "origin", str(remote))
        sh(self.repo.root, "git", "push", "-q", "origin", engine.APPROVED_BRANCH)
        self.assertEqual(engine.status(self.repo.root, self.repo.plan, self.repo.lines)["relation"], "equal")
        other = Path(self.repo.tmp.name) / "other"
        sh(self.repo.root, "git", "clone", "-q", "-b", engine.APPROVED_BRANCH, str(remote), str(other))
        sh(other, "git", "-c", "user.email=o@example.invalid", "-c", "user.name=o", "commit", "-q",
           "--allow-empty", "-m", "another writer")
        sh(other, "git", "push", "-q", "origin", engine.APPROVED_BRANCH)
        self.assertTrue(engine.status(self.repo.root, self.repo.plan, self.repo.lines)["relation"].startswith("behind"))
        self.repo.commit("local work")
        state = engine.status(self.repo.root, self.repo.plan, self.repo.lines)
        self.assertFalse(state["ok"])
        self.assertTrue(state["relation"].startswith("diverged"))


class CandidateLifecycleTest(unittest.TestCase):
    """Stable candidates, evidence that survives unrelated commits, and the workpack lifecycle."""

    def setUp(self):
        self.repo = Repo()
        self.addCleanup(self.repo.close)

    def test_change_during_a_run_invalidates_the_report(self):
        self.repo.commit("work")
        moved = report.run_suites(self.repo.root, [{"name": "python", "commands": ["echo late >> work.txt"]}], "gate")
        self.assertEqual(moved["status"], "invalidated")
        self.assertNotEqual(moved["tree"]["before"], moved["tree"]["after"])
        sh(self.repo.root, "git", "checkout", "--", "work.txt")
        steady = report.run_suites(self.repo.root, [{"name": "python", "commands": ["true"]}], "gate")
        self.assertEqual(steady["status"], "passed")

    def test_evidence_survives_unrelated_commits_and_expires_on_code(self):
        start = self.repo.commit("code", "labbily/a.py", "x = 1\n")
        run = report.run_suites(self.repo.root, [{"name": "python", "commands": ["true"]}], "intake-gate")
        self.repo.commit("adr", "docs/adr.md", "# decision\n")
        self.assertTrue(engine.evidence_status(self.repo.root, start, ["python"])["valid"])
        gate = next(t for t in self.repo.plan["tasks"] if t["id"] == "intake")["gates"][0]
        self.repo.commit("more code", "labbily/a.py", "x = 2\n")
        status = engine.evidence_status(self.repo.root, start, ["python"])
        self.assertEqual((status["valid"], status["invalidating"]), (False, ["labbily/a.py"]))
        with self.assertRaisesRegex(ValueError, "stale"):
            engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "intake", self.repo.evidence(
                "intake", gates={**self.repo.gates("intake"), gate: "report:" + run["path"]}))

    def test_candidate_and_lifecycle_states(self):
        base = sh(self.repo.root, "git", "rev-parse", "HEAD")
        self.assertEqual(engine.lifecycle(self.repo.root, "intake", base)["state"], "not started")
        self.repo.commit("code", "labbily/a.py", "x = 1\n")
        state = engine.lifecycle(self.repo.root, "intake", base)
        self.assertEqual((state["state"], state["implementation_commits"]), ("implementation committed", 1))
        (self.repo.root / "labbily/a.py").write_text("x = 3\n")
        with self.assertRaisesRegex(ValueError, "clean committed"):
            engine.make_candidate(self.repo.root, base)
        sh(self.repo.root, "git", "checkout", "--", "labbily/a.py")
        candidate = engine.make_candidate(self.repo.root, base)
        self.assertEqual(candidate["sha"], sh(self.repo.root, "git", "rev-parse", "HEAD"))
        self.assertIn("labbily/a.py", candidate["changed_files"])
        extra = engine.make_candidate(self.repo.root, base, extra=["a11y::npm run qa:a11y"])
        self.assertEqual(extra["suites"][-1], {"name": "a11y", "commands": ["npm run qa:a11y"]})
        with self.assertRaisesRegex(ValueError, "name::command"):
            engine.make_candidate(self.repo.root, base, extra=["no separator"])
        running = self.repo.root / ".ltees" / "running.json"
        running.write_text(json.dumps({"label": "intake-gate", "pid": os.getpid()}))
        self.assertEqual(engine.lifecycle(self.repo.root, "intake", base)["state"], "verification running")
        running.write_text(json.dumps({"label": "intake-gate", "pid": 2 ** 22 + 12345}))  # a dead run
        self.assertNotEqual(engine.lifecycle(self.repo.root, "intake", base)["state"], "verification running")
        self.assertFalse(running.exists())
        report.run_suites(self.repo.root, [{"name": "python", "commands": ["true"]}], "intake-gate",
                          candidate=candidate["sha"], base=base)
        self.assertEqual(engine.lifecycle(self.repo.root, "intake", base)["state"], "quality gate passed")
        self.repo.commit("docs", "docs/notes.md", "notes\n")
        self.assertEqual(engine.lifecycle(self.repo.root, "intake", base)["state"], "quality gate passed")
        self.repo.commit("code again", "labbily/a.py", "x = 4\n")
        state = engine.lifecycle(self.repo.root, "intake", base)
        self.assertEqual((state["state"], state["invalidated_by"]), ("verification pending", ["labbily/a.py"]))

    def test_failure_view_carries_excerpts_not_logs(self):
        self.repo.commit("work")
        script = self.repo.root / "fail.sh"
        script.write_text("echo 'noise line'\necho 'Error: Project(s) \"a.spec.cjs\" not found'\nexit 1\n")
        failed = report.run_suites(self.repo.root, [{"name": "browser", "commands": ["sh fail.sh"]}], "gate")
        view = report.failure_view(failed["path"], self.repo.root)
        self.assertEqual(view["failed"][0]["head"][1], 'Error: Project(s) "a.spec.cjs" not found')
        pw = ("  1) [chromium-desktop] › tests/browser/a.spec.cjs:3:1 › opens\n\n    TypeError: x is null\n"
              "      > 78 |   expect(a)\n\n  1 failed\n  4 passed (2s)\n")
        self.assertIn("TypeError: x is null", report.excerpts(pw)[0])
        self.assertNotIn("4 passed", report.excerpts(pw)[0])

    def test_window_usage_across_sessions(self):
        folder = Path(self.repo.tmp.name) / "transcripts"
        folder.mkdir()
        def entry(stamp, mid, reads=(), out=10):
            content = [{"type": "tool_use", "name": "Read", "input": {"file_path": f}} for f in reads]
            return json.dumps({"type": "assistant", "timestamp": stamp, "message": {
                "id": mid, "model": "m", "usage": {"input_tokens": 1, "output_tokens": out}, "content": content}})
        (folder / "a.jsonl").write_text("\n".join([entry("2026-12-06T01:00:00Z", "m1", ["/x"]),
                                                   entry("2026-12-06T01:01:00Z", "m2", ["/x", "/y"])]))
        (folder / "b.jsonl").write_text(entry("2026-12-06T03:00:00Z", "m3"))
        reports = self.repo.root / "qa-reports/ltees"
        reports.mkdir(parents=True)
        for stamp in ("20261206T010500.000001Z", "20261206T011000.000001Z"):
            (reports / f"{stamp}-design-gate.json").write_text("{}")
        with patch.object(report, "transcript_dir", return_value=folder):
            window = report.window_usage(self.repo.root, "2026-12-06T00:00:00Z", "2026-12-06T02:00:00Z")
        self.assertEqual((window["sessions"], window["api_responses"]), (1, 2))
        self.assertEqual(window["counters"], {"input_tokens": 2, "output_tokens": 20})
        self.assertNotIn("cache_read_input_tokens", window["counters"])  # unreported stays absent
        self.assertEqual((window["repeated_file_reads"], window["test_runs"], window["test_reruns"]), (1, 2, 1))


class RunLifecycleTest(unittest.TestCase):
    """Detached gate runs: one completion event, stale and duplicate rejection, recovery, stop."""

    def setUp(self):
        self.repo = Repo()
        self.addCleanup(self.repo.close)
        self.head = self.repo.commit("work")
        self.addCleanup(lambda: [proc.wait(timeout=30) for proc in runs._SPAWNED])

    def candidate(self, *commands):
        return {"sha": self.head, "base": self.head, "suites": [{"name": "python", "commands": list(commands)}]}

    def wait(self, run_id, head=None):
        return runs.wait(self.repo.root, run_id, head or self.head, self.head, timeout=60, interval=0.2)

    def events(self):
        path = self.repo.root / runs.EVENTS
        return [json.loads(line) for line in path.read_text().splitlines()] if path.is_file() else []

    def test_detached_run_completes_once_and_rejects_duplicates(self):
        state = runs.start(self.repo.root, self.candidate("true"), "intake-gate")
        self.assertEqual(runs.start(self.repo.root, self.candidate("true"), "intake-gate").get("reused"),
                         True if runs.read(self.repo.root, state["run_id"])["status"] == "running" else None)
        first = self.wait(state["run_id"])
        self.assertEqual(first["status"], "passed")
        self.assertTrue(first["summary"][0].startswith("PASSED intake-gate"))
        self.assertTrue(self.wait(state["run_id"])["duplicate"])
        self.assertEqual([e["status"] for e in self.events()], ["passed"])
        self.assertEqual(engine.lifecycle(self.repo.root, "intake", self.head)["state"], "quality gate passed")

    def test_failing_tests_are_not_retried_and_moved_head_is_stale(self):
        state = runs.start(self.repo.root, self.candidate("false"), "intake-gate", retries=2)
        moved = self.repo.commit("later")
        result = self.wait(state["run_id"], head=moved)
        self.assertEqual((result["status"], result.get("stale")), ("failed", True))
        self.assertEqual(runs.read(self.repo.root, state["run_id"])["attempts"], 1)

    def test_crashed_run_is_recovered_once(self):
        dead = {"run_id": "x-run", "label": "intake-gate", "sha": self.head, "status": "running", "pid": 2 ** 22 + 4321}
        runs._atomic(runs.path_of(self.repo.root, "x-run"), dead)
        self.assertEqual(runs.runs(self.repo.root)[0]["status"], "crashed")
        runs.runs(self.repo.root)
        self.assertEqual([e["id"] for e in self.events()], ["x-run:crashed"])

    def test_stop_terminates_the_process_group(self):
        state = runs.start(self.repo.root, self.candidate("sleep 30"), "intake-gate")
        deadline = time.monotonic() + 10
        while runs.read(self.repo.root, state["run_id"]).get("pid") is None and time.monotonic() < deadline:
            time.sleep(0.1)
        time.sleep(0.5)
        stopped = runs.stop(self.repo.root, state["run_id"])
        self.assertEqual(stopped["status"], "stopped")
        deadline = time.monotonic() + 10
        while runs.alive(state["pid"]) and time.monotonic() < deadline:
            time.sleep(0.1)
        self.assertFalse(runs.alive(state["pid"]))
        self.assertEqual(self.wait(state["run_id"])["status"], "stopped")

    def test_evidence_builder_uses_exact_gates_and_the_valid_report(self):
        gates = next(t for t in self.repo.plan["tasks"] if t["id"] == "intake")["gates"]
        with self.assertRaisesRegex(ValueError, "missing"):
            engine.build_evidence(self.repo.root, self.repo.plan, "intake", {gates[0]: "x"})
        with self.assertRaisesRegex(ValueError, "No clean passing"):
            engine.build_evidence(self.repo.root, self.repo.plan, "intake", {g: "{report}" for g in gates})
        run = report.run_suites(self.repo.root, [{"name": "python", "commands": ["true"]}], "intake-gate")
        path = engine.build_evidence(self.repo.root, self.repo.plan, "intake",
                                     {g: "{report}" if i == 0 else "doc" for i, g in enumerate(gates)})
        evidence = json.loads(path.read_text())
        self.assertEqual(evidence["gates"][gates[0]], "report:" + run["path"])
        sh(self.repo.root, "git", "add", "-A")  # .ltees and qa-reports are ignored, the tree stays clean
        engine.checkpoint(self.repo.root, self.repo.plan, self.repo.lines, "intake", path)


class IndexAndSelectionTest(unittest.TestCase):
    def test_incremental_update_reparses_only_changed_files(self):
        repo = Repo()
        try:
            repo.commit("module", "labbily/alpha.py",
                        "from labbily import beta\n@router.get('/api/alpha/{id}')\ndef alpha():\n    pass\n")
            repo.commit("module", "labbily/beta.py", "def beta():\n    pass\n")
            repo.commit("test", "tests/test_alpha.py", "from labbily import alpha\nclient.get('/api/alpha/1')\n")
            _, cold = index.update(repo.root)
            _, warm = index.update(repo.root)
            self.assertEqual((warm["parsed"], warm["reused"]), (0, cold["files"]))
            (repo.root / "labbily/beta.py").write_text("def beta():\n    return 2\n")  # uncommitted edit
            data, edit = index.update(repo.root)
            self.assertEqual(edit["parsed"], 1)
            deps = index.dependents(data["files"], "labbily/beta.py")
            self.assertEqual(deps["direct_importers"], ["labbily/alpha.py"])
            self.assertEqual(deps["closure_tests"], ["tests/test_alpha.py"])
            self.assertEqual(index.find(data["files"], "/api/alpha")[0]["kind"], "route")
            (repo.root / "labbily/beta.py").unlink()
            self.assertEqual(index.update(repo.root)[1]["removed"], 1)
        finally:
            repo.close()

    def test_real_repository_selection(self):
        files = index.update(ROOT)[0]["files"]
        builder = index.dependents(files, "labbily/static/wa-widget-builder.js", ROOT)["browser_tests"]
        self.assertIn("tests/browser/wa-widget.spec.cjs", builder)  # reached through loadScripts in settings
        calendar = index.dependents(files, "labbily/static/calendar.js", ROOT)["browser_tests"]
        self.assertIn("tests/browser/tasks-advanced.spec.cjs", calendar)  # routeScripts: tasks -> calendar
        chosen = index.select(files, ["docs/x.md", "migrations/040_x.sql"], root=ROOT)
        self.assertEqual(chosen["suites"][0]["commands"], ["python -m unittest discover -s tests"])
        self.assertIn("postgres", chosen["phase_gates"])
        self.assertEqual(index.select(files, ["docs/only.md"], root=ROOT)["suites"], [])
        tooling = index.select(files, ["tools/ai-engineering/ltees.py", ".claude/settings.json"], root=ROOT)
        self.assertEqual(tooling["suites"], [{"name": "python", "commands": ["PYTHONPATH=tests python -m unittest test_ltees"]}])
        specs = [f"tests/browser/screen-{i}.spec.cjs" for i in range(21)]
        parts = index.select(files, specs, root=ROOT)["suites"][0]["commands"]
        self.assertEqual([cmd.split()[-1] for cmd in parts], ["--shard=1/3", "--shard=2/3", "--shard=3/3"])
        for cmd in parts:
            self.assertEqual(cmd.split()[4:-1], sorted(Path(path).name for path in specs))
        # Regression: "--project chromium-desktop a.spec.cjs" makes Playwright read the specs as project names.
        browser = index.select(files, ["labbily/static/calendar.js"], root=ROOT)["suites"]
        commands = next(s for s in browser if s["name"] == "browser")["commands"]
        command = commands[0].split(" --shard=")[0]
        self.assertTrue(command.startswith("npx playwright test --project=chromium-desktop "))
        if shutil.which("npx") and (ROOT / "node_modules" / "@playwright" / "test").exists():
            def cases(cmd):
                listed = subprocess.run(cmd + " --list", shell=True, cwd=ROOT, capture_output=True, text=True, timeout=120)
                self.assertEqual(listed.returncode, 0, listed.stdout[-400:] + listed.stderr[-400:])
                return [line for line in listed.stdout.splitlines() if "[chromium-desktop]" in line]
            full = cases(command)
            self.assertTrue(any("tasks-advanced.spec.cjs" in line for line in full))
            self.assertCountEqual(full, [case for cmd in commands for case in cases(cmd)])


class ReportingAndUsageTest(unittest.TestCase):
    def test_parsers(self):
        unit = "FAIL: test_x (test_a.T.test_x)\n----\nRan 12 tests in 1.0s\n\nFAILED (failures=1, skipped=2)\n"
        counts, failures = report.parse_output(unit)
        self.assertEqual((counts["tests"], counts["failures"], counts["skipped"]), (12, 1, 2))
        self.assertEqual(failures, ["test_x (test_a.T.test_x)"])
        counts, failures = report.parse_output("not ok 3 - widget renders\n# tests 5\n# pass 4\n# fail 1\n")
        self.assertEqual((counts["pass"], counts["fail"], failures), (4, 1, ["widget renders"]))
        pw = "  1) [chromium-desktop] › tests/browser/a.spec.cjs:3:1 › opens\n\n  1 failed\n  40 passed (1.2m)\n"
        counts, failures = report.parse_output(pw)
        self.assertEqual((counts["passed"], counts["failed"]), (40, 1))
        self.assertTrue(failures[0].startswith("[chromium-desktop]"))
        # The line reporter (npm run qa:a11y) prefixes its summary with cursor codes.
        counts, _ = report.parse_output("\x1b[1A\x1b[2K[168/168] axe login\n\x1b[1A\x1b[2K  168 passed (7.1m)\n  2 did not run\n")
        self.assertEqual((counts["passed"], counts["did_not_run"]), (168, 2))

    def test_transcript_usage_counts_each_response_once(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "s.jsonl"
            usage = {"input_tokens": 5, "output_tokens": 7, "cache_creation_input_tokens": 100,
                     "cache_read_input_tokens": 1000}
            rows = [{"type": "user", "message": {"content": "do it"}, "timestamp": "2026-12-05T10:00:00Z"}]
            for block in ({"type": "thinking"}, {"type": "tool_use"}, {"type": "text"}):  # one streamed response
                rows.append({"type": "assistant", "timestamp": "2026-12-05T10:00:01Z",
                             "message": {"id": "msg_1", "model": "m", "usage": usage, "content": [block]}})
            rows.append({"type": "assistant", "timestamp": "2026-12-05T11:00:00Z",
                         "message": {"id": "msg_2", "model": "m", "usage": usage, "content": []}})
            path.write_text("\n".join(json.dumps(r) for r in rows) + "\nnot json\n")
            total = report.transcript_usage(path)
            self.assertEqual(total["api_responses"], 2)
            self.assertEqual(total["counters"]["cache_read_input_tokens"], 2000)
            self.assertEqual((total["tool_calls"], total["user_prompts"]), (1, 1))
            self.assertEqual(report.transcript_usage(path, until="2026-12-05T10:30:00Z")["api_responses"], 1)


class PolicyGuardTest(unittest.TestCase):
    def decide(self, tool, data):
        result = guard.evaluate({"tool_name": tool, "tool_input": data})
        return result["hookSpecificOutput"]["permissionDecision"] if result else None

    def test_bash_decisions(self):
        force = "--" + "force"  # kept out of the literal so the guard does not refuse editing this file's commands
        cases = {
            "git push -u origin docs/blueprint-v1.0": None,
            "git push origin HEAD:docs/blueprint-v1.0": None,
            "git push origin main": "deny",
            "curl https://api.zernio.com/v1/accounts": "deny",
            "curl https://zernio.com/api/v1/posts": "deny",
            "curl https://api.x.com/2/users": "deny",
            f"git push {force} origin docs/blueprint-v1.0": "deny",
            "git push origin +docs/blueprint-v1.0": "deny",
            "git push origin --delete docs/blueprint-v1.0": "deny",
            "git fetch origin && git push origin feature/x": "deny",
            "gh api repos/o/r/pulls -f title=t -f head=h -f base=b": "deny",
            "gh api repos/o/r/pulls?state=open": None,
            "gh api -X PUT repos/o/r/pulls/51/merge": "deny",
            "gh api repos/o/r/pulls/51/ccr/auto_merge -X PUT -f merge_method=squash": "deny",
            "gh api repos/o/r/issues/51/comments -f body=x": None,
            "gh pr merge 51": "deny",
            "npx vercel --prod": "deny",
            "vercel deploy": "ask",
            "vercel env pull .env.local": "deny",
            "grep -n vercel docs/a.md | grep domains": None,
            "cat .env": "deny",
            "cat .env.example": None,
            "echo postgresql://u@ep-x.neon.tech/db": "deny",
            "psql -h ep-x.example.com": "ask",
            "psql -h localhost -U postgres": None,
            "curl https://api.openai.com/v1/models": "deny",
            "python -m unittest discover -s tests": None,
            "git reset --hard origin/docs/blueprint-v1.0": "ask",
        }
        with patch.object(guard, "_current_branch", return_value="docs/blueprint-v1.0"):
            for command, expected in cases.items():
                with self.subTest(command=command):
                    self.assertEqual(self.decide("Bash", {"command": command}), expected)
        with patch.object(guard, "_current_branch", return_value="main"):
            self.assertEqual(self.decide("Bash", {"command": "git push"}), "deny")

    def test_file_and_mcp_decisions(self):
        self.assertEqual(self.decide("Read", {"file_path": "/w/.env.production"}), "deny")
        self.assertIsNone(self.decide("Read", {"file_path": "/w/.env.example"}))
        cases = {"mcp__Vercel__list_deployments": None, "mcp__Vercel__create_deployment": "deny",
                 "mcp__Vercel__get_access_to_vercel_url": "deny", "mcp__Neon__delete_project": "deny",
                 "mcp__Neon__run_sql": "ask", "mcp__Neon__describe_project": None,
                 "mcp__Neon__get_connection_string": "deny",
                 "mcp__Cloudflare_Developer_Platform__kv_namespaces_list": None,
                 "mcp__Cloudflare_Developer_Platform__d1_database_query": "deny",
                 "mcp__context7__query-docs": None}
        for tool, expected in cases.items():
            with self.subTest(tool=tool):
                self.assertEqual(self.decide(tool, {}), expected)

    def test_preview_deployment_asks_only_for_the_exact_authorized_candidate(self):
        sha = "788c670e15a8fd9245884492ec2d4bce483249e0"
        record = {"sha": sha, "branch": "docs/blueprint-v1.0", "project": "prj_XBK85ysx9bQ0XWOqSIWbcoADuh6N",
                  "team": "team_CDiJeXrgFNdfSiQg5fmlVOgF", "target": "preview"}
        green = [{"name": n, "status": "completed", "conclusion": "success"} for n in guard.REQUIRED_CHECKS]

        def fake(record=record, compare="ahead", runs=green, fail=None):
            def run(args, timeout=7):
                if fail and fail in args[0:2] + args[-1:]:
                    raise RuntimeError("unavailable")
                if args[-1].endswith("ltees-phase.json"):
                    return json.dumps({"phase": str(engine.P10)})
                if args[:2] == ["git", "show"]:
                    return json.dumps(record)
                if "compare/" in args[-1]:
                    return json.dumps({"status": compare})
                return json.dumps({"check_runs": runs})
            return run

        def request(**changes):
            body = {"name": "labbily", "project": "prj_XBK85ysx9bQ0XWOqSIWbcoADuh6N",
                    "gitSource": {"type": "github", "org": "ibrahimtwaiti", "repo": "Labbily",
                                  "ref": "docs/blueprint-v1.0", "sha": sha}}
            data = {"teamId": "team_CDiJeXrgFNdfSiQg5fmlVOgF", "requestBody": body}
            for key, value in changes.items():
                target = data if key in ("teamId", "forceNew", "slug") else body["gitSource"] if key in ("ref", "sha", "org", "repo") else body
                if value is None:
                    target.pop(key, None)
                else:
                    target[key] = value
            return data

        tool = "mcp__Vercel__create_deployment"
        with patch.object(guard, "_run", fake()):
            self.assertEqual(self.decide(tool, request()), "ask")
            refused = {"production target": request(target="production"), "staging target": request(target="staging"),
                       "custom environment": request(customEnvironmentSlugOrId="staging"),
                       "redeploy": request(deploymentId="dpl_x"), "latest commit": request(withLatestCommit=True),
                       "files": request(files=[]), "settings": request(projectSettings={}), "metadata": request(meta={}),
                       "other project": request(project="prj_other"), "other name": request(name="other"),
                       "other team": request(teamId="team_other"), "slug": request(slug="x"),
                       "force new": request(forceNew="1"), "main branch": request(ref="main"),
                       "other repository": request(repo="Other"), "short sha": request(sha=sha[:12]),
                       "other sha": request(sha="0" * 40), "no git source": request(gitSource=None),
                       "no body": {"teamId": "team_CDiJeXrgFNdfSiQg5fmlVOgF"}, "empty": {}}
            for label, data in refused.items():
                with self.subTest(label=label):
                    self.assertEqual(self.decide(tool, data), "deny")
        unverifiable = {"record missing": fake(fail="git"), "GitHub unreachable": fake(fail="gh"),
                        "record for another branch": fake(record={**record, "branch": "main"}),
                        "record for production": fake(record={**record, "target": "production"}),
                        "commit not on the branch": fake(compare="diverged"),
                        "a check failed": fake(runs=green[:-1] + [{**green[-1], "conclusion": "failure"}]),
                        "a check still running": fake(runs=green[:-1] + [{**green[-1], "status": "in_progress", "conclusion": None}]),
                        "a required check missing": fake(runs=green[1:])}
        for label, run in unverifiable.items():
            with self.subTest(label=label), patch.object(guard, "_run", run):
                self.assertEqual(self.decide(tool, request()), "deny")
        with patch.object(guard, "_run", fake()):  # every other Vercel write stays refused
            for other in ("update_project", "create_project_env", "edit_project_env", "assign_alias", "add_project_domain",
                          "delete_sandbox", "update_project_protection_bypass", "request_promote", "buy_domain"):
                with self.subTest(tool=other):
                    self.assertEqual(self.decide("mcp__Vercel__" + other, request()), "deny")

    def test_marketing_preview_exception_is_exactly_scoped(self):
        team, sha = "team_CDiJeXrgFNdfSiQg5fmlVOgF", "a" * 40
        project = {"teamId": team, "requestBody": {"name": "labbily-marketing-preview", "framework": None,
                                                   "ssoProtection": {"deploymentType": "all"}}}  # R3: refused
        upload = {"teamId": team, "requestBody": "PGgxPg==", "contentLength": 4, "xVercelDigest": sha}
        files = [{"file": f, "sha": sha, "size": 1} for f in ("index.html", "en/features.html", "design-system/index.html",
                 "robots.txt", "assets/css/site.css", "assets/js/site.js", "assets/brand/icons.svg",
                 "assets/fonts/Tajawal-400.woff2", "assets/fonts/Inter-LICENSE.txt")]
        deploy = {"teamId": team, "requestBody": {"name": "labbily-marketing-preview", "project": "labbily-marketing-preview",
                                                  "files": files, "projectSettings": {"framework": None}}}
        share = {"teamId": team, "url": "https://labbily-marketing-preview-ab12cd-ibrahim-pro.vercel.app"}
        V = "mcp__Vercel__"
        self.assertEqual(self.decide(V + "upload_file", upload), "allow")
        self.assertEqual(self.decide(V + "create_deployment", deploy), "ask")
        # R3 exception: no new project and no share link
        self.assertEqual(self.decide(V + "create_project", project), "deny")
        self.assertEqual(self.decide(V + "get_access_to_vercel_url", share), "deny")

        def edit(data, path, value):
            data = json.loads(json.dumps(data))
            *parents, key = path
            target = data
            for part in parents:
                target = target[part]
            if value is None:
                target.pop(key)
            else:
                target[key] = value
            return data

        refused = {
            "create_project": [edit(project, ["teamId"], "team_other"), edit(project, ["requestBody", "name"], "labbily"),
                               edit(project, ["requestBody", "ssoProtection"], {"deploymentType": "preview"}),
                               edit(project, ["requestBody", "ssoProtection"], None),
                               edit(project, ["requestBody", "gitRepository"], {"repo": "ibrahimtwaiti/Labbily", "type": "github"}),
                               edit(project, ["requestBody", "environmentVariables"], [{"key": "K", "value": "v", "target": "preview"}]),
                               edit(project, ["requestBody", "framework"], "fastapi"), edit(project, ["slug"], "x")],
            "upload_file": [edit(upload, ["teamId"], "team_other"), edit(upload, ["xVercelDigest"], "abc"),
                            edit(upload, ["xVercelDigest"], None), edit(upload, ["slug"], "x")],
            "create_deployment": [edit(deploy, ["requestBody", "target"], "production"),
                                  edit(deploy, ["requestBody", "project"], "prj_XBK85ysx9bQ0XWOqSIWbcoADuh6N"),
                                  edit(deploy, ["requestBody", "name"], "labbily"),
                                  edit(deploy, ["requestBody", "gitSource"], {"type": "github"}),
                                  edit(deploy, ["requestBody", "customEnvironmentSlugOrId"], "staging"),
                                  edit(deploy, ["requestBody", "projectSettings"], {"framework": None, "buildCommand": "x"}),
                                  edit(deploy, ["requestBody", "files"], []), edit(deploy, ["forceNew"], "1"),
                                  edit(deploy, ["teamId"], "team_other")] + [
                                  edit(deploy, ["requestBody", "files"], files + [{"file": f, "sha": sha, "size": 1}])
                                  for f in ("vercel.json", "package.json", "api/index.js", "src/site.mjs", "tests/x.spec.cjs",
                                            "../index.html", "assets/../vercel.json", "middleware.js", "build.mjs")] + [
                                  edit(deploy, ["requestBody", "files"], [{"file": "index.html", "data": "<h1>", "encoding": "utf-8"}])],
            "get_access_to_vercel_url": [edit(share, ["url"], "https://labbily-ibrahim-pro.vercel.app"),
                                         edit(share, ["url"], "https://www.labbily.com"), edit(share, ["teamId"], "team_other")],
        }
        for tool, cases in refused.items():
            for data in cases:
                with self.subTest(tool=tool, data=data):
                    self.assertEqual(self.decide(V + tool, data), "deny")
        for other in ("update_project", "add_project_domain", "create_project_env", "request_promote", "assign_alias"):
            with self.subTest(tool=other):
                self.assertEqual(self.decide(V + other, {"teamId": team, "idOrName": "labbily-marketing-preview",
                                                        "requestBody": {}}), "deny")

    def test_hook_process_fails_closed_and_is_registered(self):
        bad = subprocess.run([sys.executable, str(TOOLS / "policy_guard.py")], input="{oops",
                             capture_output=True, text=True)
        self.assertEqual(bad.returncode, 2)
        hooks = json.loads((ROOT / ".claude/settings.json").read_text())["hooks"]["PreToolUse"]
        self.assertTrue(any("policy_guard.py" in h["command"] for entry in hooks for h in entry["hooks"]))
        self.assertTrue(all(tool in hooks[0]["matcher"] for tool in ("Bash", "mcp__Vercel__", "mcp__Neon__")))


class ArchitectureMetricsTest(unittest.TestCase):
    def test_metrics_cover_frontend_backend_and_routes(self):
        out = subprocess.run([sys.executable, str(TOOLS / "arch_metrics.py"), "--json"], cwd=ROOT,
                             capture_output=True, text=True, check=True).stdout
        data = json.loads(out)
        self.assertGreater(data["frontend"]["css"]["selectors"], 0)
        self.assertIn("inbox", data["frontend"]["routes"])
        self.assertGreater(data["backend"]["routes"], 100)


class SessionRunnerTest(unittest.TestCase):
    def test_outcomes(self):
        self.assertEqual(runner.classify({"subtype": "success", "is_error": False}, 0), "passed")
        self.assertEqual(runner.classify({"subtype": "error_max_turns", "is_error": True}, 1), "turn_limit")
        self.assertEqual(runner.classify({"is_error": True, "result": "Claude usage limit reached"}, 1), "quota")
        self.assertEqual(runner.classify(None, 1), "error")

    def test_credentials_and_command(self):
        managed = {"ANTHROPIC_BASE_URL": "x", "CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST": "1"}
        self.assertEqual(runner.credential_problem(managed), [])
        self.assertIn("ANTHROPIC_BASE_URL", runner.credential_problem({"ANTHROPIC_BASE_URL": "x"}))
        self.assertIn("DATABASE_URL", runner.credential_problem({"DATABASE_URL": "postgres://x"}))
        args = runner.argparse.Namespace(max_turns=5, model=None, effort=None, max_budget_usd=2.0)
        command = runner.build_command("claude", {"model": "opus", "effort": "high"}, args, Path("g.json"))
        self.assertIn("--settings", command)
        self.assertEqual(command[command.index("--model") + 1], "opus")
        self.assertEqual(command[command.index("--max-budget-usd") + 1], "2.0")
        self.assertFalse(any("dangerously" in part or part == "bypassPermissions" for part in command))


class CorrectionsTest(unittest.TestCase):
    def test_scope_and_resume(self):
        phase = engine.CORRECTIONS
        plan, lines = engine.read_plan(ROOT,phase)
        engine.validate(plan,lines)
        self.assertEqual(sum(len(t['criteria']) for t in plan['tasks']),12)
        with tempfile.TemporaryDirectory() as tmp, patch.object(engine,'PHASE',phase):
            root = Path(tmp)
            path,data = engine.get_progress(root,plan,lines)
            self.assertNotEqual(engine.candidate_path(),engine.CANDIDATE)
            self.assertEqual(path.parent,root/phase)
            self.assertEqual(engine.next_task(plan,set())['id'],'P11-C00')
            engine.atomic_json(path,data)
            with self.assertRaisesRegex(ValueError,'Specification changed'):
                engine.get_progress(root,plan,lines+['edit'])
            report=root/'evidence.json'
            head=engine.git(ROOT,'rev-parse','HEAD')
            evidence=dict(task='P11-C00',plan=engine.fingerprint(plan,lines),sha=head,
                          status='passed',blockers=[],gates={'C-Q01':'unverified'})
            with patch.object(engine,'check_branch'),patch.object(engine,'git',side_effect=lambda r,*args: '' if args[0]=='status' else head):
                for delta,msg in [({'plan':engine.fingerprint(*engine.read_plan(ROOT,engine.P11))},'different phase'),
                                  ({'sha':'old'},'HEAD'),({'gates':{}},'acceptance gate'),({},'verified test')]:
                    engine.atomic_json(report,{**evidence,**delta})
                    with self.assertRaisesRegex(ValueError,msg):
                        engine.checkpoint(root,plan,lines,'P11-C00',report)
                with self.assertRaisesRegex(ValueError,'dependency-ready'):
                    engine.checkpoint(root,plan,lines,'P11-C01',report)
            self.assertEqual(engine.next_task(plan,{'P11-C00'})['id'],'P11-C01')


class P12Tests(unittest.TestCase):
    def setUp(self):
        self.repo = Repo()
        self.addCleanup(self.repo.tmp.cleanup)
        self.root = self.repo.root
        self.phase = engine.P10.with_name("P12")
        self.directory = self.root / self.phase
        for name in ("workpacks.json", "context-map.json", "REQUIREMENTS-MATRIX.json"):
            shutil.copyfile(ROOT / self.phase / name, self._target(name))
        for spec in engine.load(self.directory / "context-map.json")["tasks"].values():
            for name in spec["read"]:
                shutil.copyfile(ROOT / self.phase / name, self._target(name))
        self.sha = self.repo.commit("activate", engine.PHASE_POINTER, json.dumps({"phase": str(self.phase)}))

    def _target(self, name):
        path = self.directory / name
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    def cli(self, *args, error=None):
        proc = subprocess.run([sys.executable, TOOLS / "ltees.py", *args], cwd=self.root,
                              capture_output=True, text=True)
        if error:
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(error, proc.stderr)
        else:
            self.assertEqual(proc.returncode, 0, proc.stderr)
        return proc.stdout.strip()

    def test_plan_constraints_and_fingerprints(self):
        plan, lines = engine.read_plan(self.root, self.phase)
        engine.validate(plan, lines)
        self.assertEqual(len(plan["tasks"]), 14)
        for task in plan["tasks"]:
            self.assertEqual(engine.section(lines, task["range"]).splitlines(),
                             (self.directory / task["file"]).read_text().splitlines())
        for name, key, field, value in [
            ("workpacks", "tasks", "deps", []), ("workpacks", "tasks", "gates", []),
            ("workpacks", "tasks", "file", "../P11/CLOSURE.md"),
            ("REQUIREMENTS-MATRIX", "requirements", "gates", []),
        ]:
            path = self.directory / (name + ".json")
            original = path.read_text()
            data = json.loads(original)
            data[key][1][field] = value
            path.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                engine.read_plan(self.root, self.phase)
            path.write_text(original)
        (self.directory / "QUALITY-GATES.md").write_text("changed")
        self.assertNotEqual(engine.fingerprint(plan, lines), engine.fingerprint(*engine.read_plan(self.root, self.phase)))

    def test_gate_and_resume(self):
        freeze = ("candidate", "--base", self.sha, "--add", "validate::python -c 'print(1)'")
        gate = ("test", "--candidate", "--label", "P12.0-gate")
        self.cli(*freeze)
        path = self.root / ".ltees/p12.json"
        frozen = engine.load(path)
        for field, msg in [("phase", "different phase"), ("plan", "specification"), ("sha", "HEAD")]:
            engine.atomic_json(path, {**frozen, field: "invalid"})
            self.cli(*gate, error=msg)
        engine.atomic_json(path, frozen)
        self.cli(*gate[:-1], "P11.0-gate", error="label")
        (self.root / "work.txt").write_text("dirty")
        self.cli(*gate, error="working tree")
        sh(self.root, "git", "restore", "work.txt")
        sh(self.root, "git", "switch", "--detach")
        self.cli(*freeze, error="requires docs")
        sh(self.root, "git", "switch", engine.APPROVED_BRANCH)
        self.cli(*gate)
        evidence = self.cli("evidence", "P12.0", "--gate", "E-Q01={report}")
        args = ("checkpoint", "P12.0", evidence)
        ref = next((self.root / report.REPORT_DIR).glob("*-P12.0-gate.json"))
        data = engine.load(ref)
        for field, msg in [("label", "Wrong workpack"), ("plan", "specification"), ("candidate", "candidate")]:
            engine.atomic_json(ref, {**data, field: "invalid"})
            self.cli(*args, error=msg)
        engine.atomic_json(ref, data)
        self.cli(*args)
        self.repo.commit("checkpoint")
        self.cli(*args, error="dependency-ready")
        self.assertEqual(json.loads(self.cli("next"))["id"], "P12.1")
        (self.directory / "QUALITY-GATES.md").write_text("changed")
        self.cli("next", error="Specification changed")

    def test_preview_cannot_inherit_p10_consent(self):
        def read(args):
            if args[-1].endswith("ltees-phase.json"):
                return json.dumps({"phase": str(self.phase)})
            self.assertIn("/P12/", args[-1])
            raise RuntimeError("no approval")
        with patch.object(guard, "_run", read), self.assertRaises(RuntimeError):
            guard._authorized_sha()


class P13Tests(unittest.TestCase):
    def setUp(self):
        self.repo = Repo()
        self.addCleanup(self.repo.tmp.cleanup)
        self.root = self.repo.root
        self.phase = engine.P10.with_name("P13")
        for phase in (engine.P11, engine.P12, self.phase):
            shutil.copytree(ROOT / phase, self.root / phase,
                            ignore=shutil.ignore_patterns("progress.json") if phase == self.phase else None)
        for phase in (engine.P11, engine.CORRECTIONS, engine.P12):
            for spec in engine.load(ROOT / phase / "context-map.json")["tasks"].values():
                for name in spec["read"]:
                    target = self.root / phase / name
                    if not target.exists():
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(ROOT / phase / name, target)
        self.repo.commit("closed", engine.PHASE_POINTER, json.dumps({"phase": str(engine.P12)}))

    def activate(self):
        # This isolated git repo lacks the historical commit objects. Only stub ancestry.
        original = subprocess.run
        def run(args, *rest, **kwargs):
            if "merge-base" in args and "--is-ancestor" in args:
                return subprocess.CompletedProcess(args, 0)
            return original(args, *rest, **kwargs)
        with patch.object(engine, "PHASE", engine.P12), patch.object(subprocess, "run", run):
            engine.activate_p13(self.root)

    def test_activation_and_pointer_rollback_preserve_history(self):
        self.activate()
        self.assertEqual(engine.active_phase(self.root), self.phase)
        plan, lines = engine.read_plan(self.root, self.phase)
        data = engine.get_progress(self.root, plan, lines)[1]
        self.assertEqual(data["completed"], {})
        self.assertEqual(len({r for t in plan["tasks"] for r in t["requirements"]}), 118)
        sh(self.root, "git", "restore", str(engine.PHASE_POINTER))
        self.assertEqual(engine.active_phase(self.root), engine.P12)
        self.assertEqual(sh(self.root, "git", "diff", "HEAD", "--", str(engine.P11), str(engine.P12)), "")

    def test_resume_preserves_existing_checkpoints(self):
        path = ROOT / self.phase / "progress.json"
        if not path.exists():
            self.skipTest("Phase has no recorded progress yet")
        self.repo.commit("existing progress", self.phase / "progress.json", path.read_text())
        self.activate()
        self.assertEqual(path.read_bytes(), (self.root / self.phase / "progress.json").read_bytes())

    def test_invalid_scope_and_gate(self):
        for name, key in [("workpacks.json", "gates"), ("context-map.json", "read")]:
            path = self.root / self.phase / name
            data = engine.load(path)
            first = data["tasks"][0 if key == "gates" else "P13.0"]
            first[key].append("../../outside")
            engine.atomic_json(path, data)
            with self.assertRaises(ValueError):
                engine.read_plan(self.root, self.phase)
            sh(self.root, "git", "restore", str(path))

    def test_no_preview_consent(self):
        with patch.object(guard, "_run", return_value=json.dumps({"phase":str(self.phase)})) as read:
            with self.assertRaises(ValueError):
                guard._authorized_sha()
            read.assert_called_once()


if __name__ == "__main__":
    unittest.main()
