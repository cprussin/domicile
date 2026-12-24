#!/usr/bin/env bash
# Tests what `guard-webview-undrawn-popup.sh` says of each result, by running its
# own verdict block.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-undrawn-popup.sh"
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

# "<running> <shell-loaded> <page-has-a-handle> <popup-listed> <popup-loaded> <popup-drawn>"
expect "1 1 1 1 1 1" "pass: "
expect "0 1 1 1 0 0" "patch 0414"
expect "0 1 1 1 1 0" "patch 0414"
expect "0 1 1 0 0 0" "patch 0414"
expect "0 1 0 0 0 0" "ended before a page opened"
expect "0 0 0 0 0 0" "ended before a page opened"
expect "1 0 0 0 0 0" "the shell never ran"
expect "1 1 0 0 0 0" "opened no window"
expect "1 1 1 0 0 0" "never heard of the window"
expect "1 1 1 1 0 1" "page never loaded"
expect "1 1 1 1 1 0" "never drew the window"

[ "$FAILED" -eq 0 ] || {
  echo "$FAILED case(s) wrong" >&2
  exit 1
}
echo "the undrawn-popup guard's verdict names the right end in every case"
