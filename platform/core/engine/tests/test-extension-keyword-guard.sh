#!/usr/bin/env bash
# Tests the verdict of `guard-extension-keyword.sh`: which readings pass and
# which component a failure blames.
#
# Runs the verdict block from the real guard, and checks that the fixture makes
# the calls the guard reads and logs the lines it looks for.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-extension-keyword.sh"
MODULE="$SCRIPTS/guard-extension-keyword.js"
FIXTURE="$SCRIPTS/guard-extension-keyword-extension"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
[ -n "$BLOCK" ] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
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

# Whether the failure message contains `$2`, i.e. blames the right component.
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

# Fails when reading $1 is 0 and blames $2.
blames() { # $1 what, $2 MEASURED, $3 what the sentence must contain
  expect "$1 is a failure" "fail" "$(verdict "$2")"
  expect "and blames $3" "yes" "$(says "$2" "$3")"
}

# MEASURED is "<installed> <shown> <listed> <heard> <suggested> <slow> <entered>
# <acted> <left> <nobody>", each 0 or 1, as the guard's header names them.
echo "the verdict"
expect "a line typed, taken and left is the pass" "pass" \
  "$(verdict "1 1 1 1 1 1 1 1 1 1")"
blames "a fixture never installed" "0 0 0 0 0 0 0 0 0 0" "installer"
blames "a page never shown" "1 0 0 0 0 0 0 0 0 0" "open_url"
blames "an engine without keywords" "1 1 0 0 0 0 0 0 0 0" "extensionKeywords()"
blames "an extension never told" "1 1 1 0 0 0 0 0 0 0" "onInputStarted"
blames "suggestions lost" "1 1 1 1 0 1 1 1 1 1" "OnOmniboxSuggestionsReady"
blames "a text left waiting" "1 1 1 1 1 0 1 1 1 1" "left waiting"
blames "an Enter lost" "1 1 1 1 1 1 0 0 0 1" "Enter never reached"
blames "a page out of reach" "1 1 1 1 1 1 1 0 1 1" "activeTab"
blames "an extension never left" "1 1 1 1 1 1 1 1 0 1" "onInputCancelled"
blames "an answer from nobody" "1 1 1 1 1 1 1 1 1 0" "control"
expect "an empty measurement is a failure" "fail" "$(verdict "")"

echo
echo "the fixture"
has() { # $1 what, $2 fixed string, $3 file
  expect "$1" "yes" "$(grep -qF -- "$2" "$3" && echo yes || echo no)"
}
WORKER="$FIXTURE/background.js"
has "never answers the text the shell calls slow" 'text !== "slow"' "$WORKER"
has "and the shell types it" '(id, "slow")' "$MODULE"
has "is named as the shell looks for it" \
  '"name": "Domicile keyword guard"' "$FIXTURE/manifest.json"
has "and the shell looks for that name" \
  'FIXTURE = "Domicile keyword guard"' "$MODULE"
has "and has the keyword the guard reads" '"keyword": "dk"' \
  "$FIXTURE/manifest.json"
for event in started cancelled "changed " "entered "; do
  has "logs $event" "heard $event" "$WORKER"
done

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the extension-keyword guard's verdict names the right end in every case"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
