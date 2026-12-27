#!/usr/bin/env bash
# Tests `guard-shadow-color-mix.sh`'s verdict, by running the
# guard's own verdict block, and that `test:engine` runs the guard.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-shadow-color-mix.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

BLOCK="$(awk '/^RIGHT=/,/^esac$/' "$GUARD")"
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

RIGHT_ONE="added=0.25,0.38 box=0.50,0.75 drop=0.50,0.75 kept=0.50,0.75 plain=0.50,0.75 text=0.50,0.75"
expect "every shadow from its own color is a pass" pass \
  "$(verdict "\"GUARD shadows $RIGHT_ONE\"")"
expect "a shadow from transparent is a failure that names the class" yes \
  "$(says "\"GUARD shadows ${RIGHT_ONE/box=0.50,0.75/box=0.00,0.50}\"" "InterpolableShadow")"
expect "a wrong plain shadow is the reading's fault" yes \
  "$(says "\"GUARD shadows ${RIGHT_ONE/plain=0.50/plain=0.00}\"" "the reading is wrong")"
expect "a shell that said nothing is a failure" yes \
  "$(says "" "the page stopped")"
expect "test:engine runs the guard, with no control" 2 \
  "$(grep -cx '  guard-shadow-color-mix' "$SCRIPTS/run-checks.sh")"

if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED case(s) wrong" >&2
  exit 1
fi
echo "all ok"
