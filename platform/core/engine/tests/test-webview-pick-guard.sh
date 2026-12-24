#!/usr/bin/env bash
# Which end the pick guard blames, and which runs it calls a pass.
#
# The unit is the verdict block in `guard-webview-pick.sh`, run out of
# the real script rather than copied, so a rewrite that moves it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-pick.sh"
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
    WANT_AT="GUARD at tag=button"
    AT="$WANT_AT"
    UNIQUE="GUARD unique n=3 of=3"
    SAW_SAME=1
    SAW_OUTSIDE_NULL=1
    SAW_FRAME=1
    SAW_HOVER=1
    SAW_PICKED=1
    SAW_PICKED_SAME=1
    SAW_OUTLINED=1
    SAW_MOVED=1
    PAGE_HEARD_BUTTON=0
    PAGE_HEARD_AFTER=1
    SAW_PUSHED=1
    SAW_POSTED=1
    DOCUMENTS=1
    SAME_ADDRESS=1
    NEGATIVE="$1"
    [ "$NEGATIVE" = "1" ] && SAW_HOVER=0 && SAW_PICKED=0 &&
      SAW_PICKED_SAME=0 && SAW_OUTLINED=0 && SAW_MOVED=0 &&
      PAGE_HEARD_BUTTON=1 && PAGE_HEARD_AFTER=0 && SAW_POSTED=0 &&
      DOCUMENTS=0 && SAME_ADDRESS=0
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

echo "a run that never found the button"
expect "a shell that never ran is a failure" "fail" "$(verdict 0 SAW_SHELL=0)"
expect "and blames the harness" "yes" "$(blames "harness" 0 SAW_SHELL=0)"
expect "no element is a failure" "fail" "$(verdict 0 AT=)"
expect "and names the agent's patch" "yes" "$(blames "patch 0377" 0 AT=)"

echo
echo "what elementAt() says of it"
expect "the button is the pass" "pass" "$(verdict 0)"
expect "another element is a failure" "fail" \
  "$(verdict 0 "AT='GUARD at tag=body'")"
expect "a selector that matches more is a failure" "fail" \
  "$(verdict 0 "UNIQUE='GUARD unique n=2 of=3'")"
expect "no selectors is a failure" "fail" \
  "$(verdict 0 "UNIQUE='GUARD unique n=0 of=0'")"
expect "and names css_selectors.cc" "yes" \
  "$(blames "css_selectors.cc" 0 "UNIQUE='GUARD unique n=0 of=0'")"
expect "no selector count is a failure" "fail" "$(verdict 0 UNIQUE=)"
expect "a ref that names nothing is a failure" "fail" "$(verdict 0 SAW_SAME=0)"
expect "an element off the page is a failure" "fail" \
  "$(verdict 0 SAW_OUTSIDE_NULL=0)"
expect "a frame that is not found whole is a failure" "fail" \
  "$(verdict 0 SAW_FRAME=0)"

echo
echo "picking"
expect "no hover is a failure" "fail" "$(verdict 0 SAW_HOVER=0)"
expect "no pick is a failure" "fail" \
  "$(verdict 0 SAW_PICKED=0 SAW_PICKED_SAME=0)"
expect "a pick of another element is a failure" "fail" \
  "$(verdict 0 SAW_PICKED_SAME=0)"
expect "a page that heard the mouse is a failure" "fail" \
  "$(verdict 0 PAGE_HEARD_BUTTON=1)"
expect "and names HandleMouse" "yes" \
  "$(blames "HandleMouse" 0 PAGE_HEARD_BUTTON=1)"
expect "a mouse never given back is a failure" "fail" \
  "$(verdict 0 PAGE_HEARD_AFTER=0)"

echo
echo "outlining"
expect "no outline is a failure" "fail" "$(verdict 0 SAW_OUTLINED=0)"
expect "an outline that never moves is a failure" "fail" \
  "$(verdict 0 SAW_MOVED=0)"

echo
echo "a new document at the same address"
expect "no document change is a failure" "fail" \
  "$(verdict 0 DOCUMENTS=0 SAME_ADDRESS=0)"
expect "and names PrimaryPageChanged" "yes" \
  "$(blames "PrimaryPageChanged" 0 DOCUMENTS=0 SAME_ADDRESS=0)"
expect "one for a pushed history entry too is a failure" "fail" \
  "$(verdict 0 DOCUMENTS=2)"
expect "and blames a navigation within the document" "yes" \
  "$(blames "within the document" 0 DOCUMENTS=2)"
expect "one at another address is a failure" "fail" \
  "$(verdict 0 SAME_ADDRESS=0)"
expect "a form never posted blames the harness" "yes" \
  "$(blames "harness" 0 SAW_POSTED=0 DOCUMENTS=0)"
expect "so does an entry never pushed" "yes" \
  "$(blames "harness" 0 SAW_PUSHED=0)"

echo
echo "the control run -- never picking"
expect "a press only the page hears is the pass" "pass" "$(verdict 1)"
expect "a pick is a failure" "fail" "$(verdict 1 SAW_PICKED=1)"
expect "a page that heard nothing is a failure" "fail" \
  "$(verdict 1 PAGE_HEARD_BUTTON=0)"
expect "and blames the harness" "yes" \
  "$(blames "the harness" 1 PAGE_HEARD_BUTTON=0)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the pick guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) blamed the wrong end" >&2
exit 1
