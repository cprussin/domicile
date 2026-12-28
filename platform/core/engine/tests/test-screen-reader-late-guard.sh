#!/usr/bin/env bash
# Tests the verdict of `guard-screen-reader-late.sh`, by running that block
# itself on readings the guard could take.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-screen-reader-late.sh"

BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
[[ "$BLOCK" == *esac ]] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
verdict() { # what, off, on, words of the failure, or "" for a pass
  local got
  got="$(
    OFF="$2" ON="$3"
    eval "$BLOCK"
    if [ -n "$PASSED" ]; then echo passed; else echo "$FAILURE"; fi
  )"
  if [ "$got" = "${4:-passed}" ] || [[ -n "$4" && "$got" == *"$4"* ]]; then
    printf '  ok    %s\n' "$1"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "${4:-passed}" "$got"
    FAILED=$((FAILED + 1))
  fi
}

verdict "a desk that joins passes" 0 1 ""
verdict "a desk that never joins fails" 0 0 "HEARS NOTHING"
verdict "one there from the start is the harness" 1 1 "This is the harness"
verdict "a registry that never answers is the harness" "" "" "This is the harness"

[ "$FAILED" -eq 0 ]
