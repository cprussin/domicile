#!/usr/bin/env bash
# Which end the hint targets guard blames, and which runs it calls a pass.
#
# The unit is the verdict block in `guard-webview-hint-targets.sh`, run out of
# the real script rather than copied, so a rewrite that moves it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-hint-targets.sh"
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

# A positive run in which everything is true; each case changes one reading.
# Prints the verdict, then the failing sentence.
run_block() { # $1 NEGATIVE, then NAME=value overrides
  (
    SAW_SHELL=1
    SAW_PAGE=1
    REJECTED=
    UNKNOWN=name=InvalidStateError
    TARGETS="page=2 frame=1 links=1"
    PRESSED=3/3
    GONE=pressed=false
    STALE="pressed=0 moved=true"
    CLICKS=3
    UNTRUSTED=0
    NEXT=opened=true
    NEGATIVE="$1"
    [ "$NEGATIVE" = "1" ] && TARGETS="page=0 frame=0 links=0" && PRESSED=0/0 &&
      CLICKS=0 && NEXT=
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
    echo "$FAILURE"
  )
}

verdict() {
  run_block "$@" | head -1
}

blames() { # $1 word, then the args verdict takes
  local word="$1"
  shift
  case "$(run_block "$@" | tail -n +2)" in
  *"$word"*) echo yes ;;
  *) echo no ;;
  esac
}

echo "a run that never got as far as listing"
expect "a shell that never ran is a failure" "fail" "$(verdict 0 SAW_SHELL=0)"
expect "and blames the harness" "yes" "$(blames "harness" 0 SAW_SHELL=0)"
expect "a page that never loaded is a failure" "fail" "$(verdict 0 SAW_PAGE=0)"
expect "in the control too" "fail" "$(verdict 1 SAW_PAGE=0)"
expect "a call that rejected is a failure" "fail" "$(verdict 0 REJECTED=TypeError)"
expect "and says with what" "yes" "$(blames "TypeError" 0 REJECTED=TypeError)"
expect "a list for no window is a failure" "fail" "$(verdict 0 UNKNOWN=name=none)"
expect "no list is a failure" "fail" "$(verdict 0 TARGETS=)"
expect "and names ListTargets" "yes" "$(blames "ListTargets" 0 TARGETS=)"

echo
echo "the positive run"
expect "everything listed, pressed and heard is the pass" "pass" "$(verdict 0)"
expect "a target missed is a failure" "fail" \
  "$(verdict 0 'TARGETS="page=2 frame=0 links=1"')"
expect "and so is one no press reaches" "fail" \
  "$(verdict 0 'TARGETS="page=3 frame=1 links=2"')"
expect "and both blame PageTargetsAgent" "yes" \
  "$(blames "PageTargetsAgent" 0 'TARGETS="page=3 frame=1 links=2"')"
expect "one not pressed is a failure" "fail" "$(verdict 0 PRESSED=2/3)"
expect "and blames PointOn" "yes" "$(blames "PointOn" 0 PRESSED=2/3)"
expect "pressing what isn't there is a failure" "fail" \
  "$(verdict 0 GONE=pressed=true)"
expect "pressing the page before's is a failure" "fail" \
  "$(verdict 0 'STALE="pressed=1 moved=true"')"
expect "and blames the document's number" "yes" \
  "$(blames "DocumentNumber" 0 'STALE="pressed=1 moved=true"')"
expect "a window that never left the page is a failure" "fail" \
  "$(verdict 0 'STALE="pressed=0 moved=false"')"
expect "an untrusted click is a failure" "fail" "$(verdict 0 UNTRUSTED=1)"
expect "a click never heard is a failure" "fail" "$(verdict 0 CLICKS=2)"
expect "a link that opened no window is a failure" "fail" "$(verdict 0 NEXT=)"
expect "and one that opened in place" "fail" "$(verdict 0 NEXT=opened=false)"
expect "and blames Ctrl" "yes" "$(blames "Ctrl" 0 NEXT=opened=false)"

echo
echo "the control run -- a page no press reaches"
expect "nothing listed and nothing heard is the pass" "pass" "$(verdict 1)"
expect "a target in it is the control's failure" "fail" \
  "$(verdict 1 'TARGETS="page=2 frame=0 links=1"')"
expect "a click in it is the control's failure" "fail" "$(verdict 1 CLICKS=1)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the hint targets guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) blamed the wrong end" >&2
exit 1
