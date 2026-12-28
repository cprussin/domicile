#!/usr/bin/env bash
# Tests the verdict of `guard-extension-calls.sh`: which readings pass and
# which end a failure blames. Also holds the fixture to its claims.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-extension-calls.sh"
FIXTURE="$SCRIPTS/guard-extension-calls-extension"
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

has() { # $1 file, $2 fixed string
  grep -qF -- "$2" "$1"
}

yes_if() { # a command; prints yes when it succeeds
  "$@" && echo yes || echo no
}

# MEASURED is "<ran> <done> <each wrong claim, or ->".
echo "the claims"
expect "every call answered as it should is the pass" "pass" \
  "$(verdict "1 1 -")"
for claim in "${CLAIMS[@]}"; do
  IFS='|' read -r name answer blame <<<"$claim"
  expect "a wrong $name blames its end" "yes" \
    "$(says "1 1 $name" "$name: $blame.")"
  expect "$name has an answer to wait for" "yes" "$(yes_if [ -n "$answer" ])"
  expect "the worker makes the call for $name" "yes" \
    "$(yes_if has "$FIXTURE/background.js" "claim(\"$name\"")"
done
expect "two wrong claims are both named" "yes" \
  "$(says "1 1 devtools-tab-id devtools-tab-id" "tab's id. devtools-tab-id:")"

echo
echo "the harness"
expect "a worker that never ran points at the install" "yes" \
  "$(says "0 0 devtools-tab-id" "compositor stand-in")"
expect "a worker that stopped partway is a failure" "fail" \
  "$(verdict "1 0 -")"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the extension-calls guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
