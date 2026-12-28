#!/usr/bin/env bash
# Guard: what Chrome's extension calls answer on a desk, one claim a call.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-calls.sh /build/chromium/src
#
# Runs headless; nothing here is measured in pixels. The engine resolves no name,
# so the searches reach no one.
#
# WHY THIS EXISTS. A desk's windows are no Chrome browser windows, so a call
# Chrome answers from one fails or answers nothing here, one call at a time.
#
# The fixture's worker makes each call once its page loads and prints
# `GUARD <claim> <answer>`. The compositor stand-in names the fixture as
# `unpacked`. A new claim is a line in CLAIMS and a call in the fixture's
# `background.js`.
#
# Assertions, in order:
#
#   the worker ran and got through every call (one that never answers says
#   `no answer`)
#   each of CLAIMS has its answer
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

# <claim>|<the answer it must have>|<what to blame when it has another>
CLAIMS=(
  "devtools-tab-id|the page's|WebViewDevToolsDelegate::OnLoadCompleted sends the front end its tab's id"
  "window-size|1280x800|DomicileWindowController::CreateWindowValueForExtension sizes a normal window as the desk"
  "popup-size|320x200|DomicileWindowController::CreateWindowValueForExtension sizes a popup as its page"
  "search|searched|DeskSearchQueryFunction loads the search in the active tab"
  "search-new-tab|searched|DeskSearchQueryFunction opens a tab for the search"
  "restore|the closed page|DeskSessionsRestoreFunction opens the last closed window again"
  "history|the page|CanAddURLToHistory records no domicile: page (patch 0481)"
  "highlight|the tab in front|DeskTabsHighlightFunction makes the tab active before it answers"
  "highlight-none|refused No tab at index: 99.|DeskTabsHighlightFunction refuses an index with no tab, in Chrome's words"
)

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-extension-calls: no path to chromium/src was given"
  exit 1
fi

EXTENSION="$SCRIPTS/guard-extension-calls-extension"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-calls-broker}"
CONTROL="${CONTROL:-/tmp/domicile-extension-calls-control}"
COMMAND="${COMMAND:-/tmp/domicile-extension-calls-command}"
PROFILE="${PROFILE:-/tmp/domicile-extension-calls-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-calls-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-calls-socket.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-extension-calls-http.log}"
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
  annotate "guard-extension-calls: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-calls: no python3, and the page it opens is served by one"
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

# 1. Serve the page.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-content-script-server.py" \
  --still --port 0 --color 1C2E3A >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-extension-calls: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-extension-calls: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The compositor's end, naming the fixture.
rm -f "$SOCKET_LOG"
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$EXTENSION" >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-calls: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-size=1280,800 \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-extension-calls.js" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 4. The page's browser window, as `domicile open` opens one, once the fixture
#    listens. The rest is the fixture's.
TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" '"GUARD listening"' "$ENGINE_LOG"
python3 - "$COMMAND" "http://127.0.0.1:$PORT/page" <<'PY' >&2
import json, socket, sys

path, url = sys.argv[1], sys.argv[2]
try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(15)
    connection.connect(path)
    request = {"type": "open_url", "version": 1, "url": url}
    connection.sendall((json.dumps(request) + "\n").encode())
    print("open_url answered:", connection.makefile().readline().strip())
except OSError as failure:
    print("open_url had no answer: %s" % failure)
PY
wait_for_line "$TRIES" '"GUARD done"' "$ENGINE_LOG" ||
  echo "the worker never got through its calls" >&2

saw() { # $1 fixed string
  grep -qF -- "$1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0
}
RAN=$(saw '"GUARD listening"')
DONE=$(saw '"GUARD done"')
WRONG=""
for claim in "${CLAIMS[@]}"; do
  IFS='|' read -r name answer _ <<<"$claim"
  [ "$(saw "\"GUARD $name $answer\"")" = 1 ] || WRONG="$WRONG $name"
done

MEASURED="$RAN $DONE${WRONG:- -}"
echo
echo "measured: $MEASURED"
echo "what the worker said:"
grep -F '"GUARD ' "$ENGINE_LOG" | tail -20 || true

# WHICH END TO BLAME. `platform/core/engine/tests/test-extension-calls-guard.sh`
# runs this block directly. MEASURED is "<ran> <done> <each wrong claim, or ->".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 -")
  PASSED="every call answered as Chrome's does"
  ;;
"0 "*)
  FAILURE="the fixture's worker never ran: the extension was not installed. \
The compositor stand-in's log says whether it named the fixture; the engine \
log, whether its manifest was refused"
  ;;
"1 0 "*)
  FAILURE="the worker never got through its calls: the page never opened, or \
the fixture threw -- the GUARD lines above say which"
  ;;
"1 1 "?*)
  FAILURE="a call has the wrong answer, in the GUARD lines above."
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

annotate_from "guard-extension-calls: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
echo "what the server was asked for:" >&2
tail -20 "$HTTP_LOG" >&2
exit 1
