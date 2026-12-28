#!/usr/bin/env bash
# Tests the verdict of `guard-extension-notification.sh`: which readings pass and
# which end a failure blames.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-extension-notification.sh"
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

# Prints pass, fail or neither. Sentences are not compared, since they change.
verdict() { # $1 MEASURED
  (
    MEASURED="$1"
    eval "$BLOCK"
    if [ -n "$PASSED" ]; then
      echo "pass"
    elif [ -n "$FAILURE" ]; then
      echo "fail"
    else
      echo "neither"
    fi
  )
}

# Whether the failure message contains `$2`, i.e. blames the right end.
says() { # $1 MEASURED, $2 what the sentence must contain
  case "$(
    MEASURED="$1"
    eval "$BLOCK"
    echo "$FAILURE"
  )" in
  *"$2"*) echo yes ;;
  *) echo no ;;
  esac
}

# MEASURED is "<the fixture notified> <the application named>".
echo "the claim"
expect "the extension's name is the pass" "pass" "$(verdict "1 extension")"
expect "another blames the patch" "yes" "$(says "1 other" "patch 0482")"

echo
echo "the harness"
expect "a fixture that never notified blames the harness" "yes" \
  "$(says "0 silent" "harness")"
expect "a notification nobody heard blames the harness" "yes" \
  "$(says "1 silent" "harness")"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

echo
echo "the fixture"
FIXTURE="$SCRIPTS/guard-extension-notification-extension"
SUMMARY="$(sed -n 's/^SUMMARY="\(.*\)"$/\1/p' "$GUARD")"
expect "it titles its notification as the guard waits for" "yes" \
  "$(grep -qF "title: \"$SUMMARY\"" "$FIXTURE/background.js" && echo yes || echo no)"
expect "its name is where the guard reads it" "yes" \
  "$([ -n "$(sed -n 's/^ *"name": "\(.*\)",$/\1/p' "$FIXTURE/manifest.json")" ] && echo yes || echo no)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the extension-notification guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
