#!/usr/bin/env bash
# Tests the verdict of `guard-webview-reload-cache.sh`: which readings pass and
# which end a failure blames.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-webview-reload-cache.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

BLOCK="$(awk '/^FAILURE=""$/,/^fi$/' "$GUARD")"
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
verdict() { # $1 ASKED, $2 SAW_CALLED
  (
    ASKED="$1"
    SAW_CALLED="$2"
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

# Whether the failure message contains `$3`, i.e. blames the right end.
says() { # $1 ASKED, $2 SAW_CALLED, $3 what the sentence must contain
  case "$(
    ASKED="$1"
    SAW_CALLED="$2"
    eval "$BLOCK"
    echo "$FAILURE"
  )" in
  *"$3"*) echo yes ;;
  *) echo no ;;
  esac
}

# What the server was asked for in order, then whether the shell got as far as
# reloadIgnoringCache().
echo "the claim"
expect "the script fetched again is the pass" "pass" \
  "$(verdict "page script page page script-no-cache" 1)"
expect "a script the network's caches may answer is a failure" "fail" \
  "$(verdict "page script page page script" 1)"
expect "a script from the cache blames the reload's type" "yes" \
  "$(says "page script page page" 1 "as reload() does")"
expect "nothing loaded blames the method" "yes" \
  "$(says "page script page" 1 "no such method")"

echo
echo "the harness"
expect "a reload() that fetches the script too is a failure" "fail" \
  "$(verdict "page script page script page script-no-cache" 1)"
expect "a shell that never got there blames the harness" "yes" \
  "$(says "page script" 0 "harness")"
expect "a run that asked for nothing is a failure" "fail" "$(verdict "" 0)"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the webview-reload-cache guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
