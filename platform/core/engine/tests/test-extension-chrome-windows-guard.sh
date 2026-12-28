#!/usr/bin/env bash
# Tests the verdict of `guard-extension-chrome-windows.sh`: which readings pass and
# which end a failure blames.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-extension-chrome-windows.sh"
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

# MEASURED is "<both asked for> <both ran> <the offscreen document's window
# listed> <the uninstall page's window listed> <the site's frame opened its own
# page, or "opened" when it opened the extension's private one>".
echo "the claim"
expect "all five is the pass" "pass" "$(verdict "1 1 1 1 1")"
expect "two pages in no window blame Navigate" "yes" \
  "$(says "1 1 0 0 1" "Navigate made")"
expect "the offscreen document's alone blames its delegate" "yes" \
  "$(says "1 1 0 1 1" "CreateTab")"
expect "the uninstall page's alone blames Navigate" "yes" \
  "$(says "1 1 1 0 1" "no browser")"
expect "a listed page that never ran is a failure" "fail" \
  "$(verdict "1 0 1 1 1")"
expect "the extension's private page opened by a site blames the initiator" \
  "yes" "$(says "1 1 1 1 opened" "initiator")"
expect "a frame that opened nothing is a failure" "fail" \
  "$(verdict "1 1 1 1 0")"

echo
echo "the harness"
expect "a fixture that asked for nothing blames the harness" "yes" \
  "$(says "0 0 0 0 0" "harness")"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the Chrome windows guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
