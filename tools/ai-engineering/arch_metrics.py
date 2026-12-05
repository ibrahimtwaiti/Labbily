#!/usr/bin/env python3
"""Deterministic architecture metrics for Labbily (P10.1 baseline; rerun after each change).

Counts what the code is, not how it behaves: payload sizes, rendering and event
patterns, CSS cascade pressure, RTL technique, backend query and error-handling
shapes. Static analysis with regular expressions, so numbers are approximate
indicators to compare between revisions, never absolute proof.

    python tools/ai-engineering/arch_metrics.py [--json]
"""
import gzip
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip())
STATIC = ROOT / "labbily/static"
MARKETING = {"marketing.js", "marketing.css", "marketing-flow.js", "policies.js"}


def text(path):
    return path.read_text(encoding="utf-8")


def count(pattern, source, flags=0):
    return len(re.findall(pattern, source, flags))


def size(path):
    data = path.read_bytes()
    return {"bytes": len(data), "gzip": len(gzip.compress(data, 9))}


def shell_assets():
    html = text(STATIC / "index.html")
    return (re.findall(r'<script src="/static/([^"]+)"', html),
            re.findall(r'<link[^>]*rel="stylesheet"[^>]*href="/static/([^"]+)"', html))


def route_scripts():
    src = text(STATIC / "route-loader.js")
    block = re.search(r"const routeScripts = Object\.freeze\(\{(.*?)\}\);", src, re.S).group(1)
    return {r: re.findall(r"'([\w-]+)'", c) for r, c in re.findall(r"(\w+):\s*\[([^\]]*)\]", block)}


def frontend():
    js = {p.name: text(p) for p in sorted(STATIC.glob("*.js"))}
    css = {p.relative_to(STATIC).as_posix(): text(p) for p in sorted(STATIC.rglob("*.css"))}
    scripts, sheets = shell_assets()
    shell_js = sum(size(STATIC / s)["gzip"] for s in scripts)
    shell_css = sum(size(STATIC / s)["gzip"] for s in sheets)
    routes = {}
    for route, chunks in route_scripts().items():
        extra = sum(size(STATIC / (c + ".js"))["gzip"] for c in chunks if (STATIC / (c + ".js")).exists())
        routes[route] = {"chunks": chunks, "route_js_gzip": extra, "total_js_gzip": shell_js + extra}
    app_js = "\n".join(v for k, v in js.items() if k not in MARKETING)
    all_css = "\n".join(v for k, v in css.items() if k not in MARKETING)
    rules = re.findall(r"([^{}]+)\{[^{}]*\}", re.sub(r"/\*.*?\*/", "", all_css, flags=re.S))
    selectors = [s.strip() for r in rules for s in r.split(",") if s.strip() and not s.strip().startswith("@")]
    physical = count(r"\b(?:margin|padding|border)-(?:left|right)\b|\b(?:left|right)\s*:|text-align:\s*(?:left|right)", all_css)
    logical = count(r"\b(?:margin|padding|border)-inline|\binset-inline|text-align:\s*(?:start|end)", all_css)
    return {
        "files": {"js": len(js), "css": len(css)},
        "js_bytes": sum(len(v.encode()) for v in js.values()),
        "css_bytes": sum(len(v.encode()) for v in css.values()),
        "largest_js": sorted(((k, size(STATIC / k)) for k in js), key=lambda kv: -kv[1]["bytes"])[:6],
        "shell": {"scripts": len(scripts), "stylesheets": len(sheets), "js_gzip": shell_js, "css_gzip": shell_css,
                  "marketing_css_on_every_page": "marketing.css" in sheets},
        "routes": routes,
        "rendering": {
            "innerHTML_writes": count(r"\.(?:innerHTML|outerHTML)\s*\+?=", app_js),
            "insertAdjacentHTML": count(r"insertAdjacentHTML\(", app_js),
            "template_literals_with_html": count(r"`\s*<", app_js),
            "escape_calls": count(r"\b(?:esc|escapeHtml|escape)\(", app_js),
            "createElement": count(r"createElement\(", app_js),
        },
        "state_and_events": {
            "addEventListener": count(r"addEventListener\(", app_js),
            "removeEventListener": count(r"removeEventListener\(", app_js),
            "inline_on_attributes": count(r"\son(?:click|change|input|submit|keydown)=", app_js),
            "global_top_level_functions": count(r"^(?:async\s+)?function\s+\w+", app_js, re.M),
            "top_level_let_var": count(r"^(?:let|var)\s+\w+", app_js, re.M),
            "abort_controllers": count(r"new AbortController\(", app_js),
            "setTimeout": count(r"setTimeout\(", app_js),
        },
        "controls": {
            "native_select_in_templates": count(r"<select\b", app_js),
            "dialog_elements": count(r"<dialog\b|createElement\(['\"]dialog", app_js),
            "window_confirm_alert_prompt": count(r"\b(?:confirm|alert|prompt)\(", app_js),
            "input_type_date_time": count(r"type=['\"]?(?:date|time|datetime-local)\b", app_js),
        },
        "css": {
            "rules": len(rules), "selectors": len(selectors),
            "important": count(r"!important", all_css),
            "id_selectors": sum(1 for s in selectors if "#" in re.sub(r"\[[^\]]*\]", "", s)),
            "selectors_4plus_compounds": sum(1 for s in selectors if len(s.split()) >= 4),
            "custom_properties_defined": len(set(re.findall(r"(--[\w-]+)\s*:", all_css))),
            "var_uses": count(r"var\(--", all_css),
            "hex_rgb_literals": count(r"#[0-9a-fA-F]{3,8}\b|rgba?\(", all_css),
            "media_queries": count(r"@media", all_css),
            "rtl_selectors": count(r"\[dir=['\"]?rtl|:dir\(rtl\)", all_css),
            "physical_direction_properties": physical, "logical_properties": logical,
        },
    }


def backend():
    mods = {p.name: text(p) for p in sorted((ROOT / "labbily").glob("*.py"))}
    src = "\n".join(mods.values())
    sql = re.findall(r"""(?:rows|one|execute|executemany)\(\s*(?:[rf]?)(['"]{1,3})(.*?)\1""", src, re.S)
    statements = [s for _, s in sql if re.search(r"\b(?:select|insert|update|delete)\b", s, re.I)]
    with_tenant = [s for s in statements if "tenant" in s.lower()]
    routes = re.findall(r"@(?:router|app)\.(get|post|put|patch|delete)\(", src)
    return {
        "modules": len(mods), "python_lines": src.count("\n"),
        "largest_modules": sorted(((k, v.count("\n")) for k, v in mods.items()), key=lambda kv: -kv[1])[:6],
        "routes": len(routes), "routes_by_verb": {v: routes.count(v) for v in sorted(set(routes))},
        "sql_statements": len(statements), "sql_mentioning_tenant": len(with_tenant),
        "transaction_blocks": count(r"with transaction\(", src),
        "broad_except": count(r"except Exception\b|except:\s*$", src, re.M),
        "audit_calls": count(r"\baudit\(", src), "idempotency_mentions": count(r"idempot", src, re.I),
        "migrations": len(list((ROOT / "migrations").glob("*.sql"))),
        "tests": {"python_modules": len(list((ROOT / "tests").glob("test_*.py"))),
                  "browser_specs": len(list((ROOT / "tests/browser").glob("*.spec.cjs"))),
                  "node_tests": len(list((ROOT / "tests").glob("test_*.cjs")))},
    }


def main():
    head = subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"], text=True).strip()
    result = {"sha": head, "frontend": frontend(), "backend": backend()}
    if "--json" in sys.argv:
        print(json.dumps(result, indent=2))
        return
    fe, be = result["frontend"], result["backend"]
    print(f"Labbily architecture metrics at {head}")
    print(f"frontend: {fe['files']['js']} JS / {fe['files']['css']} CSS files, {fe['js_bytes']//1024} KB JS, {fe['css_bytes']//1024} KB CSS")
    print(f"shell: {fe['shell']}")
    for group in ("rendering", "state_and_events", "controls", "css"):
        print(f"{group}: {fe[group]}")
    print("routes (gzip JS bytes incl. shell):", {r: v["total_js_gzip"] for r, v in fe["routes"].items()})
    print(f"backend: {json.dumps({k: v for k, v in be.items() if k != 'largest_modules'})}")
    print("largest modules:", be["largest_modules"])


if __name__ == "__main__":
    main()
