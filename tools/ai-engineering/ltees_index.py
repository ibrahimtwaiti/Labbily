"""Incremental local code index and test selection for LTEES.

Entries are keyed by the git blob id of the working-tree content, so an
update re-parses only files whose content changed. The index lives in
.ltees/index.json (ignored by Git) and is never part of the application.
"""
import hashlib
import json
import os
import re
import subprocess
import time
from pathlib import Path

INDEX_PATH = Path(".ltees/index.json")
# Any change to this parser invalidates every cached entry.
SCHEMA = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()[:16]
PARSED = (".py", ".js", ".cjs", ".mjs", ".css", ".sql", ".md")

PY_DEF = re.compile(r"^(?:async\s+)?def\s+(\w+)|^class\s+(\w+)", re.M)
PY_ROUTE = re.compile(r"@(?:router|app)\.(get|post|put|patch|delete)\(\s*['\"]([^'\"]+)['\"]")
PY_FROM = re.compile(r"^\s*from\s+(\.{0,2}[\w.]*)\s+import\s+\(?([\w ,\n]+?)\)?\s*$", re.M)
PY_IMPORT = re.compile(r"^\s*import\s+([\w., ]+?)(?:\s+as\s+\w+)?\s*$", re.M)
JS_FN = re.compile(r"^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)|"
                   r"^\s*(?:export\s+)?(?:const|let)\s+(\w+)\s*=\s*(?:async\s+)?(?:function|\([^)]*\)\s*=>|\w+\s*=>)", re.M)
JS_API = re.compile(r"['\"`](/api/[A-Za-z0-9_\-/{}:.]+)")
APP_ROUTE = re.compile(r"['\"`/](/app/[a-z0-9\-]+)")
STATIC_REF = re.compile(r"([\w\-]+\.(?:js|css))\b")
CSS_VAR = re.compile(r"(--[\w-]+)\s*:")
SQL_TABLE = re.compile(r"\b(?:CREATE TABLE(?: IF NOT EXISTS)?|ALTER TABLE)\s+(\w+)", re.I)
MD_HEAD = re.compile(r"^(#{1,2})\s+(.+)$", re.M)
ROUTE_SCRIPTS = re.compile(r"const routeScripts = Object\.freeze\(\{(.*?)\}\);", re.S)
LOAD_SCRIPTS = re.compile(r"loadScripts\(\s*\[([^\]]*)\]")
ROUTE_ENTRY = re.compile(r"(\w+):\s*\[([^\]]*)\]")
# Loaded on every workspace route: a change here selects every browser spec.
SHARED_STATIC = ("app.js", "route-loader.js", "components.js", "motion.js", "icons.js")


def _git(root, *args, data=None):
    return subprocess.run(["git", "-C", str(root), *args], input=data, text=True,
                          capture_output=True, check=True).stdout


def blob_ids(root):
    """Map every tracked or untracked-unignored path to the blob id of its current content."""
    ids = {}
    for line in _git(root, "ls-files", "-s").splitlines():
        meta, path = line.split("\t", 1)
        ids[path] = meta.split()[1]
    dirty = set(_git(root, "diff", "--name-only").splitlines())
    dirty |= set(_git(root, "ls-files", "-o", "--exclude-standard").splitlines())
    dirty = sorted(p for p in dirty if (root / p).is_file())
    for path in [p for p in ids if not (root / p).is_file()]:
        del ids[path]  # deleted in the working tree
    if dirty:
        hashed = _git(root, "hash-object", "--stdin-paths", data="\n".join(dirty) + "\n").split()
        ids.update(zip(dirty, hashed))
    return ids


def _lineno(text, pos):
    return text.count("\n", 0, pos) + 1


def _py_imports(text, path):
    """Return labbily modules (and sibling test modules) a Python file imports."""
    package = path.split("/")[0] if path.startswith("labbily/") else None
    found = set()
    for base, names in PY_FROM.findall(text):
        names = [n.strip() for n in names.replace("\n", " ").split(",") if n.strip()]
        if base.startswith("."):
            if package and base == ".":
                found.update("labbily." + n for n in names)
            elif package:
                found.add("labbily." + base.lstrip("."))
        elif base == "labbily":
            found.update("labbily." + n for n in names)
        elif base.startswith("labbily."):
            found.add(base)
    for group in PY_IMPORT.findall(text):
        for name in group.split(","):
            name = name.strip().split(" as ")[0]
            if name.startswith("labbily.") or name.startswith("test_"):
                found.add(name)
    return sorted(found)


def parse(path, text):
    entry = {"lines": text.count("\n") + 1}
    if path.endswith(".py"):
        entry["symbols"] = [[a or b, _lineno(text, m.start())]
                            for m in PY_DEF.finditer(text) for a, b in [m.groups()]]
        entry["routes"] = [[verb.upper() + " " + url, _lineno(text, m.start())]
                           for m in PY_ROUTE.finditer(text) for verb, url in [m.groups()]]
        entry["imports"] = _py_imports(text, path)
        entry["api_refs"] = sorted(set(JS_API.findall(text)))
    elif path.endswith((".js", ".cjs", ".mjs")):
        entry["symbols"] = [[a or b, _lineno(text, m.start())]
                            for m in JS_FN.finditer(text) for a, b in [m.groups()]]
        entry["api_refs"] = sorted(set(JS_API.findall(text)))
        entry["app_routes"] = sorted(set(APP_ROUTE.findall(text)))
        entry["static_refs"] = sorted(set(STATIC_REF.findall(text)) - {Path(path).name})
        loads = {c for group in LOAD_SCRIPTS.findall(text) for c in re.findall(r"'([\w-]+)'", group)}
        if loads:
            entry["loads"] = sorted(loads)
        block = ROUTE_SCRIPTS.search(text)
        if block:
            entry["route_scripts"] = {route: re.findall(r"'([\w-]+)'", chunks)
                                      for route, chunks in ROUTE_ENTRY.findall(block.group(1))}
    elif path.endswith(".css"):
        entry["css_vars"] = sorted(set(CSS_VAR.findall(text)))
    elif path.endswith(".sql"):
        entry["tables"] = sorted(set(t.lower() for t in SQL_TABLE.findall(text)))
    elif path.endswith(".md"):
        entry["headings"] = [h.strip() for _, h in MD_HEAD.findall(text)][:40]
    return {k: v for k, v in entry.items() if v or k == "lines"}


def load_index(root):
    path = root / INDEX_PATH
    if path.is_file():
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("schema") == SCHEMA:
            return data
    return {"schema": SCHEMA, "files": {}}


def update(root):
    """Re-parse only changed files. Returns (index, stats)."""
    started = time.perf_counter()
    old = load_index(root)["files"]
    ids = blob_ids(root)
    files, stats = {}, {"files": 0, "reused": 0, "parsed": 0, "removed": 0}
    for path, blob in sorted(ids.items()):
        if not path.endswith(PARSED):
            continue
        stats["files"] += 1
        prior = old.get(path)
        if prior and prior.get("blob") == blob:
            files[path] = prior
            stats["reused"] += 1
            continue
        try:
            text = (root / path).read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        files[path] = {"blob": blob, **parse(path, text)}
        stats["parsed"] += 1
    stats["removed"] = len(set(old) - set(files))
    data = {"schema": SCHEMA, "head": _git(root, "rev-parse", "HEAD").strip(), "files": files}
    out = root / INDEX_PATH
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, out)
    stats["ms"] = round((time.perf_counter() - started) * 1000)
    return data, stats


def module_name(path):
    if path.startswith("labbily/") and path.endswith(".py"):
        stem = path[:-3].replace("/", ".")
        return stem[:-9] if stem.endswith(".__init__") else stem
    if path.startswith("tests/") and path.endswith(".py") and "/" not in path[6:]:
        return Path(path).stem
    return None


def reverse_imports(files):
    rev = {}
    for path, entry in files.items():
        for name in entry.get("imports", []):
            rev.setdefault(name, set()).add(path)
    return rev


def find(files, term):
    term = term.lower()
    hits = []
    for path, entry in sorted(files.items()):
        if term in path.lower():
            hits.append({"path": path, "kind": "file"})
        for kind in ("symbols", "routes"):
            for name, line in entry.get(kind, []):
                if term in name.lower():
                    hits.append({"path": f"{path}:{line}", "kind": kind[:-1], "name": name})
        for kind in ("tables", "css_vars"):
            for name in entry.get(kind, []):
                if term in name.lower():
                    hits.append({"path": path, "kind": kind[:-1], "name": name})
    return hits


def _route_keys(url):
    """Static prefix of an API path, used to match tests that call it."""
    return url.split("{")[0].rstrip("/")


def dependents(files, path, root=None):
    """Who depends on PATH: importers (direct and transitive), and linked tests."""
    rev = reverse_imports(files)
    mod = module_name(path)
    direct, closure = set(), set()
    if mod:
        frontier = [mod]
        while frontier:
            name = frontier.pop()
            for user in rev.get(name, ()):
                if user in closure:
                    continue
                closure.add(user)
                if name == mod:
                    direct.add(user)
                user_mod = module_name(user)
                if user_mod:
                    frontier.append(user_mod)
    entry = files.get(path, {})
    stem = Path(path).name
    routes = [_route_keys(r.split(" ", 1)[1]) for r, _ in entry.get("routes", [])]
    route_tests = set()
    for other, e in files.items():
        if not other.startswith("tests/"):
            continue
        refs = e.get("api_refs", [])
        if any(ref.startswith(prefix) for prefix in routes if len(prefix) > 5 for ref in refs):
            route_tests.add(other)
    static_tests = set()
    if path.startswith("labbily/static/"):
        chunk = Path(path).stem
        route_map = next((e["route_scripts"] for e in files.values() if "route_scripts" in e), {})
        loaders = {Path(p).stem for p, e in files.items() if chunk in e.get("loads", [])}
        served = {"/app/" + r for r, chunks in route_map.items() if ({chunk} | loaders) & set(chunks)}
        shared = stem in SHARED_STATIC or path.endswith(".css")
        for other, e in files.items():
            if other.startswith("tests/browser/") and other.endswith(".spec.cjs"):
                if shared or stem in e.get("static_refs", []) or served & set(e.get("app_routes", [])):
                    static_tests.add(other)
        if not static_tests:
            # Chunks loaded on demand (loadScripts) are not in routeScripts: match the chunk
            # name in spec text, and if nothing matches select every spec rather than none.
            specs = [p for p in files if p.startswith("tests/browser/") and p.endswith(".spec.cjs")]
            if root is not None:
                static_tests = {p for p in specs if chunk in (Path(root) / p).read_text(encoding="utf-8")}
            static_tests = static_tests or set(specs)
    tests = lambda s: sorted(p for p in s if re.fullmatch(r"tests/test_\w+\.py", p))
    return {"module": mod,
            "direct_importers": sorted(p for p in direct if not p.startswith("tests/")),
            "direct_tests": tests(direct | route_tests),
            "closure_tests": tests(closure | route_tests),
            "browser_tests": sorted(static_tests)}


def select(files, changed, closure=False, root=None):
    """Map changed paths to concrete suites. Unknown kinds fall back to full suites."""
    py, node, browser, checks, reasons = set(), set(), set(), set(), {}
    full = set()

    def why(suite, reason):
        reasons.setdefault(suite, []).append(reason)

    for path in changed:
        if path.startswith(("tools/ai-engineering/", ".claude/", "docs/blueprint/v1.0/P10/", "docs/blueprint/v1.0/P10-R/", "docs/blueprint/v1.0/ltees-phase.json")) \
                or path in ("tests/test_ltees.py", ".gitignore"):
            if path.endswith((".py", ".json")) or path == ".gitignore":
                py.add("tests/test_ltees.py")
                why("python", path)
            continue
        if path.startswith(("docs/", "README", "LICENSE")) or (path.endswith(".md") and not path.startswith(".claude/")):
            continue
        if path.startswith("tests/") and path.endswith(".py"):
            py.add(path)
            why("python", path)
            continue
        if path.startswith("tests/") and path.endswith(".cjs"):
            (browser if "/browser/" in path or "/qa/" in path else node).add(path)
            why("browser" if "/browser/" in path else "node", path)
            continue
        if path.startswith(("migrations/", "labbily/migrations/")) or path.endswith(".sql") or path == "labbily/db.py":
            full.update(["python", "postgres"])
            why("python", path + " (schema: full suite)")
            why("postgres", path)
            continue
        if path.endswith(".py") and path.startswith(("labbily/", "scripts/")):
            deps = dependents(files, path, root)
            chosen = deps["closure_tests" if closure else "direct_tests"]
            py.update(chosen)
            why("python", f"{path} -> {len(chosen)} test modules")
            if not chosen:
                full.add("python")
                why("python", path + " (no linked test: full suite)")
            continue
        if path.startswith("labbily/static/") or path.endswith((".html",)):
            if path.endswith(".js"):
                checks.add("node --check " + path)
            deps = dependents(files, path, root)
            browser.update(deps["browser_tests"])
            node.update(p for p, e in files.items() if p.startswith("tests/test_") and p.endswith(".cjs")
                        and Path(path).name in e.get("static_refs", []))
            if "i18n" in path or path.endswith(("i18n.js", "strings.js")):
                checks.add("node scripts/i18n/check.cjs")
            why("browser", f"{path} -> {len(deps['browser_tests'])} specs")
            full.add("a11y-gate")
            continue
        full.update(["python", "node"])
        why("python", path + " (unclassified: full suite)")
    suites = []
    if checks:
        suites.append({"name": "checks", "commands": sorted(checks)})
    if "python" in full:
        suites.append({"name": "python", "commands": ["python -m unittest discover -s tests"]})
    elif py:
        mods = " ".join(sorted(Path(p).stem for p in py))
        suites.append({"name": "python", "commands": ["PYTHONPATH=tests python -m unittest " + mods]})
    if "node" in full or node:
        suites.append({"name": "node", "commands": ["node --test " + (" ".join(sorted(node)) if node and "node" not in full
                                                                     else "tests/test_*.cjs")]})
    if browser:
        # Broad UI closures can exceed Playwright's per-invocation global budget on
        # a single worker. Keep the exact selection and every project's timeouts.
        command = "npx playwright test --project=chromium-desktop " + " ".join(sorted(Path(p).name for p in browser))
        shards = (len(browser) + 9) // 10
        commands = [command] if shards == 1 else [
            f"{command} --shard={part}/{shards}" for part in range(1, shards + 1)]
        suites.append({"name": "browser", "commands": commands})
    gates = sorted(x for x in full if x in ("postgres", "a11y-gate"))
    return {"suites": suites, "phase_gates": gates, "reasons": reasons,
            "note": "Iteration selection. Phase gates still run the full suites, PostgreSQL job and three engines in CI."}
