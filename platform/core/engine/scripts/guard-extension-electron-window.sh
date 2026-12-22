#!/usr/bin/env bash
# Guard: an extension allowed on every page sees nothing of an Electron app's
# window: no tab, no request, no debugger target, and no content script in it.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-electron-window.sh /build/chromium/src
#
# Runs headless; nothing here is measured in pixels.
#
# WHY THIS EXISTS. An Electron app's window was a tab of the desk, so an
# extension on all sites listed it and ran scripts in it. Electron shows its
# windows to no browser extension. AttachElectronTabHelpers now makes it no
# tab, and patch 0385 keeps its requests from webRequest.
#
# A python client serves the page and plays `electron-host`. The page is open
# twice: at `as=app` in the app's window, and at `as=browser` in a <webview> of
# the shell's. The <webview> starts at /start, which the server answers once the
# app's page has loaded and which goes on to the page: the extension is
# installed by then, and what it lists as the <webview> completes would name
# both.
#
# Assertions, in order:
#
#   the worker ran
#   the app's window loaded its page
#   the extension saw the <webview> every way it looks: its tab, its request,
#   its target, and its content script in it (the control)
#   the app's window is no tab
#   its page sent the extension no request
#   its page is no target
#   no content script ran in it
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
  annotate "guard-extension-electron-window: no path to chromium/src was given"
  exit 1
fi

EXTENSION="$SCRIPTS/guard-extension-electron-window-extension"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-electron-window-broker}"
COMMAND="${COMMAND:-/tmp/domicile-extension-electron-window-command}"
ELECTRON="${ELECTRON:-/tmp/domicile-extension-electron-window-electron}"
CONTROL="${CONTROL:-/tmp/domicile-extension-electron-window-control}"
PROFILE="${PROFILE:-/tmp/domicile-extension-electron-window-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-electron-window-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-electron-window-socket.log}"
APP_LOG="${APP_LOG:-/tmp/domicile-extension-electron-window-app.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"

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
  annotate "guard-extension-electron-window: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-electron-window: no python3, and the page and the app are both driven by one"
  exit 77
}

fresh_broker
rm -f "$COMMAND" "$CONTROL" "$ELECTRON" "$ENGINE_LOG" "$APP_LOG" "$SOCKET_LOG"
rm -rf "$PROFILE"
mkdir -p "$PROFILE"
: >"$ENGINE_LOG"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The page's server and the app: one connection, as `electron-host` holds
# one. Opens the app's window once the worker listens.
python3 - "$ELECTRON" "$FOR_SECONDS" "$ENGINE_LOG" >"$APP_LOG" 2>&1 <<'PY' &
import http.server, json, socket, sys, threading, time

path, seconds, engine_log = sys.argv[1], float(sys.argv[2]), sys.argv[3]
app_loaded = threading.Event()

START = b"<!doctype html><script>location.replace('/page?as=browser');</script>"
# Titled with what the content script left, once it has had its chance.
PAGE = (b"<!doctype html><title>loading</title><body><script>"
        b"document.title = 'done|' + "
        b"(document.documentElement.dataset.guard ?? 'none');</script>")

class Server(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 - the name is BaseHTTPRequestHandler's
        if self.path == "/start":
            app_loaded.wait(seconds)
            body = START
        elif self.path in ("/page?as=app", "/page?as=browser"):
            body = PAGE
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("content-type", "text/html")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):  # noqa: A002 - the base's name
        print("asked: " + format % args, flush=True)

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Server)
server.daemon_threads = True
threading.Thread(target=server.serve_forever, daemon=True).start()
port = server.server_address[1]
print("serving the page on 127.0.0.1:%d" % port, flush=True)

deadline = time.monotonic() + seconds

def until(attempt):
    """What `attempt` gives once it gives anything, or None out of time."""
    while time.monotonic() < deadline:
        given = attempt()
        if given:
            return given
        time.sleep(0.25)
    return None

def worker_listens():
    with open(engine_log, encoding="utf-8", errors="replace") as log:
        return '"GUARD listening ' in log.read()

def connected():
    connection = socket.socket(socket.AF_UNIX)
    try:
        connection.connect(path)
    except OSError:
        connection.close()
        return None
    return connection

def send(connection, request):
    connection.sendall((json.dumps(request) + "\n").encode())

if not until(worker_listens):
    print("the worker never listened", flush=True)
connection = until(connected)
if connection is None:
    print("no socket", flush=True)
else:
    send(connection, {
        "type": "hello", "version": 1, "app_id": "guard.extension.electron",
        "partition": "persist:electron-guard-extension",
        "electron_version": "45.2.1", "resources_path": "/opt/guard/resources"})
    send(connection, {
        "type": "open_window", "window": 1,
        "url": "http://127.0.0.1:%d/page?as=app" % port})
    for line in connection.makefile("r", encoding="utf-8"):
        print("heard: %s" % line.strip(), flush=True)
        event = json.loads(line)
        title = event.get("title", "")
        if event.get("type") == "title_changed" and title.startswith("done|"):
            print("app page: %s" % title, flush=True)
            app_loaded.set()
# Serving goes on until the guard ends it.
threading.Event().wait()
PY
STARTED+=($!)
wait_for_line 240 "serving" "$APP_LOG" || {
  annotate_from "guard-extension-electron-window: its page server never came up" "$APP_LOG"
  exit 1
}
PORT="$(served_port "$APP_LOG")" || {
  annotate_from "guard-extension-electron-window: its page server never said which port it took" "$APP_LOG"
  exit 1
}

# 2. The compositor's end, naming the fixture.
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$EXTENSION" >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-electron-window: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine, with the Electron socket, showing the page in a <webview>.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?witness=2E3A1C&src=http://127.0.0.1:$PORT/start" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-content-script.js" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --domicile-electron-socket="$ELECTRON" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >>"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 8))
wait_for_line "$TRIES" '"GUARD done"' "$ENGINE_LOG" ||
  echo "the worker never listed what it sees; the verdict below says what that means" >&2

saw() { # $1 fixed string, $2 file
  grep -qF -- "$1" "$2" 2>/dev/null && echo 1 || echo 0
}
# 1 when the extension did not see it.
kept() { # $1 fixed string, $2 file
  [ "$(saw "$1" "$2")" = 0 ] && echo 1 || echo 0
}

RAN=$(saw '"GUARD listening ' "$ENGINE_LOG")
OPENED=$(saw 'app page: done|' "$APP_LOG")
CONTROL_SEEN=0
if [ "$(saw '"GUARD tab as=browser"' "$ENGINE_LOG")" = 1 ] &&
  [ "$(saw '"GUARD request as=browser"' "$ENGINE_LOG")" = 1 ] &&
  [ "$(saw '"GUARD target as=browser"' "$ENGINE_LOG")" = 1 ] &&
  [ "$(saw '"GUARD script as=browser"' "$ENGINE_LOG")" = 1 ]; then
  CONTROL_SEEN=1
fi
NO_TAB=$(kept '"GUARD tab as=app"' "$ENGINE_LOG")
NO_REQUEST=$(kept '"GUARD request as=app"' "$ENGINE_LOG")
NO_TARGET=$(kept '"GUARD target as=app"' "$ENGINE_LOG")
NO_SCRIPT=$(kept 'app page: done|script' "$APP_LOG")

MEASURED="$RAN $OPENED $CONTROL_SEEN $NO_TAB $NO_REQUEST $NO_TARGET $NO_SCRIPT"
echo
echo "measured: $MEASURED"
echo "  (ran opened control no-tab no-request no-target no-script)"
echo "what the extension saw:"
grep -F '"GUARD ' "$ENGINE_LOG" | tail -12 || true

# WHICH END TO BLAME. `platform/core/engine/tests/test-extension-electron-window-guard.sh`
# runs this block directly. MEASURED is "<ran> <opened> <control> <no-tab>
# <no-request> <no-target> <no-script>".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1 1")
  PASSED="the extension saw the shell's <webview> every way it looks, and \
nothing of the Electron app's window: no tab, request, target or page to run \
a script in"
  ;;
"0 "*)
  FAILURE="the fixture's worker never ran: the extension was not installed. \
The compositor stand-in's log says whether it named the fixture; the engine \
log, whether its manifest was refused"
  ;;
"1 0 "*)
  FAILURE="the Electron app's window never loaded its page, so there was \
nothing to hide -- guard-electron-socket.sh is the guard for that"
  ;;
"1 1 0 "*)
  FAILURE="the extension did not see the shell's own <webview> as a tab, a \
request, a target and a page for its script, so what it did not see of the \
app's window says nothing -- the GUARD lines above say which it missed"
  ;;
"1 1 1 0 "*)
  FAILURE="THE EXTENSION LISTED AN ELECTRON APP'S WINDOW AS A TAB: \
AttachElectronTabHelpers must give its page no SessionTabHelper and put it on \
no desk (domicile_tab_helpers.cc)"
  ;;
"1 1 1 1 0 "*)
  FAILURE="THE EXTENSION HEARD AN ELECTRON APP'S REQUESTS: the page's frames \
must skip the webRequest proxy (patch 0385, IsHiddenFromExtensions)"
  ;;
"1 1 1 1 1 0 "*)
  FAILURE="THE EXTENSION LISTED AN ELECTRON APP'S PAGE AS A DEBUGGER TARGET, \
which it may then attach to: chrome.debugger's checks must stop at the shell \
that embeds the page (patch 0305 stops there for a desk tab alone)"
  ;;
"1 1 1 1 1 1 0")
  FAILURE="A CONTENT SCRIPT RAN IN AN ELECTRON APP'S PAGE: the page must be in \
its app's own partition, whose renderers Chrome sends no extension's scripts"
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-extension-electron-window: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
echo "what the app heard and the server was asked for:" >&2
tail -20 "$APP_LOG" >&2
exit 1
