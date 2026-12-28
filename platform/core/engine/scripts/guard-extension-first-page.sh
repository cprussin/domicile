#!/usr/bin/env bash
# Guard: the first page a browser profile opens runs the extensions installed in
# it. Here a private profile's, on a desk's second start.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-first-page.sh /build/chromium/src
#
# Runs headless; nothing here is measured in pixels.
#
# WHY THIS EXISTS. A private profile loads with its first page. That page
# loaded before the profile's extensions could run in it, and ran none of them
# until a reload:
#
# - on the first start with an extension, which was still installing;
# - on each later one, whose content scripts were still being read. Chrome
#   holds a page for them, but not in a profile that has just loaded.
#
# The fixture asks the page's server for `/marked`, since a private page's
# console is not logged.
#
# Assertions, in order:
#
#   each start's page loaded
#   the fixture ran in the first start's (the claim)
#   and in the second's (the claim). Both are races: an engine that waits for
#   neither can still win one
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

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-extension-first-page: no path to chromium/src was given"
  exit 1
fi

EXTENSION="$(realpath "$SCRIPTS/guard-extension-first-page-extension")"
# The fixture's id, which Chrome makes from its path.
ID="$(printf '%s' "$EXTENSION" | sha256sum | cut -c1-32 | tr '0-9a-f' 'a-p')"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-first-page-broker}"
CONTROL="${CONTROL:-/tmp/domicile-extension-first-page-control}"
COMMAND="${COMMAND:-/tmp/domicile-extension-first-page-command}"
PROFILE="${PROFILE:-/tmp/domicile-extension-first-page-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-first-page-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-first-page-socket.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-extension-first-page-http.log}"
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
  annotate "guard-extension-first-page: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-first-page: no python3, and the page it opens is served by one"
  exit 77
}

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

# 1. Serve the page.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-content-script-server.py" \
  --still --port 0 --color 1C2E3A >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-extension-first-page: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-extension-first-page: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The compositor's end, naming the fixture and a private profile with it on.
PROFILES="{\"profiles\": [\
{\"id\": \"default\", \"name\": \"Default\", \"color\": \"#0d9488\", \
\"private\": false, \"extensions\": null}, \
{\"id\": \"private\", \"name\": \"Private\", \"color\": \"#a78bfa\", \
\"private\": true, \"extensions\": [\"$ID\"]}], \
\"default_profile\": \"default\", \"default_private_profile\": \"private\", \
\"sites\": {}}"
rm -f "$SOCKET_LOG"
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$EXTENSION" --browser-profiles "$PROFILES" \
  >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-first-page: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine, started twice on one user data directory.
start_engine() { # sets ENGINE to its pid
  rm -f "$ENGINE_LOG" "$COMMAND"
  fresh_broker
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
  ENGINE=$!
  STARTED+=("$ENGINE")
}

# Opens the page as `domicile open --profile private` does, asking again until
# the desk answers that it opened it.
open_private() { # $1 the page's query
  python3 - "$COMMAND" "http://127.0.0.1:$PORT/page?$1" "$FOR_SECONDS" <<'PY' >&2
import json, socket, sys, time

path, url, patience = sys.argv[1], sys.argv[2], float(sys.argv[3])
request = {"type": "open_url", "version": 1, "url": url, "profile": "private"}
until = time.monotonic() + patience
answer = "nothing"
while time.monotonic() < until and '"opened"' not in answer:
    try:
        connection = socket.socket(socket.AF_UNIX)
        connection.settimeout(patience)
        connection.connect(path)
        connection.sendall((json.dumps(request) + "\n").encode())
        answer = connection.makefile().readline().strip()
    except OSError as failure:
        answer = str(failure)
    if '"opened"' not in answer:
        time.sleep(0.02)
print("open_url answered:", answer)
PY
}

# Whether the page loaded, and whether the fixture ran in it.
ran_in() { # $1 the page's query
  local loaded=0 marked=0
  wait_for_line $((FOR_SECONDS * 4)) "GET /page?$1 " "$HTTP_LOG" && loaded=1
  wait_for_line 40 "GET /marked?$1 " "$HTTP_LOG" && marked=1
  echo "$loaded$marked"
}

start_engine
wait_for_line $((FOR_SECONDS * 4)) "taking commands on" "$ENGINE_LOG"
# Once the desk has settled, a page loads fast enough to win the race.
sleep 3
open_private "installing"
FIRST="$(ran_in installing)"
# Asked to quit, so it writes its preferences, which hold the extension.
kill "$ENGINE" 2>/dev/null
wait "$ENGINE" 2>/dev/null

start_engine
wait_for_line $((FOR_SECONDS * 4)) "taking commands on" "$ENGINE_LOG"
sleep 3
open_private "installed"
SECOND="$(ran_in installed)"

MEASURED="$FIRST $SECOND"
echo
echo "measured: $MEASURED"

# WHICH END TO BLAME. `platform/core/engine/tests/test-extension-first-page-guard.sh`
# runs this block directly. MEASURED is "<first start> <second start>", each
# whether its page loaded and whether the fixture ran in it.
FAILURE=""
PASSED=""
case "$MEASURED" in
"11 11")
  PASSED="the first page a private profile opened ran the extension the config \
turns on, as it installed and once it was"
  ;;
"0"?" "??|??" 0"?)
  FAILURE="a start never loaded its page: the desk did not open the window, or \
never ran what waited for the private profile's extensions \
(BrowserProfileRegistry::RunWaiting)"
  ;;
"10 "??)
  FAILURE="the first page ran without the extension still installing: \
BrowserProfileRegistry::WhenLoaded must wait for ReconcileConfigExtensions, and \
no setting may reload it once it is installed (InstallWith). If \
guard-extension-in-private.sh fails too, it was never installed"
  ;;
"11 10")
  FAILURE="the first page of a later start ran without the installed \
extension: UserScriptListener must hold it for the extensions a profile loads \
as it starts (patch 0480)"
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-extension-first-page: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
echo "what the server was asked for:" >&2
tail -20 "$HTTP_LOG" >&2
exit 1
