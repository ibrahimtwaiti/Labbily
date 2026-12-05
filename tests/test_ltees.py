"""Unit tests for P10 LTEES; no database, network or model required."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("ltees", ROOT / "tools/ai-engineering/ltees.py")
engine = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(engine)


class LTEESTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.plan = engine.load(ROOT / engine.P10 / "workpacks.json")
        cls.lines = (ROOT / cls.plan["source"]).read_text(encoding="utf-8").splitlines()

    def test_full_source_and_dependencies(self):
        engine.validate(self.plan, self.lines)
        self.assertIn("Advanced Plugin & Skill Orchestration", "\n".join(self.lines))
        self.assertEqual(len(self.plan["tasks"]), 15)

    def test_approved_branch_only(self):
        with patch.object(engine, 'git', return_value='docs/blueprint-v1.0'):
            self.assertEqual(engine.check_branch(ROOT), 'docs/blueprint-v1.0')
        for branch in ('main', 'master', 'production', 'engineering/p10-token-efficient-execution', ''):
            with self.subTest(branch=branch), patch.object(engine, 'git', return_value=branch):
                with self.assertRaises(ValueError):
                    engine.check_branch(ROOT)

    def test_workpack_order(self):
        done = set()
        for task in self.plan["tasks"]:
            self.assertEqual(engine.next_task(self.plan, done)["id"], task["id"])
            done.add(task["id"])
        self.assertIsNone(engine.next_task(self.plan, done))

    def test_selective_context(self):
        task = engine.next_task(self.plan, set())
        text = engine.context(self.plan, self.lines, task, [])
        self.assertIn("Workpack acceptance gates", text)
        self.assertNotIn("Advanced Interactive Template Library", text)
        self.assertIn("Advanced Plugin & Skill Orchestration",
                      engine.context(self.plan, self.lines, task, ["skills"]))
        self.assertLess(len(text), len("\n".join(self.lines)))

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

    def test_trace_matrix_has_global_and_workpack_rows(self):
        rows = engine.trace_matrix(self.plan, self.lines)
        self.assertTrue(any(r["task"] == "global" for r in rows))
        self.assertTrue(any(r["task"] == "inbox" for r in rows))
        self.assertTrue(all(r["status"] == "unverified" for r in rows))

    def test_atomic_json_and_usage(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory) / "result.json"
            engine.atomic_json(p, {"usage": {"input_tokens": 14, "output_tokens": 2}})
            self.assertEqual(engine.usage(p)["reported_counters"],
                             {"input_tokens": 14, "output_tokens": 2})
            engine.atomic_json(p, {})
            with self.assertRaises(ValueError):
                engine.usage(p)


if __name__ == "__main__":
    unittest.main()
