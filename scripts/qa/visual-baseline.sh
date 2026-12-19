#!/usr/bin/env bash
# Build visual baselines from a reference revision (default: the merge base with main) in a throwaway worktree,
# then copy them where playwright.qa.config.cjs expects them. Run `npm run qa:visual` afterwards on the candidate.
set -euo pipefail
ref="${1:-$(git merge-base HEAD origin/main)}"
root="$(git rev-parse --show-toplevel)"
work="$(mktemp -d)/baseline"
git -C "$root" worktree add --detach "$work" "$ref" >/dev/null
trap 'git -C "$root" worktree remove --force "$work"' EXIT
ln -s "$root/node_modules" "$work/node_modules"
# The candidate's QA suite runs against the reference application code.
mkdir -p "$work/tests/qa"; cp "$root"/tests/qa/*.cjs "$work/tests/qa/"; cp "$root/playwright.qa.config.cjs" "$work/"
(cd "$work" && npx playwright test -c playwright.qa.config.cjs visual.spec.cjs --update-snapshots=all --reporter=line "${@:2}") || true
rm -rf "$root/tests/visual/__screenshots__"; mkdir -p "$root/tests/visual"
cp -r "$work/tests/visual/__screenshots__" "$root/tests/visual/"
echo "Baselines from $(git -C "$root" rev-parse --short "$ref") in tests/visual/__screenshots__"
