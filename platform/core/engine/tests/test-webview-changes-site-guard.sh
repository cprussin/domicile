#!/usr/bin/env bash
# Tests what `guard-webview-changes-site.sh` says of each result, by running its
# own verdict block.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-changes-site.sh"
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

# "<running> <shell-loaded> <page-shown> <popup-opened> <taken-out> <home> <home-shown>"
expect "1 1 1 1 1 1 1" "pass: "
expect "0 1 1 1 1 0 0" "patch 0406"
expect "0 1 1 1 0 0 0" "before the page went back"
expect "0 0 0 1 0 0 0" "before the page went back"
expect "1 0 0 1 0 0 0" "the shell never ran"
expect "1 1 0 1 0 0 0" "the page never loaded"
expect "1 1 1 0 0 0 0" "popup was blocked"
expect "1 1 1 1 0 0 0" "second site"
expect "1 1 1 1 1 0 0" "never went back"
expect "1 1 1 1 1 1 0" "is not shown"
expect "" "is not shown"

[ "$FAILED" -eq 0 ] || {
  echo "$FAILED case(s) wrong" >&2
  exit 1
}
echo "the changes-site guard's verdict names the right end in every case"
