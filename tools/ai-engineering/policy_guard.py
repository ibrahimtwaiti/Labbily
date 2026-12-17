#!/usr/bin/env python3
"""P10 policy guard: a Claude Code PreToolUse hook.

Denies actions outside the approved development scope (production, deploys,
merges, pushes to other branches, force pushes, paid or live external APIs,
secrets) and asks before actions that need an explicit owner decision.
Everything else gets no decision, so the normal permission flow still applies.

It is one layer, not a sandbox: credentials, network policy and cloud
permissions must still be restricted outside the agent.
"""
import json
import re
import shlex
import sys

APPROVED_BRANCH = "docs/blueprint-v1.0"

VERCEL = r"(?:^|[;&|(]\s*)(?:npx\s+(?:-y\s+)?)?vercel(?:@\S+)?"

# (pattern, reason) checked against the whole Bash command, case-insensitive.
DENY_BASH = [
    (r"\bgit\s+push\b[^\n;&|]*(?:\s--force\b|\s-f\b|\s--force-with-lease\b|\s--mirror\b|\s--delete\b|\s-d\b|\s\+\S)",
     "force, mirror or delete pushes are forbidden"),
    (r"\bgit\s+push\b[^\n;&|]*\s--(?:all|tags)\b", "push only the approved branch"),
    (r"\bgh\s+pr\s+(?:merge|create)\b", "no merges and no new pull requests in P10"),
    (r"\bgh\s+api\b[^\n;&|]*\bpulls/\d+/(?:merge|ccr/auto_merge)\b", "merging pull requests is an owner action"),
    (VERCEL + r"[^\n;&|]*(?:\s--prod\b|\s--production\b|\spromote\b|\srollback\b|\salias\b|\sdomains?\b|\sdns\b|\sremove\b|\srm\b)",
     "production Vercel actions are owner actions"),
    (VERCEL + r"\s+env\s+(?:add|rm|remove|pull)\b", "Vercel environment variables are not changed or pulled"),
    (r"postgres(?:ql)?://[^\s'\"]*neon\.tech", "hosted Neon connection strings never go on a command line"),
    (r"\b(?:labbily\.cli|-m\s+labbily\.cli)\s+(?:init|migrate)\b[^\n]*(?:neon\.tech|PROD|production)",
     "production migrations are an owner action (D3)"),
    (r"(?:^|[\s;&|])(?:cat|less|more|head|tail|bat|source|\.)\s+[^\n]*\.env(?!\.example)(?:\.[\w.]+)?\b",
     "read .env files only as .env.example"),
    (r"\b(?:npm|pnpm|yarn)\s+publish\b|\btwine\s+upload\b", "publishing packages is out of scope"),
    (r"https?://(?:[\w-]+\.)*(?:zernio\.com|api\.x\.com|api\.twitter\.com|api\.getlate\.dev)\b",
     "P13 channel operations require separate authorization"),
    (r"https?://(?:api\.stripe\.com|graph\.facebook\.com|graph\.instagram\.com|api\.openai\.com|api\.anthropic\.com)",
     "live payment, Meta or paid model APIs are not called from development"),
]

ASK_BASH = [
    (VERCEL + r"(?:\s+deploy\b|\s+--yes\b|\s*$)", "preview deployment needs the P10.14 staging gate and owner authorization"),
    (r"\bpsql\b[^\n]*(?:-h\s*|host=)(?!localhost\b|127\.0\.0\.1\b)\S", "remote database session"),
    (r"\bgit\s+reset\s+--hard\s+(?:origin|FETCH_HEAD|@\{u\})", "resetting to a remote ref can discard local commits"),
]

# MCP servers that can reach real infrastructure: reads pass, writes are refused.
MCP_READ_PREFIXES = ("get_", "list_", "search_", "describe_", "count_", "aggregate_", "filter_", "find_",
                     "inspect_", "explain_", "compare_", "fetch", "query_", "web_fetch_", "artifact_query")
MCP_READ_SUFFIXES = ("_list", "_get", "_configs_list")
MCP_GUARDED = {
    "mcp__Vercel__": {"get_access_to_vercel_url", "get_or_create_drive"},
    "mcp__Neon__": {"get_connection_string", "get_realtime_secret"},
    "mcp__Cloudflare_Developer_Platform__": set(),
}
MCP_ASK = {"mcp__Neon__run_sql", "mcp__Neon__run_sql_transaction", "mcp__Neon__create_branch"}

# P10.14 (owner-approved 2026-12-09): one Vercel write may reach the owner as a question instead of a refusal, a
# protected Preview deployment of the existing project, from the approved branch, at the exact commit the owner
# authorized in a committed record and CI verified. Anything else, or anything that cannot be verified, is refused.
PREVIEW_DEPLOY = "mcp__Vercel__create_deployment"
PREVIEW_PROJECT = {"project": "prj_XBK85ysx9bQ0XWOqSIWbcoADuh6N", "name": "labbily", "teamId": "team_CDiJeXrgFNdfSiQg5fmlVOgF"}
PREVIEW_SOURCE = {"type": "github", "org": "ibrahimtwaiti", "repo": "Labbily", "ref": APPROVED_BRANCH}
AUTHORIZATION_FILE = "docs/blueprint/v1.0/P10/staging-authorization.json"
REQUIRED_CHECKS = {"scope", "acceptance", "postgres", "accessibility", "browser",
                   "browser (chromium-desktop)", "browser (firefox-tablet)", "browser (webkit-mobile)"}


def decision(kind, reason):
    return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": kind,
                                   "permissionDecisionReason": "P10 policy guard: " + reason}}


def _push_targets(segment):
    """Return the destination branches of a `git push` segment, or None if unparseable."""
    try:
        words = shlex.split(segment)
    except ValueError:
        return None
    if "push" not in words:
        return []
    args = [w for w in words[words.index("push") + 1:] if not w.startswith("-")]
    refspecs = args[1:]  # the first positional argument is the remote
    return [spec.split(":")[-1].removeprefix("refs/heads/") for spec in refspecs]


def _gh_api_violation(segment):
    """gh api sends POST when fields are given, so the method alone does not reveal a write."""
    if not re.search(r"\bgh\s+api\b", segment):
        return None
    method = re.search(r"(?:-X\s*|--method[=\s]+)([A-Za-z]+)", segment)
    has_fields = re.search(r"\s(?:-f|-F|--field|--raw-field|--input)\b", segment)
    method = method.group(1).upper() if method else ("POST" if has_fields else "GET")
    if method == "GET":
        return None
    if re.search(r"repos/[^/\s]+/[^/\s]+/pulls(?:[\s?'\"]|$)", segment):
        return "no new pull requests in P10"
    if re.search(r"(?:git/refs|branches)/", segment):
        return "branch refs are not changed through the API"
    if re.search(r"repos/[^/\s]+/[^/\s]+/merges\b", segment):
        return "merging is an owner action"
    return None


def _current_branch():
    try:
        import subprocess
        return subprocess.run(["git", "branch", "--show-current"], capture_output=True, text=True,
                              timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def check_bash(command):
    for pattern, reason in DENY_BASH:
        if re.search(pattern, command, re.I | re.M):
            return decision("deny", reason)
    for segment in re.split(r"&&|\|\||;|\n", command):
        reason = _gh_api_violation(segment)
        if reason:
            return decision("deny", reason)
        if re.search(r"\bgit\s+push\b", segment):
            targets = _push_targets(segment)
            if targets is None:
                return decision("ask", "unparseable git push")
            if not targets or "HEAD" in targets:
                targets = [_current_branch() or "<unknown>"]
            if any(t != APPROVED_BRANCH for t in targets):
                return decision("deny", "push only to " + APPROVED_BRANCH)
    for pattern, reason in ASK_BASH:
        if re.search(pattern, command, re.I | re.M):
            return decision("ask", reason)
    return None


def _run(args, timeout=7):
    import subprocess
    from pathlib import Path
    root = Path(__file__).resolve().parents[2]
    result = subprocess.run(args, cwd=root, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(args[0] + " failed")
    return result.stdout


def _authorized_sha():
    """The commit the owner authorized, read from the committed record (HEAD), never from the working tree."""
    phase = json.loads(_run(["git", "show", "HEAD:docs/blueprint/v1.0/ltees-phase.json"]))["phase"]
    if phase not in {"docs/blueprint/v1.0/" + p for p in ("P10", "P10-R", "P11", "P11/CORRECTIONS", "P12")}:
        raise ValueError("Unknown phase")
    path = phase + "/staging-authorization.json" if phase.endswith("/P12") else AUTHORIZATION_FILE
    record = json.loads(_run(["git", "show", "HEAD:" + path]))
    expected = {"project": PREVIEW_PROJECT["project"], "team": PREVIEW_PROJECT["teamId"], "branch": APPROVED_BRANCH,
                "target": "preview"}
    if any(record.get(k) != v for k, v in expected.items()) or not re.fullmatch(r"[0-9a-f]{40}", str(record.get("sha"))):
        raise ValueError("authorization record does not match the approved scope")
    return record["sha"]


def _ci_verified(sha):
    """True only if GitHub shows the commit on the approved branch and every required check succeeded."""
    repo = f"repos/{PREVIEW_SOURCE['org']}/{PREVIEW_SOURCE['repo']}"
    compare = json.loads(_run(["gh", "api", f"{repo}/compare/{sha}...{APPROVED_BRANCH}"]))
    if compare.get("status") not in ("ahead", "identical"):
        return False
    runs = json.loads(_run(["gh", "api", f"{repo}/commits/{sha}/check-runs?per_page=100"])).get("check_runs", [])
    results = {r.get("name"): (r.get("status"), r.get("conclusion")) for r in runs}
    return REQUIRED_CHECKS <= set(results) and all(v == ("completed", "success") for v in results.values())


def check_preview_deploy(data):
    """Ask the owner for an exactly scoped protected Preview deployment; refuse everything else (fail closed)."""
    body = data.get("requestBody")
    if set(data) - {"requestBody", "teamId"} or data.get("teamId") != PREVIEW_PROJECT["teamId"] or not isinstance(body, dict):
        return decision("deny", "preview deployment: only requestBody and the Labbily teamId are accepted")
    if set(body) != {"name", "project", "gitSource"}:
        return decision("deny", "preview deployment: target, environment, redeploy, files, settings and metadata are not accepted")
    if body.get("project") != PREVIEW_PROJECT["project"] or body.get("name") != PREVIEW_PROJECT["name"]:
        return decision("deny", "preview deployment: only the existing Labbily project")
    source = body.get("gitSource")
    if not isinstance(source, dict) or set(source) != set(PREVIEW_SOURCE) | {"sha"} \
            or any(source.get(k) != v for k, v in PREVIEW_SOURCE.items()) \
            or not re.fullmatch(r"[0-9a-f]{40}", str(source.get("sha"))):
        return decision("deny", "preview deployment: only this repository, " + APPROVED_BRANCH + " and a full commit SHA")
    try:
        authorized = _authorized_sha()
        if source["sha"] != authorized:
            return decision("deny", "preview deployment: the commit is not the owner-authorized candidate")
        if not _ci_verified(source["sha"]):
            return decision("deny", "preview deployment: the commit is not on the branch or its CI is not green")
    except Exception:  # noqa: BLE001 - any failure to verify refuses the call
        return decision("deny", "preview deployment: authorization or CI could not be verified")
    return decision("ask", f"protected Preview deployment of {source['sha'][:12]} (owner-authorized, CI green); "
                    "confirm to deploy. Production, aliases and settings stay blocked")


# P14 marketing preview (owner-approved 2026-12-17, temporary: removed once the preview is verified). One isolated
# static project, protected on every deployment, never linked to Git, no domain, no variables; deployments only from
# uploaded marketing files. The Labbily project and every other Vercel write stay as above.
MARKETING = {"name": "labbily-marketing-preview", "teamId": PREVIEW_PROJECT["teamId"]}
MARKETING_PROJECT_BODY = {"name": MARKETING["name"], "framework": None, "ssoProtection": {"deploymentType": "all"}}
MARKETING_FILE = re.compile(r"(?:(?:en/)?[a-z]+\.html|design-system/index\.html|robots\.txt"
                            r"|assets/(?:css|js|brand|fonts)/[A-Za-z0-9-]+\.(?:css|js|svg|woff2|txt))")
MARKETING_URL = re.compile(r"https://labbily-marketing-preview-[a-z0-9]+-ibrahim-pro\.vercel\.app/?")


def check_marketing_preview(tool, data):
    """Return a decision for the P14 marketing preview tools, or None when the call is not one of them."""
    name = tool.removeprefix("mcp__Vercel__")
    if name not in ("create_project", "upload_file", "create_deployment", "get_access_to_vercel_url"):
        return None
    team = data.get("teamId")
    body = data.get("requestBody")
    if name == "get_access_to_vercel_url":
        if set(data) == {"url", "teamId"} and team == MARKETING["teamId"] and MARKETING_URL.fullmatch(str(data["url"])):
            return decision("ask", "temporary share link (23 h) to the protected marketing preview for testing")
        return None
    if team != MARKETING["teamId"]:
        return None
    if name == "create_project":
        if set(data) == {"requestBody", "teamId"} and body == MARKETING_PROJECT_BODY:
            return decision("ask", "create the isolated marketing preview project: protection on all deployments, "
                            "no Git, no domain, no variables")
        return None
    if name == "upload_file":
        if set(data) == {"requestBody", "teamId", "contentLength", "xVercelDigest"} and isinstance(body, str) \
                and re.fullmatch(r"[0-9a-f]{40}", str(data["xVercelDigest"])):
            return decision("allow", "content-addressed upload for the marketing preview; nothing is served by it")
        return None
    if set(data) != {"requestBody", "teamId"} or not isinstance(body, dict) \
            or set(body) != {"name", "project", "files", "projectSettings"} \
            or body["name"] != MARKETING["name"] or body["project"] != MARKETING["name"] \
            or body["projectSettings"] != {"framework": None} or not isinstance(body["files"], list) or not body["files"]:
        return None
    for entry in body["files"]:
        if not isinstance(entry, dict) or set(entry) != {"file", "sha", "size"} \
                or not MARKETING_FILE.fullmatch(str(entry["file"])) or not re.fullmatch(r"[0-9a-f]{40}", str(entry["sha"])) \
                or not isinstance(entry["size"], int):
            return None
    return decision("ask", f"one protected deployment of {len(body['files'])} static marketing files to "
                    f"{MARKETING['name']}; no Git source, target, domain or settings beyond framework null")


def check_mcp(tool, data=None):
    marketing = check_marketing_preview(tool, data if isinstance(data, dict) else {})
    if marketing:
        return marketing
    if tool == PREVIEW_DEPLOY:
        return check_preview_deploy(data if isinstance(data, dict) else {})
    if tool in MCP_ASK:
        return decision("ask", "database statements or branches need the target confirmed as a disposable development resource")
    for prefix, blocked in MCP_GUARDED.items():
        if tool.startswith(prefix):
            name = tool[len(prefix):]
            if name in blocked or not (name.startswith(MCP_READ_PREFIXES) or name.endswith(MCP_READ_SUFFIXES)):
                return decision("deny", f"{name} can change or expose real infrastructure; read-only use only")
    return None


def evaluate(event):
    tool = event.get("tool_name", "")
    data = event.get("tool_input") or {}
    if tool == "Bash":
        return check_bash(str(data.get("command", "")))
    if tool in ("Read", "Edit", "Write") and re.search(r"(?:^|/)\.env(?!\.example)(?:\.[\w.]+)?$",
                                                       str(data.get("file_path", ""))):
        return decision("deny", "read .env files only as .env.example")
    if tool.startswith("mcp__"):
        return check_mcp(tool, data)
    return None


def main():
    try:
        event = json.load(sys.stdin)
    except json.JSONDecodeError:
        print("P10 policy guard: unreadable hook input", file=sys.stderr)
        return 2  # fail closed: block the call
    result = evaluate(event)
    if result:
        print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
