"""Read-only P13 handover checks. Run at the repository root before/after Z-Q22."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "ai-engineering"))
import ltees
import ltees_report

PHASE = ROOT / ltees.P13


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def check_links(document):
    text = document.read_text(encoding="utf-8")
    for link in re.findall(r"\]\(([^)]+)\)", text):
        if link.startswith("https://github.com/ibrahimtwaiti/Labbily/"):
            continue
        path = (document.parent / link.split("#")[0]).resolve()
        require(path.is_relative_to(ROOT) and path.is_file(), f"Broken link in {document.name}: {link}")
    return text


def check_integrated(report):
    # Count the motion pairs separately from the regular browser projects.
    totals = Counter()
    for result in report["results"]:
        suite = result["suite"]
        counts = result["counts"]
        require(not any(counts.get(k) for k in ("failed", "flaky", "interrupted", "did not run")), suite)
        if "-motion" in suite:
            suite = suite.split("-motion")[0] + "-motion"
        elif re.fullmatch(r"(firefox|webkit)\d+", suite):
            suite = suite.rstrip("0123456789")
        for kind, count in counts.items():
            totals[suite, kind] += count
    for project, passed, skipped in (("browser", 405, 1), ("firefox", 389, 17), ("webkit", 384, 22)):
        require(totals[project, "passed"] == passed and totals[project, "skipped"] == skipped, project)
    for suite in ("chromium-motion", "firefox-motion", "webkit-motion", "visual", "a11y"):
        require(totals[suite, "passed"] == (96 if "-motion" in suite else 192), suite)
    require(totals["python", "skipped"] == totals["postgres", "tests"] == 42, "PG coverage")
    names = {result["suite"] for result in report["results"]}
    require({"node", "i18n", "check", "load-channel", "load-followup",
             "pg-phone", "pg-review", "pg-tiktok"} <= names, "Missing integration suites")


def verify_raw(name, record, head):
    evidence = ROOT / ".ltees" / "evidence" / f"{name}.json"
    require(sha256(evidence.read_bytes()).hexdigest() == record["evidence"], f"Evidence digest {name}")
    for ref, saved in record["verified_reports"].items():
        info = ltees_report.verify_report(ROOT, ref, head)
        report = ltees.load(ROOT / ref)
        require(dict(info, plan=report["plan"]) == saved, f"Report mismatch {name}")
        require(report["candidate"] == record["sha"] and report["results"] and
                all(result["exit"] == 0 for result in report["results"]), f"Candidate failure {name}")
        tree = report["tree"]
        require(tree["before"] == tree["after"] and tree["before"]["clean"], f"Tree changed {name}")
        if name == "P13.20":
            check_integrated(report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reports", action="store_true", help="also require local native reports and evidence")
    parser.add_argument("--final", action="store_true", help="require the final checkpoint")
    args = parser.parse_args()
    require(ltees.load(ROOT / ltees.PHASE_POINTER)["phase"] == str(ltees.P13), "Wrong phase")
    ltees.PHASE = ltees.P13
    plan, lines = ltees.read_plan(ROOT, ltees.P13)
    records = ltees.get_progress(ROOT, plan, lines)[1]["completed"]
    tasks = plan["tasks"]
    required = 22 if args.final else 21
    require(len(records) >= required, "Missing checkpoints")
    review = check_links(PHASE / "REVIEW.md")
    guide = check_links(PHASE / "OPERATIONS-AR.md")
    product = records["P13.20"]["sha"]
    require(product in guide and product in review, "Operator guide must identify the tested build")
    require("COMMERCIAL_BLOCKED" in review and "| تجربة خارجية | BLOCKED" in review, "External status missing")
    head = ltees.git(ROOT, "rev-parse", "HEAD")
    # The final handover may change documentation and checks, never the tested application.
    subprocess.run(["git", "diff", "--exit-code", product, "HEAD", "--", "labbily",
                    "tests/browser", "tests/qa", "playwright.config.cjs", "playwright.qa.config.cjs"],
                   cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    matrix = ltees.load(PHASE / "REQUIREMENTS-MATRIX.json")["requirements"]
    expected = {(r["id"], r["workpack"], tuple(r["gates"])) for r in matrix}
    actual = [(r, t["id"], tuple(t["gates"])) for t in tasks for r in t["requirements"]]
    require(len(matrix) == len(actual) == len(expected) == 118 and set(actual) == expected, "Traceability")
    rows = [row for row in review.splitlines() if row.startswith("| [P13.")]
    require(len(rows) == len(tasks) == 22, "Missing experience dispositions")
    for task, row in zip(tasks, rows):
        name, gate = task["id"], task["gates"][0]
        require(row.startswith(f"| [{name}](") and gate in row and
                re.findall(r"Z\d{3}", row) == task["requirements"], f"Index mismatch {name}")
        if name not in records:
            require(name == "P13.21" and not args.final, name)
            continue
        record = records[name]
        text = check_links(PHASE / "evidence" / f"{name}.md")
        for marker in [record["sha"], gate, "LOCAL_VERIFIED", *task["requirements"], *record["verified_reports"]]:
            require(marker in text, f"Evidence mismatch {name} {marker}")
        if args.reports:
            verify_raw(name, record, head)
    print(f"118 requirements, 22 gate mappings, 22 experience dispositions, {len(records)} checkpoints")
    print(f"Raw reports checked: {args.reports}. Tested product {product}. Live verification BLOCKED.")


if __name__ == "__main__":
    main()
