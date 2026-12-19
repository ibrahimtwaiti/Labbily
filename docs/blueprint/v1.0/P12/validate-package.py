#!/usr/bin/env python3
"""Validate authored P12 plan, not runtime acceptance. Python standard library only."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent
repo = root.parents[3]

def load(name):
    return json.loads((root / name).read_text(encoding="utf-8"))

def check(condition, message):
    if not condition:
        raise ValueError(message)

def main():
    plan = load("workpacks.json")
    tasks = plan["tasks"]
    ids = [f"P12.{n}" for n in range(14)]
    check(plan["schema"] == "p12-engineering-ux-authoring-v1", "schema")
    check([t["id"] for t in tasks] == ids, "task order")
    requirements = load("REQUIREMENTS-MATRIX.json")["requirements"]
    by_id = {r["id"]: r for r in requirements}
    expected = {f"A{n:02}" for n in range(1, 43)}
    check(len(requirements) == 42 and set(by_id) == expected, "requirement coverage")
    routes = load("context-map.json")["tasks"]
    check(set(routes) == set(ids), "context coverage")
    seen = []
    for n, t in enumerate(tasks):
        tid = t["id"]
        check(t["deps"] == (ids[n-1:n] if n else []), tid + " dependencies")
        check(t["gates"] == [f"E-Q{n+1:02}"], tid + " gate")
        check((root / t["file"]).is_file(), tid + " missing workpack")
        for rid in t["requirements"]:
            r = by_id[rid]
            check(r["workpack"] == tid and r["gates"] == t["gates"], rid + " mapping")
            seen.append(rid)
        for name in routes[tid]["read"]:
            check((root / name).is_file(), "missing reference " + name)
        for name in routes[tid]["paths"]:
            check((repo / name).is_file(), "missing initial path " + name)
    check(len(seen) == 42 and set(seen) == expected, "duplicate/missing requirement")
    print("Validated authored P12: 14 workpacks, 42 requirements, 14 gates; not runtime acceptance.")

if __name__ == "__main__":
    main()
