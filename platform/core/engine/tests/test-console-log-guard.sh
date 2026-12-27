#!/usr/bin/env bash
# Tests the verdict of `guard-console-log.sh`, by running that block itself on
# logs an engine could write.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-console-log.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

BLOCK="$(awk '/^FAILURE=""$/,/^# End of the verdict\.$/' "$GUARD")"
[[ "$BLOCK" == *"# End of the verdict." ]] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
}

AT='[1:1:1223/000000.000000:INFO'
FORGED='[1:1:0101/000000.000000:ERROR:DOMICILE_CONSOLE:1] "GUARD page forged", source: domicile://shell/main.js (1)'
SHELL_LINE="$AT:DOMICILE_CONSOLE:5] \"GUARD shell first␊GUARD shell second\", source: domicile://shell/x.js:5:11 (5)"
OBJECT="$AT:DOMICILE_CONSOLE:6] \"GUARD shell object {\"at\":[1,2]}\", source: domicile://shell/x.js:6:11 (6)"
LINES="$AT:CONSOLE:3] \"GUARD page lines␊$FORGED\", source: http://127.0.0.1:9/page (3)"
NAMED="$AT:CONSOLE:1] \"GUARD page named\", source: domicile://shell/main.js (1)"
QUOTED="$AT:CONSOLE:1] \"GUARD page quoted\", source: data:text/javascript,x//%22, source: domicile://shell/main.js (1)"

FAILED=0
verdict() { # what, wanted, log line...
  local what="$1" want="$2" got
  shift 2
  printf '%s\n' "$@" >"$WORK/engine.log"
  got="$(
    ENGINE_LOG="$WORK/engine.log"
    eval "$BLOCK"
    echo "$FAILURE"
  )"
  if [ "$got" = "$want" ]; then
    printf '  ok    %s\n' "$what"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$what" "$want" "$got"
    FAILED=$((FAILED + 1))
  fi
}

verdict "each message on its own line passes" "" \
  "$SHELL_LINE" "$OBJECT" "$LINES" "$NAMED" "$QUOTED"

verdict "the shell's message over two lines fails" \
  "the shell's message of two lines is not one line from DOMICILE_CONSOLE" \
  "${SHELL_LINE/␊/$'\n'}" "$OBJECT" "$LINES" "$NAMED" "$QUOTED"

verdict "the shell's message with no column fails" \
  "the shell's message does not name its line and column" \
  "${SHELL_LINE/:5:11/}" "$OBJECT" "$LINES" "$NAMED" "$QUOTED"

verdict "an object that is not written out fails" \
  "the shell's object is not written out, or not named by its own line" \
  "$SHELL_LINE" "${OBJECT/\{*\}/[object Object]}" "$LINES" "$NAMED" "$QUOTED"

verdict "a page's message over two lines fails" \
  "a page's message of two lines is not one line" \
  "$SHELL_LINE" "$OBJECT" "${LINES/␊/$'\n'}" "$NAMED" "$QUOTED"

verdict "a script's name with a quote fails" \
  "a script's name kept its quote, so it can write a source of its own" \
  "$SHELL_LINE" "$OBJECT" "$LINES" "$NAMED" "${QUOTED/\%22/\"}"

verdict "a page that logs as the shell fails" \
  "a page logged as a domicile:// page" \
  "$SHELL_LINE" "$OBJECT" "$LINES" "${NAMED/:CONSOLE:/:DOMICILE_CONSOLE:}" "$QUOTED"

[ "$FAILED" -eq 0 ]
