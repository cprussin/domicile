#!/usr/bin/env bash
# An Electron app's permission request handler: with a handler set on its
# session, the page's permission requests ask the app, and the page gets the
# app's answer; with none they are granted, as in Electron. See "Sessions" in
# docs/architecture/ELECTRON-APPS.md.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-electron-permissions.sh /build/chromium/src
#
# Set up as guard-electron-session.sh is, with an HTTP server of its own on
# 127.0.0.1, but under a nested Wayland compositor (under-wayland.sh), as
# guard-webview-permissions.sh is: PermissionRequestManager::AddRequest denies
# every request on a headless screen before any prompt. A python client plays
# `electron-host`. Its window asks for its location twice, from two origins:
# http://127.0.0.1, which the app grants, and then http://localhost, which it
# denies. It asserts:
#
#   ready    the socket took the hello
#   asked    the app heard 127.0.0.1's geolocation request, as its window's
#   granted  127.0.0.1's request was not denied (a position, or no position
#            to give, both come after a grant)
#   denied   the app heard localhost's request, and localhost was denied
#   notifies both pages may show notifications without asking, as in Electron
#   captures the app was asked before each page captured one of its windows by
#            name, which no picker shows: 127.0.0.1 got it, localhost didn't
#   shares   the app was asked what 127.0.0.1's getDisplayMedia() shares, and
#            it got the window the app named, then nothing when the app
#            refused; localhost's never reached the app's display handler
#   links    the app was asked before a page's link opened another program
#   devices  the app was asked which USB, HID and serial device 127.0.0.1
#            gets, and the page got none, as the app answered
#   open     once the app cleared its handlers, localhost was granted the
#            location it had been denied, and getDisplayMedia() shared nothing
#
# Geolocation, as the one kind a page here asks for without a click. No
# control run: the grant and the denial are each other's control.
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
  annotate "guard-electron-permissions: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-electron-permissions-broker}"
COMMAND="${COMMAND:-/tmp/domicile-electron-permissions-command}"
ELECTRON="${ELECTRON:-/tmp/domicile-electron-permissions-electron}"
CONTROL="${CONTROL:-/tmp/domicile-electron-permissions-control}"
PROFILE="${PROFILE:-/tmp/domicile-electron-permissions-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-electron-permissions-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-electron-permissions-socket.log}"
APP_LOG="${APP_LOG:-/tmp/domicile-electron-permissions-app.log}"
FOR_SECONDS="${FOR_SECONDS:-120}"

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
  annotate "guard-electron-permissions: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-electron-permissions: no python3, and the compositor and the app are both driven by one"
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
  annotate_from "guard-electron-permissions: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 2. The engine, with the Electron socket.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=wayland \
  --disable-gpu \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-app-module.js" \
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
python3 - "$ELECTRON" "$FOR_SECONDS" "$SCRIPTS/guard-electron-permissions-app" \
  >"$APP_LOG" 2>&1 <<'PY'
import http.server, json, socket, sys, threading, time

path, seconds, root = sys.argv[1], float(sys.argv[2]), sys.argv[3]
heard = []

class Server(http.server.BaseHTTPRequestHandler):
    """The network: the page."""
    def do_GET(self):
        if self.path == "/index.html":
            with open(root + "/index.html", "rb") as page_file:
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
origin = "http://127.0.0.1:%d" % server.server_address[1]

def send(request):
    connection.sendall((json.dumps(request) + "\n").encode())

def hear_until(wanted):
    """Reads events until one matches `wanted` or time runs out, answering
    each permission request as it comes: 127.0.0.1's granted, the rest
    denied."""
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
        if event.get("type") == "permission_request":
            send({"type": "permission_answer", "ask": event["ask"],
                  "granted": event.get("requesting_url") == origin + "/index.html"
                  and event.get("permission") != "openExternal"})
        if event.get("type") == "display_media_request":
            # The first is given the window itself, and every later one
            # nothing.
            send({"type": "display_media_answer", "ask": event["ask"],
                  "audio": False, "share": "window", "window": 1}
                 if event["ask"] == 1 else
                 {"type": "display_media_answer", "ask": event["ask"],
                  "audio": False, "share": "nothing"})
        if event.get("type") == "device_request":
            send({"type": "device_answer", "ask": event["ask"]})
        if wanted(event):
            return event
    return None

try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(path)
except OSError as failure:
    print("no socket: %s" % failure, flush=True)
    print("measured: 0 0 0 0 0 0 0 0 0 0", flush=True)
    sys.exit(0)
reader = connection.makefile("r", encoding="utf-8")

send({"type": "hello", "version": 1, "app_id": "guard.electron.permissions",
      "partition": "persist:electron-guard-permissions",
      "electron_version": "45.2.1", "resources_path": "/opt/guard/resources"})
ready = hear_until(lambda e: e["type"] in ("ready", "refused"))
send({"type": "permission_handler", "session": "", "handle": True})
send({"type": "display_media_handler", "session": "", "handle": True})
other = "http://localhost:%d" % server.server_address[1]
send({"type": "open_window", "window": 1, "url": origin + "/index.html"})

def page_says():
    """How the page ended its request ("error 1" when denied), its
    Notification.permission, and how its window's capture ended."""
    done = hear_until(lambda e: e.get("type") == "title_changed" and
                      e.get("window") == 1 and
                      e.get("title", "").startswith("done|"))
    if done is None:
        return "", "", ""
    # So the next page's title is not this one's.
    heard.remove(done)
    return done["title"].split("|")[1:]

def runs(call, code):
    """What `code` gave the page, as after a click."""
    send({"type": "execute_javascript", "window": 1, "call": call,
          "user_gesture": True, "code": code})
    ended = hear_until(lambda e: e.get("type") == "javascript_result" and
                       e.get("call") == call)
    return "" if ended is None else json.dumps(ended.get("result"))

def shares(call):
    """How the page's getDisplayMedia() ended: "live", or an error's name."""
    return runs(call, """navigator.mediaDevices.getDisplayMedia({video: true})
        .then((stream) => stream.getVideoTracks()[0].readyState,
              (error) => error.name)""")

first, first_notifies, first_capture = page_says()
first_shares = [shares(1), shares(2)]
usb = runs(4, """navigator.usb.requestDevice({filters: []}).then(
    () => "a device", (error) => error.name)""")
hid = runs(5, """navigator.hid.requestDevice({filters: []}).then(
    (devices) => devices.length + " devices", (error) => error.name)""")
serial = runs(6, """navigator.serial.requestPort().then(
    () => "a port", (error) => error.name)""")
send({"type": "load_url", "window": 1, "url": other + "/index.html"})
second, second_notifies, second_capture = page_says()
second_share = shares(3)
runs(7, "location.href = 'guard-electron:a-link'")
link = hear_until(lambda e: e.get("type") == "permission_request" and
                  e.get("permission") == "openExternal")
send({"type": "permission_handler", "session": "", "handle": False})
send({"type": "display_media_handler", "session": "", "handle": False})
open_location = runs(8, """new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
        () => resolve("position"), (error) => resolve("error " + error.code),
        {timeout: 5000}))""")
open_share = shares(9)
displays = [e for e in heard if e.get("type") == "display_media_request"]
devices = [e for e in heard if e.get("type") == "device_request"]

print("captures: %s, %s" % (first_capture, second_capture), flush=True)
print("shares: %s, %s" % (first_shares, second_share), flush=True)
print("devices: %s, %s, %s" % (usb, hid, serial), flush=True)
print("without handlers: %s, %s" % (open_location, open_share), flush=True)

def asked(url, permission="geolocation"):
    return any(e.get("type") == "permission_request" and
               e.get("permission") == permission and
               "media_types" not in e and
               e.get("window") == 1 and e.get("session") == "" and
               e.get("requesting_url") == url + "/index.html" and
               e.get("main_frame")
               for e in heard)

print("measured: %d %d %d %d %d %d %d %d %d %d" % (
    ready is not None and ready["type"] == "ready",
    asked(origin),
    first not in ("", "error 1"),
    asked(other) and second == "error 1",
    first_notifies == "granted" and second_notifies == "granted",
    asked(origin, "media") and first_capture == "captured" and
    asked(other, "media") and second_capture == "NotAllowedError",
    len(displays) == 2 and
    all(e.get("window") == 1 and e.get("security_origin") == origin + "/" and
        e.get("main_frame") and e.get("user_gesture") for e in displays) and
    "live" in first_shares[0] and "AbortError" in first_shares[1] and
    "NotAllowedError" in second_share,
    [list(e.get("devices", {})) for e in devices] ==
    [["usb"], ["hid"], ["serial"]] and
    all(e.get("window") == 1 and e.get("security_origin") == origin + "/"
        for e in devices) and
    "NotFoundError" in usb and "0 devices" in hid and
    "NotFoundError" in serial,
    link is not None and link.get("external_url") == "guard-electron:a-link" and
    link.get("requesting_url") == other + "/index.html",
    open_location not in ("", '"error 1"') and
    "NotSupportedError" in open_share),
    flush=True)
server.shutdown()
PY

MEASURED="$(sed -n 's/^measured: //p' "$APP_LOG")"
echo
echo "measured: $MEASURED"
echo "  (ready asked granted denied notifies captures shares devices links open)"

# Which end to blame. `platform/core/engine/tests/test-electron-permissions-guard.sh`
# runs this block directly. MEASURED is "<ready> <asked> <granted>
# <denied> <notifies> <captures> <shares> <devices> <links> <open>".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1 1 1 1 1")
  PASSED="the app's permission request handler answered its page's \
requests, granting one and denying the other, its pages may notify, and \
they capture one of its windows, share with getDisplayMedia(), get a \
device and open a link, only as it says; with no handler they may, as in \
Electron"
  ;;
"0 "*)
  FAILURE="the Electron socket did not take the app's hello -- \
guard-electron-socket.sh is the guard for that"
  ;;
"1 0 "*)
  FAILURE="the app never heard its page's geolocation request as its \
window's: PermissionManager must hand an app page's request to AskAppFor \
(patch 0465), and ElectronPermissionName must name it"
  ;;
"1 1 0 "*)
  FAILURE="the page was denied what the app's handler granted: \
AskAppFor must give each kind the app's answer"
  ;;
"1 1 1 0 "*)
  FAILURE="THE SECOND ORIGIN GOT PAST THE APP'S DENIAL, OR THE APP NEVER \
HEARD IT: AskAppFor must deny what the app denies"
  ;;
"1 1 1 1 0 "*)
  FAILURE="an Electron page may not notify: AttachPermissionPrompts must \
set_may_notify, and PermissionManager must ask MayNotify before \
IsPermissionBlockedInPartition (patch 0400)"
  ;;
"1 1 1 1 1 0 "*)
  FAILURE="A PAGE CAPTURED ONE OF THE APP'S WINDOWS WITHOUT THE APP'S WORD, or \
not with it (the app's log says how each ended): \
WebViewGuest::RequestMediaAccessPermission must ask MediaAccess::MayCaptureScreen \
before any screen capture"
  ;;
"1 1 1 1 1 1 0 "*)
  FAILURE="A PAGE'S getDisplayMedia() DID NOT SHARE WHAT THE APP'S HANDLER SAID \
(the app's log says how each ended): MediaAccess::MayCaptureScreen must ask \
ElectronSession::AskDisplayMedia, and WebViewGuest::CaptureScreen must share \
only what it grants"
  ;;
"1 1 1 1 1 1 1 0 "*)
  FAILURE="THE APP WASN'T ASKED WHICH DEVICE ITS PAGE GETS, or its answer \
didn't hold (the app's log says how each ended): \
Chrome's delegates must let an app's page ask (patch 0464), and \
domicile_device_chooser.cc must ask ElectronSession::AskDevice"
  ;;
"1 1 1 1 1 1 1 1 0 "*)
  FAILURE="THE APP WASN'T ASKED ABOUT A LINK TO ANOTHER PROGRAM: \
ExternalProtocolHandler must ask domicile_external_apps.cc's AskTheApp first \
(patch 0465)"
  ;;
"1 1 1 1 1 1 1 1 1 0")
  FAILURE="without handlers the page was not treated as in Electron (the app's \
log says how each ended): AskElectronApp must grant what no handler answers, \
an earlier denial must not be remembered, and MayCaptureScreen must refuse a \
getDisplayMedia() no handler answers"
  ;;
*)
  FAILURE="there is no measurement here this guard can place ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-electron-permissions: $FAILURE" "$ENGINE_LOG"
echo "what the engine died of, if it did:" >&2
grep -n -A45 -E "FATAL|Check failed|Received signal" "$ENGINE_LOG" | head -150 >&2
echo "the app heard:" >&2
tail -20 "$APP_LOG" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
