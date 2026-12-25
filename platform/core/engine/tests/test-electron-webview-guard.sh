#!/usr/bin/env bash
# Tests which end the Electron <webview> guard blames and which results it
# passes.
#
# Runs the verdict block from `guard-electron-webview.sh` itself, not a copy,
# like the other guards' tests. Key case: a page that showed another's
# <webview> page is a failure even when everything else worked.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-electron-webview.sh"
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

# MEASURED is "<ready> <defined> <opened> <refused> <shown>".
echo "the claim — an app's <webview> shows its page, and no other page does"
expect "a page shown in its element alone is the pass" "pass" \
  "$(verdict "1 1 1 1 1")"
expect "no hello is a failure" "fail" "$(verdict "0 0 0 0 0")"
expect "and points at the socket's guard" "yes" \
  "$(says "0 0 0 0 0" "guard-electron-socket.sh")"
expect "a page with no <webview> is a failure" "fail" "$(verdict "1 0 0 0 0")"
expect "and names what defines it" "yes" "$(says "1 0 0 0 0" "defineWebview")"
expect "a page that never opened as asked is a failure" "fail" \
  "$(verdict "1 1 0 1 1")"
expect "and names the features" "yes" "$(says "1 1 0 1 1" "SetBlinkFeatures")"
expect "another page showing it is a failure" "fail" "$(verdict "1 1 1 0 1")"
expect "and names what asks whose it is" "yes" \
  "$(says "1 1 1 0 1" "webview_window")"
expect "a page its element never showed is a failure" "fail" \
  "$(verdict "1 1 1 1 0")"
expect "and names what attaches it" "yes" "$(says "1 1 1 1 0" "AttachToPage")"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

[ "$FAILED" -eq 0 ] && echo "all ok"
exit "$FAILED"
