#!/usr/bin/env bash
# Validation gate for agent-written JavaScript on Node. Pack: javascript-node, rule js-one-gate-command.
#
#   js-validate.sh [ROOT]
#
# Order: test-strength static (shuffled tests, property tests) -> package-check.mjs (package.json, lockfile, release age)
# -> eslint . -> knip (dead code) -> npm test -> test-strength coverage (changed lines).
# Copy test-strength-check.py next to this script. The test command must write coverage/coverage-final.json.
# Copy package-check.mjs to scripts/ in the project. Tools are the project's own (node_modules/.bin).
# Every tool is checked before any step runs. A missing tool fails the gate with exit 127. Nothing is skipped.
set -euo pipefail
# A git hook exports GIT_DIR, GIT_INDEX_FILE and the like. A test that runs git in a temp folder would inherit them
# and write into this repo instead, so drop git's repo-local variables before any tool runs.
while IFS= read -r v; do unset "$v"; done < <(git rev-parse --local-env-vars 2>/dev/null || true)

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="${1:-.}"
cd "$ROOT"
strength() { python3 -I "$HERE/test-strength-check.py" js "$1" .; }

fail() {
  echo "js-validate: $*" >&2
  exit "${2:-1}"
}
BIN="$PWD/node_modules/.bin"
need_bin() { [ -x "$BIN/$1" ] || fail "missing tool: $1 in node_modules/.bin (install dependencies first; the gate never skips a step)" 127; }
need_cmd() { command -v "$1" >/dev/null 2>&1 || fail "missing tool: $1 (the gate never skips a step)" 127; }

if [ ! -f package.json ]; then
  echo "js-validate: no package.json, nothing to check"
  exit 0
fi

need_cmd node
need_cmd npm
need_cmd python3
[ -f "$HERE/test-strength-check.py" ] || fail "test-strength-check.py is missing next to this script (copy it from the pack templates)" 2
need_bin eslint
need_bin knip
[ -f scripts/package-check.mjs ] || fail "scripts/package-check.mjs is missing (copy it from the pack templates)" 2

strength static
node scripts/package-check.mjs .
"$BIN/eslint" .
"$BIN/knip" --no-progress
strength reset
npm test
strength coverage
echo "js-validate: all checks passed"
