#!/usr/bin/env bash
# Tests what `guard-webview-crash-redrawn.sh` says of each result, by running its
# own verdict block.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-crash-redrawn.sh"
BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
[ -n "$BLOCK" ] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
expect() { # $1 MEASURED, $2 what the verdict must contain
  local got
  got="$(
    MEASURED="$1"
    eval "$BLOCK"
    echo "${PASSED:+pass: }$PASSED$FAILURE"
  )"
  case "$got" in
  *"$2"*) printf '  ok    %s: %s\n' "$1" "$2" ;;
  *)
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$2" "$got"
    FAILED=$((FAILED + 1))
    ;;
  esac
}

# "<running> <shell-loaded> <crashed> <gone-when-redrawn> <page-loads>"
expect "1 1 1 crashed 2" "pass: "
expect "1 1 1 none 2" "patch 0411"
expect "0 1 1 none 1" "the engine ended"
expect "0 1 1 crashed 2" "the engine ended"
expect "1 0 0 never 0" "the shell never ran"
expect "1 1 0 never 0" "the page never loaded"
expect "1 1 0 never 1" "never heard the page crash"
expect "1 1 1 never 1" "never drew the page again"
expect "1 1 1 crashed 1" "did not load again"
expect "1 1 1 killed 2" "another reason"

[ "$FAILED" -eq 0 ] || {
  echo "$FAILED case(s) wrong" >&2
  exit 1
}
echo "the crash-redrawn guard's verdict names the right end in every case"
