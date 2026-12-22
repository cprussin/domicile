#!/usr/bin/env bash
# Tests the verdict of `guard-extension-electron-window.sh`: which readings pass
# and which end a failure blames. Also holds the fixture to what the guard
# reads.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-extension-electron-window.sh"
FIXTURE="$SCRIPTS/guard-extension-electron-window-extension"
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

has() { # $1 file, $2 fixed string
  grep -qF -- "$2" "$1"
}

yes_if() { # a command; prints yes when it succeeds
  "$@" && echo yes || echo no
}

# MEASURED is "<ran> <opened> <control> <no-tab> <no-request> <no-target>
# <no-script>".
echo "the claim"
expect "an app's window the extension sees nothing of is the pass" "pass" \
  "$(verdict "1 1 1 1 1 1 1")"
expect "one it lists as a tab is a failure" "fail" "$(verdict "1 1 1 0 0 0 0")"
expect "and blames the tab helpers" "yes" \
  "$(says "1 1 1 0 0 0 0" "AttachElectronTabHelpers")"
expect "one whose requests it hears is a failure" "fail" \
  "$(verdict "1 1 1 1 0 1 1")"
expect "and blames the proxy" "yes" \
  "$(says "1 1 1 1 0 1 1" "IsHiddenFromExtensions")"
expect "one it lists as a target is a failure" "fail" \
  "$(verdict "1 1 1 1 1 0 1")"
expect "and blames the debugger's checks" "yes" \
  "$(says "1 1 1 1 1 0 1" "chrome.debugger")"
expect "one its content script runs in is a failure" "fail" \
  "$(verdict "1 1 1 1 1 1 0")"
expect "and names the partition" "yes" "$(says "1 1 1 1 1 1 0" "partition")"

echo
echo "the harness"
expect "a worker that never ran is a failure" "fail" "$(verdict "0 0 0 1 1 1 1")"
expect "and points at the install" "yes" \
  "$(says "0 0 0 1 1 1 1" "compositor stand-in")"
expect "an app window that never loaded is a failure" "fail" \
  "$(verdict "1 0 0 1 1 1 1")"
expect "an extension that sees no <webview> either is a failure" "fail" \
  "$(verdict "1 1 0 1 1 1 1")"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

echo
echo "the fixture"
for how in tab request script target; do
  expect "the worker says each \`$how\` the guard reads" "yes" \
    "$({ has "$FIXTURE/background.js" "sayEach(\"$how\"" ||
      grep -qFx "            \"$how\"," "$FIXTURE/background.js"; } &&
      has "$GUARD" "GUARD $how as=browser" && echo yes || echo no)"
done
expect "the content script leaves what the page's title says" "yes" \
  "$(has "$FIXTURE/content.js" 'dataset.guard = "script"' &&
    has "$GUARD" 'document.documentElement.dataset.guard' &&
    has "$GUARD" 'app page: done|script' && echo yes || echo no)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the extension-electron-window guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
