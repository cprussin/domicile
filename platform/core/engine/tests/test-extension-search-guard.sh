#!/usr/bin/env bash
# Tests the verdict of `guard-extension-search.sh`, by running that block itself on
# readings the guard could take.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-extension-search.sh"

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

# The readings: installed shown refused moved kept opened.
verdict "a search refused in the app's window alone passes" "1 1 1 1 1 1" ""
verdict "no worker is the harness" "0 0 0 0 0 0" "This is the harness"
verdict "tabs never found fail" "1 0 0 0 0 0" "never found"
verdict "an app's window searched in fails" "1 1 0 1 0 1" "TOOK AN EXTENSION'S SEARCH"
verdict "a page never searched in fails the control" "1 1 1 0 1 1" "control failed"
verdict "an app that went anyway fails" "1 1 1 1 0 1" "LOST ITS WINDOW"
verdict "no new tab fails" "1 1 1 1 1 0" "no new tab"
verdict "no reading fails" "" "no measurement"

[ "$FAILED" -eq 0 ]
