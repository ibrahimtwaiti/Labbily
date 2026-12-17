#!/usr/bin/env bash
# Run the marketing QA suite from the repository root: bash marketing/tests/run.sh [playwright args]
# Uses root node_modules (npm ci). Artefacts default to $TMPDIR, outside Git.
set -euo pipefail
cd "$(dirname "$0")/../.."
export MARKETING_QA_OUT="${MARKETING_QA_OUT:-${TMPDIR:-/tmp}/labbily-marketing-qa}"
exec npx playwright test -c marketing/playwright.config.cjs "$@"
