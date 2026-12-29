#!/usr/bin/env bash
# An Electron app's session calls: the app gives its session a user agent
# and a cookie before its window opens, and the page loads as that agent
# with that cookie; cookies.get then finds the cookie the page set too, and
# clearStorageData leaves the page's next load with no cookies and no
# localStorage; setCodeCachePath moves its code cache, and pages load on; and
# setProxy sends its page through the proxy the app names, until it gives none.
# Another run of the app that goes leaves this one's sessions as they were, and
# the last to go takes the session cookies.
# A load's options go with it: its referrer, headers and body reach the server,
# and a data: page has the base address it was given. See "Sessions" and
# `loadURL` in docs/architecture/ELECTRON-APPS.md.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-electron-session.sh /build/chromium/src
#
# Set up as guard-electron-web-request.sh is, with an HTTP server of its own
# on 127.0.0.1. A python client plays `electron-host`, and asserts:
#
#   ready    the socket took the hello
#   agent    the server and the page both saw the session's user agent
#   cookie   the server and the page both saw the cookie the app set
#   got      cookies.get found the app's cookie and the one the page set
#   cleared  after clearStorageData, the page's next load had no cookies and
#            no localStorage, and clearData of the cookies alone answered
#   moved    setCodeCachePath answered, for a session in memory too, which has
#            no code cache, and the page loaded again after it
#   posted   the server was sent a load's body, header and referrer
#   based    a data: page loaded over a base address had that address and
#            its origin
#   proxied  after setProxy, resolveProxy named the proxy and the page came
#            through it, from a host with no address; after "system", neither:
#            that host's page never reached the proxy again
#   kept     a second run of the app went, and this one's session cookies were
#            still there, on disk and in memory
#   ended    once every run of the app had gone, the next one found none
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
  annotate "guard-electron-session: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-electron-session-broker}"
COMMAND="${COMMAND:-/tmp/domicile-electron-session-command}"
ELECTRON="${ELECTRON:-/tmp/domicile-electron-session-electron}"
CONTROL="${CONTROL:-/tmp/domicile-electron-session-control}"
PROFILE="${PROFILE:-/tmp/domicile-electron-session-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-electron-session-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-electron-session-socket.log}"
APP_LOG="${APP_LOG:-/tmp/domicile-electron-session-app.log}"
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
  annotate "guard-electron-session: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-electron-session: no python3, and the compositor and the app are both driven by one"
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
  annotate_from "guard-electron-session: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 2. The engine, with the Electron socket.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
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
python3 - "$ELECTRON" "$FOR_SECONDS" "$SCRIPTS/guard-electron-session-app" \
  >"$APP_LOG" 2>&1 <<'PY'
import base64, http.server, json, socket, sys, threading, time, urllib.parse

path, seconds, root = sys.argv[1], float(sys.argv[2]), sys.argv[3]
heard = []
seen = []
posts = []
asked = []
# Has no address: only a proxy, which is given the whole URL, can load it.
elsewhere = "http://proxied.guard.invalid/index.html"

class Server(http.server.BaseHTTPRequestHandler):
    """The network: the page, and the headers each of its loads came with."""
    def do_GET(self):
        if self.path.startswith((elsewhere, "/index.html")):
            asked.append(self.path)
            seen.append((self.headers.get("user-agent", ""),
                         self.headers.get("cookie", "")))
            with open(root + "/index.html", "rb") as page_file:
                body = page_file.read()
            self.send_response(200)
            self.send_header("content-type", "text/html")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_error(404)

    def do_POST(self):
        length = int(self.headers.get("content-length", "0"))
        posts.append((self.path, self.rfile.read(length),
                      self.headers.get("content-type", ""),
                      self.headers.get("x-guard", ""),
                      self.headers.get("referer", "")))
        self.do_GET()

    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Server)
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = "http://127.0.0.1:%d" % server.server_address[1]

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

def call(number, method, **arguments):
    """A session call on the app's own session, and its result."""
    send(dict({"type": "session_call", "call": number, "session": "",
               "method": method}, **arguments))
    return hear_until(lambda e: e.get("type") == "session_result" and
                      e.get("call") == number)

def page_says(again):
    """The words of the page's title once it has loaded, or none."""
    done = hear_until(lambda e: e.get("type") == "title_changed" and
                      e.get("window") == 1 and
                      e.get("title", "").startswith("done|") and
                      e["title"].endswith("|" + again))
    # "done|<userAgent>|<document.cookie>|<localStorage x>|<search>"
    return ((done or {}).get("title", "").split("|") + ["", "", "", ""])[1:]

try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(path)
except OSError as failure:
    print("no socket: %s" % failure, flush=True)
    print("measured: 0 0 0 0 0 0 0 0 0 0 0", flush=True)
    sys.exit(0)
reader = connection.makefile("r", encoding="utf-8")

hello = {"type": "hello", "version": 1, "app_id": "guard.electron.session",
         "partition": "persist:electron-guard-session",
         "electron_version": "45.2.1", "resources_path": "/opt/guard/resources"}
send(hello)
ready = hear_until(lambda e: e["type"] in ("ready", "refused"))
agent_set = call(1, "set_user_agent", user_agent="GuardAgent/1")
cookie_set = call(2, "cookies_set",
                  details={"url": origin + "/", "name": "app", "value": "1"})
send({"type": "open_window", "window": 1, "url": origin + "/index.html"})
first = page_says("")
got = call(3, "cookies_get", filter={"url": origin + "/"})
cleared = call(4, "clear_storage_data")
# The renderer keeps its own copy of the page's localStorage, which hears of
# the clear on a pipe of its own, so a load right after clear_storage_data
# answers may still read the old item. Later loads only read: storage the
# clear missed reads back every time, a stale copy only until it hears.
second = ["", "", "", ""]
for attempt in range(1, 6):
    again = "?again%d" % attempt
    send({"type": "load_url", "window": 1, "url": origin + "/index.html" + again})
    second = page_says(again)
    if second[1] == "" and second[2] == "none":
        break
    time.sleep(0.2)

# Cookies alone, as an app signing out asks: no other storage to clear.
signed_out = call(6, "clear_data", data_types=["cookies"])

# A session in memory has no code cache to move.
in_memory = call(7, "set_code_cache_path", session="guard-memory",
                 path="/tmp/domicile-electron-session-memory-code")
# The partition's code cache started with it, so this one moves it.
moved = call(5, "set_code_cache_path", path="/tmp/domicile-electron-session-code")
send({"type": "load_url", "window": 1, "url": origin + "/index.html?moved"})
after_move = page_says("?moved")

send({"type": "load_url", "window": 1, "url": origin + "/index.html?posted",
      "load": {"headers": [["content-type", "text/plain"], ["x-guard", "1"]],
               "post_data": base64.b64encode(b"guard body").decode(),
               "referrer": {"url": origin + "/from", "policy": "default"}}})
page_says("?posted")
send({"type": "load_url", "window": 1,
      "url": "data:text/html," + urllib.parse.quote(
          "<script>document.title = ['done', document.baseURI, self.origin, "
          "'', '?based'].join('|')</script>"),
      "load": {"base_url_for_data_url": origin + "/base/"}})
based = page_says("?based")

# The server is the proxy too.
proxy = origin.removeprefix("http://")
engines = call(12, "resolve_proxy", url=elsewhere)
proxy_set = call(8, "set_proxy", mode="fixed_servers", proxy_rules=proxy)
named = call(9, "resolve_proxy", url=elsewhere)
send({"type": "load_url", "window": 1, "url": elsewhere + "?proxied"})
through = page_says("?proxied")
proxy_unset = call(10, "set_proxy", mode="system")
unnamed = call(11, "resolve_proxy", url=elsewhere)
send({"type": "load_url", "window": 1, "url": elsewhere + "?unproxied"})
failed = hear_until(lambda e: e.get("type") == "load_failed" and
                    "?unproxied" in json.dumps(e))

# Cookies with no expiry go with their session, in memory with all of it.
shared = ["", "guard-memory"]
for number, session in enumerate(shared, 20):
    send({"type": "session_call", "call": number, "session": session,
          "method": "cookies_set",
          "details": {"url": origin + "/", "name": "stays", "value": "1"}})
    hear_until(lambda e: e.get("type") == "session_result" and
               e.get("call") == number)
# Its session starts once it is called on.
other_run = {}
with socket.socket(socket.AF_UNIX) as other:
    other.settimeout(10)
    other.connect(path)
    requests = [hello] + [
        {"type": "session_call", "call": number, "session": session,
         "method": "cookies_get", "filter": {"url": origin + "/"}}
        for number, session in enumerate(shared, 1)]
    other.sendall("".join(json.dumps(each) + "\n"
                          for each in requests).encode())
    with other.makefile("r", encoding="utf-8") as answers:
        try:
            while len(other_run) < len(shared):
                event = json.loads(answers.readline() or "null")
                if event is None:
                    break
                if event.get("type") == "session_result":
                    other_run[event["call"]] = event
        except OSError as failure:
            print("the second run heard no more: %s" % failure, flush=True)
# Nothing says when it is gone.
time.sleep(1)
kept = []
for number, session in enumerate(shared, 30):
    send({"type": "session_call", "call": number, "session": session,
          "method": "cookies_get", "filter": {"url": origin + "/"}})
    kept.append(hear_until(lambda e: e.get("type") == "session_result" and
                           e.get("call") == number))

def has_cookie(result):
    return any(cookie.get("name") == "stays"
               for cookie in (result or {}).get("result") or [])

# The last run to go ends the session. The cookie is set again, for an engine
# that lost it above. The next run stays while it looks, as one that goes would
# end the session itself.
send({"type": "session_call", "call": 40, "session": "",
      "method": "cookies_set",
      "details": {"url": origin + "/", "name": "stays", "value": "1"}})
hear_until(lambda e: e.get("type") == "session_result" and e.get("call") == 40)
in_again = has_cookie(call(41, "cookies_get", filter={"url": origin + "/"}))
reader.close()
connection.close()
time.sleep(1)
ended = False
with socket.socket(socket.AF_UNIX) as next_run:
    next_run.settimeout(10)
    next_run.connect(path)
    next_run.sendall((json.dumps(hello) + "\n").encode())
    with next_run.makefile("r", encoding="utf-8") as answers:
        for number in range(1, 21):
            next_run.sendall((json.dumps(
                {"type": "session_call", "call": number, "session": "",
                 "method": "cookies_get",
                 "filter": {"url": origin + "/"}}) + "\n").encode())
            left = next((event for event in map(json.loads, answers)
                         if event.get("type") == "session_result" and
                         event.get("call") == number), None)
            if left is None:
                break
            if "error" not in left and not has_cookie(left):
                ended = True
                break
            time.sleep(0.25)

names = sorted(cookie.get("name") for cookie in
               ((got or {}).get("result") or []))
print("measured: %d %d %d %d %d %d %d %d %d %d %d" % (
    ready is not None and ready["type"] == "ready",
    agent_set is not None and "error" not in agent_set and
    first[0] == "GuardAgent/1" and len(seen) > 0 and
    seen[0][0] == "GuardAgent/1",
    cookie_set is not None and "error" not in cookie_set and
    "app=1" in first[1] and len(seen) > 0 and "app=1" in seen[0][1],
    names == ["app", "page"],
    cleared is not None and "error" not in cleared and first[2] == "none" and
    second[1] == "" and second[2] == "none" and
    signed_out is not None and "error" not in signed_out,
    in_memory is not None and "error" not in in_memory and
    moved is not None and "error" not in moved and after_move[0] != "",
    posts == [("/index.html?posted", b"guard body", "text/plain", "1",
               origin + "/from")],
    based[0] == origin + "/base/" and based[1] == origin,
    proxy_set is not None and "error" not in proxy_set and
    (named or {}).get("result") == "PROXY " + proxy and through[0] != "" and
    elsewhere + "?proxied" in asked and
    proxy_unset is not None and "error" not in proxy_unset and
    engines is not None and "error" not in engines and
    (unnamed or {}).get("result") == engines.get("result") and
    failed is not None and elsewhere + "?unproxied" not in asked,
    len(other_run) == len(shared) and
    all(has_cookie(each) for each in [*other_run.values(), *kept]),
    in_again and ended),
    flush=True)
server.shutdown()
PY

MEASURED="$(sed -n 's/^measured: //p' "$APP_LOG")"
echo
echo "measured: $MEASURED"
echo "  (ready agent cookie got cleared moved posted based proxied kept ended)"

# Which end to blame. `platform/core/engine/tests/test-electron-session-guard.sh`
# runs this block directly. MEASURED is "<ready> <agent> <cookie> <got>
# <cleared> <moved> <posted> <based> <proxied> <kept> <ended>".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1 1 1 1 1 1")
  PASSED="the app's session gave its page a user agent and a cookie, found \\
the page's own cookie, cleared what the page kept, moved its code cache and \
gave its page a proxy, its page's loads carried their options, and a second run \
of the app left its sessions as they were, which ended with the last"
  ;;
"0 "*)
  FAILURE="the Electron socket did not take the app's hello -- \\
guard-electron-socket.sh is the guard for that"
  ;;
"1 0 "*)
  FAILURE="the page did not load as the session's user agent: \\
ElectronApp::RunSessionCall keeps it on the session, OpenElectron must apply \\
it before the first navigation (UseUserAgent), and WebViewGuest::Navigate \\
must ask for the override"
  ;;
"1 1 0 "*)
  FAILURE="the page never had the cookie the app set: SetElectronCookie \\
must set it in the partition the app's windows load in (StorageOf)"
  ;;
"1 1 1 0 "*)
  FAILURE="cookies.get did not find both cookies for the page's URL: \\
GetElectronCookies, or ElectronCookieMatches dropped one"
  ;;
"1 1 1 1 0 "*)
  FAILURE="THE PAGE KEPT ITS COOKIES OR localStorage AFTER clearStorageData: \\
ClearElectronStorage must clear every storage of the session's partition -- or \
clearData of its cookies alone never answered, which RunElectronNetworkCall runs"
  ;;
"1 1 1 1 1 0 "*)
  FAILURE="setCodeCachePath stopped the session or its page: \\
SetDomicileCodeCachePath must move the partition's started code cache \\
(GeneratedCodeCacheContext::DomicileMoveTo), not initialize it again, and leave \
a partition in memory, which has none, as it is"
  ;;
"1 1 1 1 1 1 0 "*)
  FAILURE="A LOAD LOST ITS BODY, HEADERS OR REFERRER: ElectronGuestLoad and \\
WebViewGuest::NavigateWith must put each on the navigation"
  ;;
"1 1 1 1 1 1 1 0 "*)
  FAILURE="a data: page did not have the base address its load gave it: \\
WebViewGuest::NavigateWith must load it as LOAD_TYPE_DATA with \\
base_url_for_data_url"
  ;;
"1 1 1 1 1 1 1 1 0 "*)
  FAILURE="THE PAGE DID NOT USE THE APP'S PROXY, or kept it once taken back: \
DomicileWillStartNetwork (patch 0467) must put ElectronProxy in front of the \
engine's settings (FrontElectronProxy), and set_proxy must reach it \
(UseElectronProxy)"
  ;;
"1 1 1 1 1 1 1 1 1 0 "*)
  FAILURE="A SECOND RUN OF THE APP TOOK THIS ONE'S SESSION COOKIES as it went, \
or never saw them: EndSession must leave a partition another run is in \
(ElectronSessionIn)"
  ;;
"1 1 1 1 1 1 1 1 1 1 0")
  FAILURE="the session cookies outlived the app's last run: ~ElectronApp must \
end each session it used, and EndElectronSession delete its session cookies"
  ;;
*)
  FAILURE="there is no measurement here this guard can place ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-electron-session: $FAILURE" "$ENGINE_LOG"
echo "what the engine died of, if it did:" >&2
grep -n -A45 -E "FATAL|Check failed|Received signal" "$ENGINE_LOG" | head -150 >&2
echo "the app heard:" >&2
tail -20 "$APP_LOG" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
