#!/usr/bin/env bash
# Tests the verdict of `guard-webview-focus-not-echoed.sh`. Easy to get
# backward: in the control a stray focus is the pass, and rounds that never ran
# tested nothing, so they fail rather than pass.
#
# Runs the verdict block from the real guard, so moving it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-focus-not-echoed.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

BLOCK="$(awk '/^FAILURE=""$/,/^fi$/' "$GUARD")"
[ -n "$BLOCK" ] || {
  echo "no verdict block in $GUARD — its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
expect() {
  local what="$1" want="$2" got="$3"
  if [ "$got" = "$want" ]; then
    printf '  ok    %s\n' "$what"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$what" "$want" "$got"
    FAILED=$((FAILED + 1))
  fi
}

# A clean positive run of 10 rounds; each case overrides readings by name.
verdict() { # $1 NEGATIVE, then NAME=value overrides
  (
    ROUNDS=10
    RAN=10
    KEPT=10
    STRAYS=0
    NEGATIVE="$1"
    shift
    for override in "$@"; do
      eval "$override"
    done
    eval "$BLOCK"
    if [ -n "$PASSED" ]; then
      echo "pass"
    elif [ -n "$FAILURE" ]; then
      echo "fail"
    else
      echo "neither"
    fi
  )
}

expect "no stray focus in any round passes" "pass" "$(verdict 0)"
expect "one stray focus fails" "fail" "$(verdict 0 STRAYS=1)"
expect "a round that lost focus fails" "fail" "$(verdict 0 KEPT=9)"
expect "rounds that never ran fail" "fail" "$(verdict 0 RAN=3)"
expect "the control passes on a stray focus" "pass" "$(verdict 1 STRAYS=10 KEPT=0)"
expect "the control fails with no stray focus" "fail" "$(verdict 1)"
expect "the control fails when its rounds never ran" "fail" \
  "$(verdict 1 STRAYS=10 RAN=0)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the focus-echo guard's verdict is right in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
