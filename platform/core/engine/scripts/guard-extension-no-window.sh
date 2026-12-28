#!/usr/bin/env bash
# Guard: an extension opens its pages with no browser window open, one claim a
# line: a tab, a popup window and its options page.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-no-window.sh /build/chromium/src
#
# Runs headless; nothing here is measured in pixels.
#
# WHY THIS EXISTS. The calls went through the desk's active tab, which was the
# only way to the shell once. With none open they failed, so a click on Privacy
# Badger's Options, or the page an extension opens when it is installed, did
# nothing.
#
# The guard opens a browser window, so the shell is up. The fixture's worker
# closes it, and each window it opens, before its next call. The compositor
# stand-in names the fixture as `unpacked`.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"
# shellcheck source=platform/core/engine/scripts/lib-last-words.sh
. "$SCRIPTS/lib-last-words.sh"
# shellcheck source=platform/core/engine/scripts/lib-ports.sh
. "$SCRIPTS/lib-ports.sh"
# shellcheck source=platform/core/engine/scripts/lib-profile.sh
. "$SCRIPTS/lib-profile.sh"
# shellcheck source=platform/core/engine/scripts/lib-broker.sh
. "$SCRIPTS/lib-broker.sh"

# <claim>|<the line that shows it, up to its address>|<what to blame without it>
CLAIMS=(
  "tab|tab opened chrome-extension://|OpenTab in domicile_desk_functions.cc"
  "popup|popup opened chrome-extension://|DeskWindowsCreateFunction"
  "options|options opened chrome-extension://|DeskRuntimeOpenOptionsPageFunction"
)

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-extension-no-window: no path to chromium/src was given"
  exit 1
fi

EXTENSION="$SCRIPTS/guard-extension-no-window-extension"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-no-window-broker}"
CONTROL="${CONTROL:-/tmp/domicile-extension-no-window-control}"
COMMAND="${COMMAND:-/tmp/domicile-extension-no-window-command}"
PROFILE="${PROFILE:-/tmp/domicile-extension-no-window-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-no-window-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-no-window-socket.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -f "$COMMAND"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-extension-no-window: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-no-window: no python3, and the compositor stand-in is one"
  exit 77
}

fresh_broker
rm -f "$CONTROL" "$COMMAND"
rm -rf "$PROFILE"
mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The compositor's end, naming the fixture.
rm -f "$SOCKET_LOG"
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$EXTENSION" >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-no-window: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 2. The engine.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-extension-create-tab.js" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 3. The first browser window, as `domicile open` opens one, once the fixture
#    listens. The rest is the fixture's.
TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" '"GUARD listening"' "$ENGINE_LOG"
python3 - "$COMMAND" <<'PY' >&2
import json, socket, sys

try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(15)
    connection.connect(sys.argv[1])
    request = {"type": "open_url", "version": 1, "url": "about:blank"}
    connection.sendall((json.dumps(request) + "\n").encode())
    print("open_url answered:", connection.makefile().readline().strip())
except OSError as failure:
    print("open_url had no answer: %s" % failure)
PY
wait_for_line "$TRIES" '"GUARD done"' "$ENGINE_LOG" ||
  echo "the worker never made every call" >&2

saw() { # $1 fixed string
  grep -qF -- "$1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0
}
WRONG=""
for claim in "${CLAIMS[@]}"; do
  IFS='|' read -r name line _ <<<"$claim"
  [ "$(saw "\"GUARD $line")" = 1 ] || WRONG="$WRONG $name"
done

MEASURED="$(saw '"GUARD listening"') $(saw '"GUARD done"')${WRONG:- -}"
echo
echo "measured: $MEASURED"
echo "what the worker said:"
grep -oE '"GUARD [^"]*"' "$ENGINE_LOG" | tail -12 || true

# WHICH END TO BLAME. `platform/core/engine/tests/test-extension-no-window-guard.sh`
# runs this block directly. MEASURED is "<the worker ran> <it made every call>
# <each wrong claim, or ->".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 -")
  PASSED="with no browser window open, an extension opened a tab, a popup \
window and its options page"
  ;;
"0 "*)
  FAILURE="the fixture's worker never ran: the extension was not installed. \
This is the harness; the compositor stand-in's log says whether it named the \
fixture"
  ;;
"1 0 "*)
  FAILURE="the worker never made every call: the first window never opened or \
never closed, or a call never answered -- the GUARD lines above say which. \
This is the harness, or the guest"
  ;;
"1 1 "?*)
  FAILURE="a page did not open with no browser window open, in the GUARD lines \
above. No call may need a window to ask through."
  for wrong in ${MEASURED#1 1 }; do
    for claim in "${CLAIMS[@]}"; do
      IFS='|' read -r name _ blame <<<"$claim"
      [ "$name" != "$wrong" ] || FAILURE="$FAILURE $name: $blame."
    done
  done
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-extension-no-window: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
exit 1
