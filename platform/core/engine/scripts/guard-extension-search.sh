#!/usr/bin/env bash
# An extension searches with `search.query`: in the tab it names, but not in an
# app's window, and in a new tab.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-search.sh /build/chromium/src
#
# Why: Chrome's function navigates any tab, so an extension that only asked to
# search could take an app's window away from its app. `tabs.update` was already
# refused there (domicile_desk_functions.cc).
#
# Headless, with guard-extension-installer.sh's stand-in for the compositor
# naming the fixture as `unpacked`. The guard runs an app module and opens a
# page through the command socket. The fixture's service worker finds both tabs
# and searches in each (guard-extension-search-extension/background.js says what
# it logs). No name resolves in this engine, so no search leaves the machine:
# the page commits its error at the search's address.
#
# THE READINGS.
#
#   installed  the fixture's worker ran
#   shown      it found the app's tab and the page's
#   refused    search.query in the app's window failed in the desk's words
#   moved      the page's tab went to the search: the control
#   kept       the app's window still had its app after that
#   opened     search.query with NEW_TAB opened a tab at the search
#
# Its control is in the same run, so it runs once (run-checks.sh ONCE).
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
  annotate "guard-extension-search: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-search-broker}"
CONTROL="${CONTROL:-/tmp/domicile-extension-search-control}"
COMMAND="${COMMAND:-/tmp/domicile-extension-search-command}"
PROFILE="${PROFILE:-/tmp/domicile-extension-search-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-search-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-search-socket.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-extension-search-http.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
    wait "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -f "$COMMAND"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-extension-search: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-search: no python3, and the page and the compositor's end of the socket are served by one"
  exit 77
}

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# Sends one command line to the engine and prints its answer.
command_line() { # $1 JSON line
  python3 - "$COMMAND" "$1" <<'PY' 2>&1
import socket, sys

path, line = sys.argv[1], sys.argv[2]
try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(path)
    connection.sendall((line + "\n").encode())
    print(connection.makefile().readline().strip())
except OSError as failure:
    print("no answer: %s" % failure)
PY
}

fresh_broker
rm -rf "$PROFILE"
mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG" "$SOCKET_LOG" "$HTTP_LOG" "$COMMAND" "$CONTROL"

# 1. The page.
python3 "$SCRIPTS/guard-webview-content-script-server.py" \
  --port 0 --color 25A8F9 --still >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 60 "serving" "$HTTP_LOG" || {
  annotate_from "guard-extension-search: the page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-extension-search: the page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The compositor's end, naming the fixture.
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$SCRIPTS/guard-extension-search-extension" \
  >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-search: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine. The shell draws each browser window, which is all that
#    guard-app-module.js does.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-app-module.js" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 4. The app's window and the page's. The rest is the fixture's.
TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" '"GUARD shell-loaded"' "$ENGINE_LOG"
wait_for_line "$TRIES" '"GUARD worker-ran"' "$ENGINE_LOG"
RUN="$(command_line "{\"type\":\"run_app\",\"version\":1,\"root\":\"$SCRIPTS/guard-extension-search-app\",\"module\":\"app.js\"}")"
echo "run_app was answered: $RUN"
wait_for_line "$TRIES" '"GUARD app-ran"' "$ENGINE_LOG"
OPEN="$(command_line "{\"type\":\"open_url\",\"version\":1,\"url\":\"http://127.0.0.1:$PORT/page\"}")"
echo "open_url was answered: $OPEN"
for _ in $(seq 1 "$TRIES"); do
  grep -qE '"GUARD (done"|failed )' "$ENGINE_LOG" 2>/dev/null && break
  sleep 0.25
done

# THE READINGS, each anchored on the quote Chromium puts after a console
# message -- see guard-windows-state.sh for why.
saw() { # $1 fixed string
  grep -qF -- "$1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0
}
INSTALLED=$(saw '"GUARD worker-ran"')
SHOWN=$(saw '"GUARD found app and page"')
REFUSED=$(saw '"GUARD app refused not supported on a Domicile desk"')
MOVED=$(saw '"GUARD page searched"')
KEPT=$(saw '"GUARD app kept"')
OPENED=$(saw '"GUARD new tab searched"')
MEASURED="$INSTALLED $SHOWN $REFUSED $MOVED $KEPT $OPENED"
echo
echo "measured: $MEASURED"
echo "  (installed shown refused moved kept opened)"
grep -F '"GUARD ' "$ENGINE_LOG" | tail -20 || true

# platform/core/engine/tests/test-extension-search-guard.sh runs this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1")
  PASSED="an extension's search is refused in an app's window, which keeps its \
app, and opens in a page's tab and in a new one"
  ;;
"0 "*)
  FAILURE="the fixture's worker never ran: the control channel or the \
installer. This is the harness"
  ;;
"1 0 "*)
  FAILURE="the fixture never found the app's tab and the page's: run_app or \
open_url was refused (answered above), or tabs.query does not list one"
  ;;
"1 1 0 "*)
  FAILURE="THE APP'S WINDOW TOOK AN EXTENSION'S SEARCH, or refused it in other \
words: DeskSearchQueryFunction is not registered, or WhyTabKeepsItsPage let it"
  ;;
"1 1 1 0 "*)
  FAILURE="the control failed: the page's tab never went to the search, so the \
app's refusal says nothing"
  ;;
"1 1 1 1 0 "*)
  FAILURE="THE APP LOST ITS WINDOW to a search that was refused"
  ;;
"1 1 1 1 1 0")
  FAILURE="no new tab opened at the search: OpenTab in \
domicile_desk_functions.cc"
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-extension-search: $FAILURE" "$ENGINE_LOG"
echo "the compositor stand-in said:" >&2
tail -20 "$SOCKET_LOG" >&2
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
exit 1
