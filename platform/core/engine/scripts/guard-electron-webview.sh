#!/usr/bin/env bash
# An Electron app's <webview>: a page the app opened for an element of one of
# its pages shows in that element, in a shadow root too, and in no other
# page's. See "<webview>" in docs/architecture/ELECTRON-APPS.md.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-electron-webview.sh /build/chromium/src
#
# Set up as guard-electron-views.sh is, with its shell. A python client plays
# `electron-host`: it opens windows 1 and 3 at a page whose <webview>, 300x200,
# is for window 2, and opens window 2 for window 1's. It asserts:
#
#   ready      the socket took the hello
#   defined    both pages got the element, defined in their own world
#   opened     window 2's page loaded, without the Blink feature its app turned
#              off, which window 1's page has
#   refused    asked by window 3's page, the engine showed window 2's nowhere
#   shown      asked by window 1's, it showed it, at the element's 300x200
#
# No control run: `refused` is the control for `shown`.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"
# shellcheck source=platform/core/engine/scripts/lib-last-words.sh
. "$SCRIPTS/lib-last-words.sh"
# shellcheck source=platform/core/engine/scripts/lib-profile.sh
. "$SCRIPTS/lib-profile.sh"
# shellcheck source=platform/core/engine/scripts/lib-broker.sh
. "$SCRIPTS/lib-broker.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-electron-webview: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-electron-webview-broker}"
COMMAND="${COMMAND:-/tmp/domicile-electron-webview-command}"
ELECTRON="${ELECTRON:-/tmp/domicile-electron-webview-electron}"
CONTROL="${CONTROL:-/tmp/domicile-electron-webview-control}"
PROFILE="${PROFILE:-/tmp/domicile-electron-webview-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-electron-webview-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-electron-webview-socket.log}"
APP_LOG="${APP_LOG:-/tmp/domicile-electron-webview-app.log}"
FOR_SECONDS="${FOR_SECONDS:-120}"
# The shell's window. Headless, it has no size unless given one, and the
# window's page, drawn across it, would have none to report.
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -f "$COMMAND" "$CONTROL" "$ELECTRON"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-electron-webview: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-electron-webview: no python3, and the compositor and the app are both driven by one"
  exit 77
}

fresh_broker
rm -f "$COMMAND" "$CONTROL" "$ELECTRON"; rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The compositor's end of the control socket.
rm -f "$SOCKET_LOG"
python3 "$SCRIPTS/guard-app-module-compositor.py" --socket "$CONTROL" \
  >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-electron-webview: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 2. The engine, with the Electron socket.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --window-size="$WIDTH,$HEIGHT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-electron-views-module.js" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --domicile-electron-socket="$ELECTRON" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" ||
  echo "the shell never loaded; the verdict below says what that means" >&2
sleep 1

# 3. The app: one connection, as `electron-host` holds one. Prints each event
# it hears, then what it measured.
python3 - "$ELECTRON" "$FOR_SECONDS" "$SCRIPTS/guard-electron-webview-app" "$ENGINE_LOG" \
  >"$APP_LOG" 2>&1 <<'PY'
import http.server, json, os, socket, sys, threading, time

path, seconds, root, log = (sys.argv[1], float(sys.argv[2]), sys.argv[3],
                            sys.argv[4])
heard = []

class Server(http.server.BaseHTTPRequestHandler):
    """The network: the app's pages."""
    def do_GET(self):
        name = self.path.lstrip("/")
        if name in ("index.html", "shown.html"):
            with open(os.path.join(root, name), "rb") as page_file:
                body = page_file.read()
            self.send_response(200)
            self.send_header("content-type", "text/html")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Server)
threading.Thread(target=server.serve_forever, daemon=True).start()
page = "http://127.0.0.1:%d/index.html" % server.server_address[1]
with open(os.path.join(root, "preload.js"), encoding="utf-8") as preload_file:
    preload = preload_file.read()

def send(request):
    connection.sendall((json.dumps(request) + "\n").encode())

def hear_until(wanted):
    """Reads events until one matches `wanted` or time runs out."""
    for event in heard:
        if wanted(event):
            return event
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        connection.settimeout(max(0.1, deadline - time.monotonic()))
        try:
            line = reader.readline()
        except (OSError, ValueError):
            return None
        if not line:
            return None
        event = json.loads(line)
        print("heard: %s" % line.strip(), flush=True)
        heard.append(event)
        if wanted(event):
            return event
    return None

def message(window, channel):
    return lambda e: (e.get("type") == "ipc_message" and
                      e.get("window") == window and
                      e.get("channel") == channel)

def titled(window, title):
    return hear_until(lambda e: e.get("type") == "title_changed" and
                      e.get("window") == window and
                      e.get("title") == title) is not None

def is_shown(event):
    """Window 2's page sized as the element is."""
    return (event.get("type") == "resized" and event.get("window") == 2 and
            event.get("width") == 300 and event.get("height") == 200)

def logged(words):
    """Waits for the engine to log `words`."""
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        with open(log, encoding="utf-8", errors="replace") as log_file:
            if words in log_file.read():
                return True
        time.sleep(0.25)
    return False

try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(path)
except OSError as failure:
    print("no socket: %s" % failure, flush=True)
    print("measured: 0 0 0 0 0", flush=True)
    sys.exit(0)
reader = connection.makefile("r", encoding="utf-8")

send({"type": "hello", "version": 1, "app_id": "guard.electron.webview",
      "partition": "persist:electron-guard-webview",
      "electron_version": "45.2.1", "resources_path": "/opt/guard/resources"})
ready = hear_until(lambda e: e["type"] in ("ready", "refused"))
for window in (1, 3):
    send({"type": "open_window", "window": window, "url": page,
          "preload": preload})
defined = [hear_until(message(window, "defined")) for window in (1, 3)]
send({"type": "open_window", "window": 2, "view": True, "embedder": 1,
      "url": page.replace("index.html", "shown.html"),
      "disabled_blink_features": ["WebSocketStream"]})
opened = titled(2, "stream false")
send({"type": "execute_javascript", "window": 1, "call": 1,
      "code": "'WebSocketStream' in window", "user_gesture": False})
beside = hear_until(lambda e: e.get("type") == "javascript_result" and
                    e.get("window") == 1)
send({"type": "ipc_send", "window": 3, "channel": "show", "args": []})
refused = logged("which its app opened for no <webview> of that page's") and \
    not any(is_shown(event) for event in heard)
send({"type": "ipc_send", "window": 1, "channel": "show", "args": []})
shown = hear_until(is_shown) is not None

print("measured: %d %d %d %d %d" % (
    ready is not None and ready["type"] == "ready",
    all(each is not None and each.get("args") == [True] for each in defined),
    opened and beside is not None and beside.get("result") is True,
    refused, shown),
    flush=True)
server.shutdown()
PY

MEASURED="$(sed -n 's/^measured: //p' "$APP_LOG")"
echo
echo "measured: $MEASURED"
echo "  (ready defined opened refused shown)"

# Which end to blame. `platform/core/engine/tests/test-electron-webview-guard.sh`
# runs this block directly. MEASURED is
# "<ready> <defined> <opened> <refused> <shown>".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1")
  PASSED="the page the app opened for its <webview> showed in that element, \
at its size, and in no other page's"
  ;;
"0 "*)
  FAILURE="the Electron socket did not take the app's hello -- \
guard-electron-socket.sh is the guard for that"
  ;;
"1 0 "*)
  FAILURE="a page never got its <webview>: webFrame.defineWebview must \
define it in the page's world, and patch 0462 must leave the tag to it"
  ;;
"1 1 0 "*)
  FAILURE="the <webview>'s page never loaded without the Blink feature its \
app turned off, or the window's page lost it too: see \
ElectronFrame.SetBlinkFeatures"
  ;;
"1 1 1 0 "*)
  FAILURE="A PAGE SHOWED A <webview>'S PAGE THAT ANOTHER'S WAS OPENED FOR: \
ElectronPage::ShowWebview must ask whose it is (webview_window)"
  ;;
"1 1 1 1 0")
  FAILURE="the <webview>'s page never took its element's size: \
WebViewGuest::AttachToPage must attach it to the element's frame"
  ;;
*)
  FAILURE="there is no measurement here this guard can place ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-electron-webview: $FAILURE" "$ENGINE_LOG"
echo "what the engine said of <webview>s:" >&2
grep -F "<webview>" "$ENGINE_LOG" >&2 || echo "  nothing" >&2
echo "what the engine died of, if it did:" >&2
grep -n -A45 -E "FATAL|Check failed|Received signal" "$ENGINE_LOG" | head -150 >&2
echo "the app heard:" >&2
tail -20 "$APP_LOG" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
