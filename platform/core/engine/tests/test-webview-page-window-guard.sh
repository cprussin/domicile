#!/usr/bin/env bash
# Tests the verdict of `guard-webview-page-window.sh`: which readings pass and
# which end a failure blames.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-webview-page-window.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

CLAIMED="$(awk '/^CLAIMS=\($/,/^\)$/' "$GUARD")"
[ -n "$CLAIMED" ] || {
  echo "no CLAIMS in $GUARD — fix this test with it." >&2
  exit 1
}
eval "$CLAIMED"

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

# MEASURED is "<the shell ran> <it resized the window> <each wrong claim, or ->".
echo "the claims"
expect "every page told of its own window is the pass" "pass" \
  "$(verdict "1 1 -")"
for claim in "${CLAIMS[@]}"; do
  IFS='|' read -r name line blame <<<"$claim"
  expect "a wrong $name blames its end" "yes" \
    "$(says "1 1 $name" "$name: $blame.")"
  expect "$name has a line to wait for" "yes" \
    "$([ -n "$line" ] && echo yes || echo no)"
done
expect "two wrong claims are both named" "yes" \
  "$(says "1 1 page-box frame-box" "(patch 0490). frame-box:")"

echo
echo "the harness"
expect "a shell that never ran blames the harness" "yes" \
  "$(says "0 0 page-box" "This is the harness")"
expect "a window never resized is a failure" "fail" "$(verdict "1 0 -")"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the webview-page-window guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
