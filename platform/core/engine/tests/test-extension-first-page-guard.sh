#!/usr/bin/env bash
# Tests the verdict of `guard-extension-first-page.sh`: which readings pass and
# which end a failure blames.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-extension-first-page.sh"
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

# MEASURED is "<first start> <second start>", each whether its page loaded and
# whether the fixture ran in it.
echo "the claims"
expect "both first pages running it is the pass" "pass" "$(verdict "11 11")"
expect "missing as it installs blames the install's wait" "yes" \
  "$(says "10 11" "ReconcileConfigExtensions")"
expect "missing both times blames the same" "yes" \
  "$(says "10 10" "ReconcileConfigExtensions")"
expect "missing once installed blames the listener" "yes" \
  "$(says "11 10" "UserScriptListener")"

echo
echo "the harness"
for never in "00 11" "11 00" "00 00"; do
  expect "a page that never loaded ($never) blames the wait" "yes" \
    "$(says "$never" "RunWaiting")"
done
expect "an empty measurement is a failure" "fail" "$(verdict "")"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the extension-first-page guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
