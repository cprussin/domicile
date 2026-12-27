#!/usr/bin/env bash
# Tests the verdict of `guard-next-compositor-is-told.sh`, by running that block itself on
# readings the guard could take.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-next-compositor-is-told.sh"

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

# The readings: size density frames search, of the first compositor and the next.
verdict "a next compositor told it all passes" "1 1 1 1, 1 1 1 1" ""
verdict "a first compositor told less is the harness" "1 1 0 1, 1 1 0 1" "This is the harness"
verdict "one never told the size fails" "1 1 1 1, 0 1 1 1" "SIZE OR DENSITY"
verdict "one never told the density fails" "1 1 1 1, 1 0 1 1" "SIZE OR DENSITY"
verdict "one never told of synced frames fails" "1 1 1 1, 1 1 0 1" "SYNCS FRAMES"
verdict "one never asked for the files fails" "1 1 1 1, 1 1 1 0" "ASKED FOR THE FILES"
verdict "no reading is the harness" "" "This is the harness"

[ "$FAILED" -eq 0 ]
