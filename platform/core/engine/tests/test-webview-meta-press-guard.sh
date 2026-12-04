#!/usr/bin/env bash
# Tests the verdict of `guard-webview-meta-press.sh`: which readings pass and
# which component a failure blames.
#
# Easy to get backward: in the positive run the page in the window getting the
# press is the failure; in the control, it is the pass.
#
# Runs the verdict block from the real guard, so moving it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-meta-press.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

# From `FAILURE=""` to the column-zero `fi` that ends the decision.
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

# Every reading at the positive run's passing value; each case overrides one.
run() { # $1 NEGATIVE, then NAME=value overrides; prints pass, or the failure
  (
    SAW_SHELL=1
    SAW_STRIP=1
    SAW_PAGE=1
    SAW_PRESS=1
    SAW_PLAIN_PRESS=0
    SAW_DRAG=1
    SAW_RELEASE=1
    SAW_GUEST=0
    NEGATIVE="$1"
    shift
    for override in "$@"; do
      eval "$override"
    done
    eval "$BLOCK"
    if [ -n "$PASSED" ]; then
      echo "pass"
    else
      echo "fail: $FAILURE"
    fi
  )
}

verdict() { # the args run takes
  case "$(run "$@")" in
  pass) echo pass ;;
  *) echo fail ;;
  esac
}

blames() { # $1 word, then the args run takes
  local word="$1"
  shift
  case "$(run "$@")" in
  "fail: "*"$word"*) echo yes ;;
  *) echo no ;;
  esac
}

echo "a run that never measured anything"
expect "a shell that never ran fails" "fail" "$(verdict 0 SAW_SHELL=0)"
expect "and fails the control too" "fail" "$(verdict 1 SAW_SHELL=0)"
expect "no press on the strip blames the harness" "yes" \
  "$(blames harness 0 SAW_STRIP=0)"
expect "an empty window blames the guest" "yes" \
  "$(blames guest 0 SAW_PAGE=0)"

echo
echo "the positive run: a Meta+drag over the window"
expect "everything arriving at the shell is the pass" "pass" "$(verdict 0)"
expect "a Meta press the shell never saw is the defect" "yes" \
  "$(blames DEFECT 0 SAW_PRESS=0 SAW_GUEST=1)"
expect "a Meta press the page saw too fails" "fail" "$(verdict 0 SAW_GUEST=1)"
expect "a lost drag fails" "fail" "$(verdict 0 SAW_DRAG=0)"
expect "a lost release blames the press's state" "yes" \
  "$(blames desk_press_ 0 SAW_RELEASE=0)"

echo
echo "the control: a plain drag over the window"
expect "the press landing in the page is the pass" "pass" \
  "$(verdict 1 SAW_PRESS=0 SAW_DRAG=0 SAW_RELEASE=0 SAW_GUEST=1)"
expect "a plain press at the shell instead blames IsDeskPress" "yes" \
  "$(blames IsDeskPress 1 SAW_PRESS=0 SAW_PLAIN_PRESS=1 SAW_GUEST=1)"
expect "a press that reached no page fails" "fail" \
  "$(verdict 1 SAW_PRESS=0 SAW_GUEST=0)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the guard's verdict follows its readings"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
