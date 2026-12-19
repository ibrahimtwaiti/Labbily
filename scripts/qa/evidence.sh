#!/usr/bin/env bash
# Capture P8 evidence on a reference revision (default 423c91d, pre-P8) and on the working tree,
# then write qa-reports/evidence/index.html with before/after side by side.
set -euo pipefail
ref="${1:-423c91d}"
root="$(git rev-parse --show-toplevel)"
out="$root/qa-reports/evidence"; rm -rf "$out"; mkdir -p "$out"
work="$(mktemp -d)/before"
git -C "$root" worktree add --detach "$work" "$ref" >/dev/null
trap 'git -C "$root" worktree remove --force "$work"' EXIT
ln -s "$root/node_modules" "$work/node_modules"
mkdir -p "$work/tests/qa"; cp "$root"/tests/qa/*.cjs "$work/tests/qa/"; cp "$root/playwright.qa.config.cjs" "$work/"
(cd "$work" && EVIDENCE_LABEL=before npx playwright test -c playwright.qa.config.cjs evidence.spec.cjs --reporter=line) || true
mv "$work/qa-reports/evidence/before" "$out/before"
(cd "$root" && EVIDENCE_LABEL=after npx playwright test -c playwright.qa.config.cjs evidence.spec.cjs --reporter=line) || true
node "$root/scripts/qa/evidence-index.cjs" "$out" "$(git -C "$root" rev-parse --short "$ref")" "$(git -C "$root" rev-parse --short HEAD)"
echo "Evidence: $out/index.html"
