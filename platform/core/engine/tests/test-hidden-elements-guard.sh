#!/usr/bin/env bash
# Which end the hidden elements guard blames, and which runs it calls a pass.
#
# The unit is the verdict block in `guard-hidden-elements.sh`, run out of the
# real script rather than copied, so a rewrite that moves it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-hidden-elements.sh"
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
expect() { # $1 what, $2 wanted in the answer, then NAME=value overrides
  local what="$1" want="$2" got
  shift 2
  got="$(run_block "$@")"
  case "$got" in
  *"$want"*) printf '  ok    %s\n' "$what" ;;
  *)
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$what" "$want" "$got"
    FAILED=$((FAILED + 1))
    ;;
  esac
}

# A run in which everything is true; each case changes one reading. Prints
# `pass` or the failing sentence.
run_block() { # NAME=value overrides
  (
    SAW_SHELL=1
    FAILED_WHY=""
    REFUSED="bad=SyntaxError brace=SyntaxError"
    S1="a=shown b=shown c=shown"
    S2="a=hidden b=hidden c=shown named=Subscribe listed=1"
    S3="a=hidden"
    S4="a=shown listed=1"
    S5="b=shown listed=0"
    S6="b=shown"
    SHOWN="set"
    for override in "$@"; do
      declare "$override"
    done
    eval "$BLOCK"
    if [ -n "$PASSED" ]; then
      echo "pass"
    else
      echo "$FAILURE"
    fi
  )
}

expect "everything read right passes" "pass"
expect "a shell that never ran fails" "never ran" SAW_SHELL=0
expect "a step that threw is named" "TypeError" FAILED_WHY="TypeError: no hideElement"
expect "a page hidden before anything hid it proves nothing" "harness" \
  S1="a=hidden b=shown c=shown"
expect "a brace taken is refused" "must refuse" REFUSED="bad=SyntaxError brace=none"
expect "open pages that kept it fail" "OPEN PAGES KEPT IT" S2=""
expect "another site's page that lost it fails" "not only on its site" \
  S2="a=hidden b=hidden c=hidden named=Subscribe listed=1"
expect "one hidden late fails" "first script" S3="a=shown"
expect "one hidden with blocking off fails" "HiddenSelectorsFor" S4="a=hidden listed=1"
expect "one not shown again fails" "InsertOwn" S5=""
expect "the command socket's refusal fails" "command_socket" SHOWN="refused"
expect "a page the command socket did not reach fails" "silent" S6=""

echo
if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED of the guard's verdicts are wrong" >&2
  exit 1
fi
echo "PASS: the hidden elements guard blames the right end"
