#!/usr/bin/env bash
# Tests which results `guard-closing-download.sh` passes, and which end it
# blames for the rest. Runs the guard's own verdict block, not a copy.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-closing-download.sh"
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

# MEASURED is "<mode> <shell> <asked> <waited> <saved> <closed> <late closed>
# <asked the desktop>".
echo "the claim — the question was answered"
expect "the window waited and the file was saved is the pass" "pass" \
  "$(verdict "saved 1 1 1 1 1 1 1")"
expect "a window that closed under the question is a failure" "fail" \
  "$(verdict "saved 1 1 0 0 1 1 0")"
expect "and names CloseContents" "yes" \
  "$(says "saved 1 1 0 0 1 1 0" "WebViewGuest::CloseContents")"
expect "no file is a failure" "fail" \
  "$(verdict "saved 1 1 1 0 1 1 1")"
expect "and names DownloadPathChosen" "yes" \
  "$(says "saved 1 1 1 0 1 1 1" "DownloadPathChosen")"
expect "a window that stays is a failure" "fail" \
  "$(verdict "saved 1 1 1 1 0 0 0")"
expect "and names DownloadAnswered" "yes" \
  "$(says "saved 1 1 1 1 0 0 0" "DownloadAnswered")"
expect "a second window that stays is a failure" "fail" \
  "$(verdict "saved 1 1 1 1 1 0 0")"
expect "and says which" "yes" \
  "$(says "saved 1 1 1 1 1 0 0" "second window never closed")"
expect "a late file that asked nobody is a failure" "fail" \
  "$(verdict "saved 1 1 1 1 1 1 0")"
expect "and names the patch" "yes" \
  "$(says "saved 1 1 1 1 1 1 0" "patch 0484")"
expect "a download that never asked is a failure" "fail" \
  "$(verdict "saved 1 0 0 0 1 1 0")"
expect "a shell that never ran is a failure" "fail" \
  "$(verdict "saved 0 0 0 0 0 0 0")"
expect "and says so" "yes" \
  "$(says "saved 0 0 0 0 0 0 0" "the shell page never ran")"

echo
echo "the control — the question was canceled"
expect "a closed window and no file is the control's pass" "pass" \
  "$(verdict "canceled 1 1 1 0 1 1 1")"
expect "a saved file is the control's failure" "fail" \
  "$(verdict "canceled 1 1 1 1 1 1 1")"
expect "and says so" "yes" \
  "$(says "canceled 1 1 1 1 1 1 1" "THE CONTROL SAVED A FILE")"
expect "a window that stays is the control's failure" "fail" \
  "$(verdict "canceled 1 1 1 0 0 0 0")"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the closing-download guard blames the right end"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
