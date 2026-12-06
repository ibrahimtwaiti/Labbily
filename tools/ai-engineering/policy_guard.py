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


def check_mcp(tool):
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
        return check_mcp(tool)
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
