#!/usr/bin/env bash
# Tests the verdict of `guard-webview-sound.sh`: which readings pass and
# which component a failure blames.
#
# The checks are in the order the shell takes the page through them, so each
# only means something once the one before it held.
#
# Runs the verdict block from the real guard, so moving it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-webview-sound.sh"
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

# Runs the block with every reading at its passing value; each case overrides
# one. Prints "pass", "fail" or "neither", then the failure on the next line.
judge() { # $1 NEGATIVE, then NAME=value overrides
  (
    SAW_SHELL=1
    SAW_PAGE=1
    SAW_TONE=1
    SAW_PLAYING=1
    SAW_MUTED=1
    SAW_RELOADED=1
    SAW_KEPT=1
    SAW_HEARD=1
    SAW_QUIET=1
    SAW_ANY=1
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
    echo "$FAILURE"
  )
}

verdict() { judge "$@" | head -1; }

blames() { # $1 word, then the args judge takes
  local word="$1"
  shift
  case "$(judge "$@" | tail -n +2)" in
  *"$word"*) echo yes ;;
  *) echo no ;;
  esac
}

# The control's page is quiet, so nothing is heard.
control() {
  verdict 1 SAW_TONE=0 SAW_PLAYING=0 SAW_MUTED=0 SAW_RELOADED=0 SAW_KEPT=0 \
    SAW_HEARD=0 SAW_QUIET=0 SAW_ANY=0 "$@"
}

echo "a run that never got as far as measuring anything"
expect "a shell that never ran blames the harness" "yes" \
  "$(blames "harness" 0 SAW_SHELL=0)"
expect "an empty window names the guest" "yes" \
  "$(blames "the guest" 0 SAW_PAGE=0)"
expect "an empty window is the control's failure too" "fail" \
  "$(control SAW_PAGE=0)"

echo
echo "the positive run -- the page plays, and its site is muted and heard"
expect "each step heard is the pass" "pass" "$(verdict 0)"
expect "a tone that never ran blames the harness" "yes" \
  "$(blames "harness" 0 SAW_TONE=0 SAW_PLAYING=0)"
expect "a tone the shell never heard blames OnAudioStateChanged" "yes" \
  "$(blames "OnAudioStateChanged" 0 SAW_PLAYING=0)"
expect "a site not muted blames SetSiteMuted" "yes" \
  "$(blames "SetSiteMuted" 0 SAW_MUTED=0)"
expect "a reload that never came says so" "yes" \
  "$(blames "loaded again" 0 SAW_RELOADED=0 SAW_KEPT=0)"
expect "a reloaded page heard blames ApplySiteMuted" "yes" \
  "$(blames "ApplySiteMuted" 0 SAW_KEPT=0)"
expect "a site left muted is a failure" "yes" \
  "$(blames "STAYED MUTED" 0 SAW_HEARD=0)"
expect "a page that went quiet and still plays is a failure" "yes" \
  "$(blames "still thinks" 0 SAW_QUIET=0)"

echo
echo "the control run -- a quiet page"
expect "hearing nothing is the pass" "pass" "$(control)"
expect "any report is the control's failure" "fail" "$(control SAW_ANY=1)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the sound guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) blamed the wrong end" >&2
exit 1
