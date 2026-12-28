#!/usr/bin/env bash
# Which end the shell frames guard blames, and which run it calls a pass.
#
# The unit is the verdict block in `guard-shell-frames.sh`, run out of the real
# script rather than copied, so a rewrite that moves it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-shell-frames.sh"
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
    STARTS=1 EMPTY="apart 0" SRCDOC="apart 1" BLOB="apart 1" FILE="apart 1" \
      EMPTIED="apart 0" PAGE="apart 0" ASKED=0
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

expect "every frame apart is the pass" ":" "pass"
expect "a shell that never ran" "STARTS=0" "harness"
expect "a second shell in a frame" "STARTS=2" "DomicileShell::Install"
expect "the desktop asked for in a frame" "ASKED=1" "DomicileShell::Install"
expect "an empty frame reached" "EMPTY='reached 0'" "CreateChildFrame"
expect "a srcdoc frame reached" "SRCDOC='reached 1'" "a srcdoc frame"
expect "a srcdoc frame showing an error" "SRCDOC='apart 0'" "a srcdoc frame"
expect "a blob: frame reached" "BLOB='reached 1'" "a blob: frame"
expect "the shell's file reached" "FILE='reached 1'" "own SVG"
expect "the shell's file refused" "FILE='apart 0'" "own SVG"
expect "the shell's page reached" "PAGE='reached 0'" "own page"
expect "the shell's page never loaded" "PAGE=" "never loaded"
expect "a frame emptied again reached" "EMPTIED='reached 0'" "sent to about:blank"

[ "$FAILED" -eq 0 ] || {
  echo "$FAILED case(s) blamed the wrong end" >&2
  exit 1
}
echo "the shell frames guard's verdict names the right end in every case"
