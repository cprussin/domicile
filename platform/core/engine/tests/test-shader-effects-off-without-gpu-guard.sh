#!/usr/bin/env bash
# Tests `guard-shader-effects-off-without-gpu.sh`'s verdict, by running the
# guard's own verdict block, and that `test:engine` runs the guard.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-shader-effects-off-without-gpu.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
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

# The failure for what the shell said, or "pass".
verdict() { # $1 what the shell said
  (
    # shellcheck disable=SC2034 # read by the eval below
    SAID="$1"
    eval "$BLOCK"
    echo "${FAILURE:-pass}"
  )
}

# Whether that failure contains `$2`.
says() { # $1 what the shell said, $2 text
  case "$(verdict "$1")" in
  *"$2"*) echo yes ;;
  *) echo no ;;
  esac
}

expect "a refusal that names the GPU is a pass" pass \
  "$(verdict '"GUARD effect refused OperationError: Failed to execute '\''registerShaderEffect'\'' on '\''DomicileHost'\'': this desktop draws without a GPU, which draws no shader effects"')"
expect "a registered effect is a failure that names the check" yes \
  "$(says '"GUARD effect registered"' "IsGpuCompositingDisabled")"
expect "another refusal is a failure that quotes it" yes \
  "$(says '"GUARD effect refused OperationError: error: 1"' "error: 1")"
expect "a shell that said nothing is a failure" yes \
  "$(says "" "never ran")"
expect "test:engine runs the guard, with no control" 2 \
  "$(grep -cx '  guard-shader-effects-off-without-gpu' "$SCRIPTS/run-checks.sh")"

if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED case(s) wrong" >&2
  exit 1
fi
echo "all ok"
