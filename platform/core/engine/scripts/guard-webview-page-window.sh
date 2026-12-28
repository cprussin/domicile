#!/usr/bin/env bash
# Guard: what a page in a browser window is told of its window, one claim a
# line. A page in Chrome reads its own window, and so must one on a desk, whose
# windows are all parts of one page.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-page-window.sh /build/chromium/src
#
# Headless with software compositing: nothing is measured in pixels.
#
# The shell draws a browser window 320x200 at (40, 30), then makes it 360x220
# where it is. The page, and a frame of another site in it, print
# `GUARD <page> <what it reads>` for each new reading. An app window, as
# `domicile open --app` opens, is drawn beside it. A press on it opens a popup,
# which resizes and moves itself, and another a mini player. A new claim is a line in CLAIMS and a reading
# in guard-webview-page-window-server.py.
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

# <claim>|<the line that shows it>|<what to blame without it>
CLAIMS=(
  "page-box|page window=320x200+40+30|RenderWidgetHostViewChildFrame::GetBoundsInScreen gives the page the desk's window (patch 0490)"
  "frame-box|frame window=320x200+40+30|RenderWidgetHostViewChildFrame::DomicileWindowView does not find the page a frame is in (patch 0490)"
  "page-resized|page window=360x220+40+30|the page is not told its window's new size"
  "frame-resized|frame window=360x220+40+30|CrossProcessFrameConnector::SynchronizeVisualProperties tells no frame the window's new size (patch 0490)"
  "tab-display-mode|page display-mode=browser|WebViewGuest::GetDisplayMode calls an ordinary window an app's"
  "app-display-mode|app display-mode=standalone|WebViewGuest::GetDisplayMode does not say an app window is one: DeskWindows::Make calls ShowAsWebApp"
  "popup-resized|popup window=300x180+840+30|the popup's resizeTo() never reached the shell: WebViewGuest::SetContentsBounds, or HTMLWebViewElement::BoundsRequested"
  "popup-moved|popup window=300x180+500+400|the popup's moveTo() never reached the shell, or asked for another place: WebViewGuest::SetContentsBounds"
  "popup-only|asked=/popup|WebViewGuest::SetContentsBounds moved a window that is no popup, or none asked"
  "mini-player-size|listed size=260x140|WebViewGuest::AddNewContents lists a picture-in-picture window without the size its page asked for"
  "mini-player-closes|closed size=260x140|WebViewGuest::AddNewContents gave the picture-in-picture window no controller, which closes it with its page"
)

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-webview-page-window: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-page-window-broker}"
COMMAND="${COMMAND:-/tmp/domicile-webview-page-window-command}"
PROFILE="${PROFILE:-/tmp/domicile-webview-page-window-profile}"
INPUT_LOG="${INPUT_LOG:-/tmp/domicile-webview-page-window-input.log}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-page-window-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-page-window-http.log}"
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
  annotate "guard-webview-page-window: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-page-window: no python3, and the pages are served by one"
  exit 77
}

fresh_broker
rm -f "$COMMAND"
rm -rf "$PROFILE"
mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. Serve the pages.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-page-window-server.py" --port 0 \
  >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-webview-page-window: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-page-window: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The engine.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-position=0,0 \
  --window-size=1280,800 \
  --ozone-override-screen-size=1280,800 \
  --remote-debugging-port=0 \
  --app="domicile://shell/?src=http://127.0.0.1:$PORT/page" \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-page-window.js" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

saw() { # $1 what a page or the shell said, whole
  grep -qF -- "\"GUARD $1\"" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0
}
TRIES=$((FOR_SECONDS * 4))

# 3. The shell opens the page's window, and `domicile open --app` the app's.
open_url() { # $1 the request's fields, as JSON
  python3 - "$COMMAND" "$1" <<'PY' >&2
import json, socket, sys

path, fields = sys.argv[1], json.loads(sys.argv[2])
try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(15)
    connection.connect(path)
    request = {"type": "open_url", "version": 1, **fields}
    connection.sendall((json.dumps(request) + "\n").encode())
    print("open_url answered:", connection.makefile().readline().strip())
except OSError as failure:
    print("open_url had no answer: %s" % failure)
PY
}
wait_for_line "$TRIES" '"GUARD shell-resized"' "$ENGINE_LOG" ||
  echo "the shell never resized the window" >&2
open_url "{\"url\": \"http://127.0.0.1:$PORT/app\", \"app\": true}"

# 4. A press on the app's page, which opens the popup. Hit testing needs the
#    page's first frame, which comes some time after the page runs.
wait_for_line "$TRIES" '"GUARD app ready"' "$ENGINE_LOG" ||
  echo "the app's page never ran" >&2
sleep 3
DEBUG_PORT="$(devtools_port "$PROFILE" "$TRIES")" ||
  echo "the engine never said which debugging port it took" >&2
: >"$INPUT_LOG"
press_app() {
  python3 "$SCRIPTS/guard-webview-click-mouse.py" \
    --port "$DEBUG_PORT" --x 600 --y 130 >>"$INPUT_LOG" 2>&1 ||
    echo "the press could not be driven; see $INPUT_LOG" >&2
}
press_app
wait_for_line "$TRIES" '"GUARD popup window=' "$ENGINE_LOG" ||
  echo "the press opened no popup" >&2
# The popup moves over nothing the next press is on.
press_app
wait_for_line "$TRIES" '"GUARD app mini-player open"' "$ENGINE_LOG" ||
  echo "the second press opened no mini player" >&2

# 5. The last claim, given a while, then each.
wait_for_line 40 '"GUARD closed size=260x140"' "$ENGINE_LOG"
WRONG=""
for claim in "${CLAIMS[@]}"; do
  IFS='|' read -r name line _ <<<"$claim"
  [ "$(saw "$line")" = 1 ] || WRONG="$WRONG $name"
done

MEASURED="$(saw shell-loaded) $(saw shell-resized)${WRONG:- -}"
echo
echo "measured: $MEASURED"
echo "what the pages said:"
grep -oE '"GUARD [^"]*"' "$ENGINE_LOG" | tail -40 || true

# WHICH END TO BLAME. `platform/core/engine/tests/test-webview-page-window-guard.sh`
# runs this block directly. MEASURED is "<the shell ran> <it resized the
# window> <each wrong claim, or ->".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 -")
  PASSED="every page was told of its own window"
  ;;
"0 "*)
  FAILURE="the shell never ran, so nothing here was set up. This is the harness"
  ;;
"1 0 "*)
  FAILURE="the shell never resized the window: the page never loaded in it, or \
the shell was not told its title. This is the harness, or the guest"
  ;;
"1 1 "?*)
  FAILURE="a page was told wrong, in the GUARD lines above."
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

annotate_from "guard-webview-page-window: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
exit 1
