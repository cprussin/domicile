#!/usr/bin/env bash
# Tests the verdict of `guard-wake-lock-server-restart.sh`, by running that block itself on
# readings the guard could take.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-wake-lock-server-restart.sh"

BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
[[ "$BLOCK" == *esac ]] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
verdict() { # what, readings, words of the failure, or "" for a pass
  local got
  got="$(
    MEASURED="$2"
    eval "$BLOCK"
    if [ -n "$PASSED" ]; then echo passed; else echo "$FAILURE"; fi
  )"
  if [ "$got" = "${3:-passed}" ] || [[ -n "$3" && "$got" == *"$3"* ]]; then
    printf '  ok    %s\n' "$1"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "${3:-passed}" "$got"
    FAILED=$((FAILED + 1))
  fi
}

# The readings: held kept renewed let_go.
verdict "a lock the next service takes and lets go passes" "1 1 1 1" ""
verdict "a lock the first service never held is the harness" "0 0 0 0" "This is the harness"
verdict "one asked for again fails the control" "1 0 1 1" "control failed"
verdict "one the next service never hears of fails" "1 1 0 0" "NEVER ASKED"
verdict "one released by another cookie fails" "1 1 1 0" "ITS OWN COOKIE"
verdict "no reading fails" "" "no measurement"

[ "$FAILED" -eq 0 ]
