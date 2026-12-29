#!/usr/bin/env bash
# Tests which results `guard-extension-popup-escape.sh` passes, and which end it
# blames for the rest. Runs the guard's own verdict block, not a copy.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-extension-popup-escape.sh"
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

# MEASURED is "<mode> <focused> <opened> <closed> <used> <hung>" and the Escapes
# the shell heard after each of the four steps.
echo "the claim — an extension's popup"
expect "only the unused and the unanswered Escape is the pass" "pass" \
  "$(verdict "popup 1 1 1 1 1 0 0 1 2")"
expect "an engine that passes on none is a failure" "yes" \
  "$(says "popup 1 1 1 1 1 0 0 0 0" "NEVER HEARD AN ESCAPE")"
expect "a hung popup that keeps the key is a failure" "yes" \
  "$(says "popup 1 1 1 1 1 0 0 1 1" "WebViewGuest::WatchEscape")"
expect "the list's Escape reaching the shell is a failure" "yes" \
  "$(says "popup 1 1 1 1 1 1 1 2 3" "HEARD AN ESCAPE THE PAGE USED")"
expect "and so is the page's own" "yes" \
  "$(says "popup 1 1 1 1 1 0 1 2 3" "HEARD AN ESCAPE THE PAGE USED")"
expect "a list that never opened measures nothing" "yes" \
  "$(says "popup 1 0 0 1 1 1 1 2 3" "the list never opened")"
expect "a popup without the keyboard measures nothing" "yes" \
  "$(says "popup 0 0 0 0 0 0 0 0 0" "never took the keyboard")"

echo
echo "the control — a tab"
expect "no Escape is the control's pass" "pass" \
  "$(verdict "tab 1 1 1 1 1 0 0 0 0")"
expect "one passed on is a failure" "yes" \
  "$(says "tab 1 1 1 1 1 0 0 1 2" "A TAB'S ESCAPE")"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the popup Escape guard blames the right end"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
