#!/usr/bin/env bash
# Tests how `guard-extension-listed.sh` reads the engine's log and which results
# it passes, and that its stand-in compositor lists the extension only once
# told.
#
# Runs the guard's own reading and verdict blocks, not copies. Key cases:
#
#   - Off in both profiles before the list and on in both after passes.
#   - Still off after the list fails, and names the switch.
#   - On before the list fails: the list turned nothing on.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SCRIPTS="$ROOT/platform/core/engine/scripts"
GUARD="$SCRIPTS/guard-extension-listed.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

READING="$(awk '/^READ="\$\(awk/,/"\$ENGINE_LOG" 2>\/dev\/null\)"$/' "$GUARD")"
BLOCK="$(awk '/^FAILURE=""$/,/^esac$/' "$GUARD")"
[ -n "$READING" ] && [ -n "$BLOCK" ] || {
  echo "no reading or verdict block in $GUARD — its markers moved. Fix this test with it." >&2
  exit 1
}

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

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

reads() { # $1 how many lines came before the list, or "", then the lines
  local listed_at="$1"
  shift
  for line in "$@"; do
    printf '[1:1:INFO:CONSOLE(7)] "GUARD %s", source: http://127.0.0.1:9/page (7)\n' "$line"
  done >"$WORK/engine.log"
  (
    ENGINE_LOG="$WORK/engine.log"
    LISTED_AT="$listed_at"
    eval "$READING"
    echo "$READ"
  )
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

echo "the reading"
SET_UP=("shell-loaded" "profile=default" "profile=work")
OFF=("extension=none at=127.0.0.1" "extension=none at=localhost")
ON=("extension=first at=127.0.0.1" "extension=first at=localhost")
expect "off before the list, on after it" "1 11 00 11" \
  "$(reads 5 "${SET_UP[@]}" "${OFF[@]}" "${ON[@]}")"
expect "on before the list" "1 11 11 00" \
  "$(reads 7 "${SET_UP[@]}" "${OFF[@]}" "${ON[@]}")"
expect "never listed, so all of it is from before" "1 11 11 00" \
  "$(reads "" "${SET_UP[@]}" "${OFF[@]}" "${ON[@]}")"
expect "on in one profile" "1 11 00 10" \
  "$(reads 5 "${SET_UP[@]}" "${OFF[@]}" "${ON[0]}")"
expect "no shell" "0 00 00 00" "$(reads "")"

echo
echo "the verdict"
expect "off and then on passes" "pass" "$(verdict "1 11 00 11 1 1")"
expect "still off fails" "fail" "$(verdict "1 11 00 00 1 1")"
expect "and names the switch" "yes" \
  "$(says "1 11 00 00 1 1" "StartingSwitch")"
expect "off in one profile fails" "fail" "$(verdict "1 11 00 10 1 1")"
expect "and says which way" "yes" "$(says "1 11 00 01 1 1" "ONE PROFILE")"
expect "on before the list fails" "fail" "$(verdict "1 11 11 11 1 1")"
expect "and says the list turned nothing on" "yes" \
  "$(says "1 11 01 11 1 1" "turned nothing on")"
expect "a list never sent blames no switch" "yes" \
  "$(says "1 11 00 00 1 0" "never sent")"
expect "a refused load says so" "yes" \
  "$(says "1 11 00 00 0 1" "did not load the extension")"
expect "no shell fails" "fail" "$(verdict "0 00 00 00 0 0")"
expect "windows in one profile fail" "yes" \
  "$(says "1 10 00 11 1 1" "window in each profile")"
expect "an empty measurement fails" "fail" "$(verdict "")"

echo
echo "the stand-in compositor"
python3 - "$SCRIPTS/guard-extension-installer-compositor.py" "$WORK" <<'PY'
import json, os, socket, subprocess, sys

stand_in, work = sys.argv[1:]
path = os.path.join(work, "control")
edited = os.path.join(work, "edited")
serving = subprocess.Popen(
    [sys.executable, stand_in, "--socket", path, "--list-once", edited, "/fixture"],
    stdout=subprocess.PIPE,
    text=True,
)
try:
    assert "listening on" in serving.stdout.readline()
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(path)
    connection.sendall(b'{"type": "hello"}\n')
    lines = connection.makefile()

    def next_list():
        while True:
            message = json.loads(lines.readline())
            if message["type"] == "extensions":
                return message["unpacked"]

    assert next_list() == []
    connection.settimeout(0.5)
    try:
        assert not connection.recv(1), "it listed the extension before it was told"
    except TimeoutError:
        pass
    connection.settimeout(10)
    lines = connection.makefile()
    open(edited, "w").close()
    assert next_list() == ["/fixture"]
finally:
    serving.kill()
PY
expect "lists the extension only once the file exists" "0" "$?"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the extension-listed guard reads its log and blames the right end"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
