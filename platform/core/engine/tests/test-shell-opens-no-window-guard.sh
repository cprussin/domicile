#!/usr/bin/env bash
# Which end the shell's window guard blames, and which run it calls a pass.
#
# The unit is the verdict block in `guard-shell-opens-no-window.sh`, run out of
# the real script rather than copied, so a rewrite that moves it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-shell-opens-no-window.sh"
BLOCK="$(awk '/^FAILURE=""$/,/^fi$/' "$GUARD")"
[ -n "$BLOCK" ] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
# A passing run with one reading changed: `$2`, then what the verdict must name.
expect() {
  local got
  got="$(
    # The block reads these.
    # shellcheck disable=SC2034
    STARTS=1 PRESSED="page frame " REFUSED=2 PAGES=1
    eval "$2"
    eval "$BLOCK"
    echo "${FAILURE:-pass}"
  )"
  case "$got" in
  *"$3"*) printf '  ok    %s\n' "$1" ;;
  *)
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$3" "$got"
    FAILED=$((FAILED + 1))
    ;;
  esac
}

expect "both presses refused is the pass" ":" "pass"
expect "a frame's link stopped before it asked" "REFUSED=1" "pass"
expect "a shell that never ran" "STARTS=0" "harness"
expect "a second shell" "STARTS=2" "OpenURLFromTab"
expect "a second shell before the frame is pressed" \
  "STARTS=2 PRESSED='page '" "OpenURLFromTab"
expect "a press that missed the frame" "PRESSED='page '" "shows nothing"
expect "an empty window" "PAGES=2" "opened a window"
expect "an engine that lists no pages" "PAGES=" "[] pages"
expect "a press that asked for nothing" "REFUSED=0" "nothing was refused"

[ "$FAILED" -eq 0 ] || {
  echo "$FAILED case(s) blamed the wrong end" >&2
  exit 1
}
echo "the shell's window guard names the right end in every case"
