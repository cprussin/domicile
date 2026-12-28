#!/usr/bin/env bash
# An Electron app's own check of its pages' certificates
# (`session.setCertificateVerifyProc`): the engine asks the app about each one
# and the app has the last word, as in Electron. Then the TLS it leaves them
# (`session.setSSLConfig`). See "Requests" in
# docs/architecture/ELECTRON-APPS.md.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-electron-certificates.sh /build/chromium/src
#
# Set up as guard-electron-protocol.sh is, with an HTTPS server of its own on
# 127.0.0.1, whose certificate is self-signed and made at run time. A python
# client plays `electron-host`, and asserts, one load after another:
#
#   ready       the socket took the hello
#   asked       the engine asked the app about the server's certificate, with
#               its host, its own result and both chains
#   accepted    the page loaded once the app accepted the certificate
#   refused     a new check refused what the last one accepted: the load
#               failed with the check's error, and the server saw no request
#   left        with the engine's own result kept, and then with the check
#               taken away, the page's `certificate_error` asked as ever, and
#               no page loaded
#   final       the user's "Continue anyway", which the shell presses on every
#               page that fails, loads no page the app refused
#   again       a certificate the app's `certificate-error` listener let
#               through asked again at the next load, rather than being
#               remembered
#   tls         set_ssl_config held the next loads to TLS 1.2, then to TLS 1.2
#               without the cipher the last one used, then to TLS 1.3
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
  annotate "guard-electron-certificates: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-electron-certificates-broker}"
COMMAND="${COMMAND:-/tmp/domicile-electron-certificates-command}"
ELECTRON="${ELECTRON:-/tmp/domicile-electron-certificates-electron}"
CONTROL="${CONTROL:-/tmp/domicile-electron-certificates-control}"
PROFILE="${PROFILE:-/tmp/domicile-electron-certificates-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-electron-certificates-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-electron-certificates-socket.log}"
APP_LOG="${APP_LOG:-/tmp/domicile-electron-certificates-app.log}"
FOR_SECONDS="${FOR_SECONDS:-120}"

STARTED=()
CERTS=""
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -f "$COMMAND" "$CONTROL" "$ELECTRON"
  [ -n "$CERTS" ] && rm -rf "$CERTS"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-electron-certificates: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-electron-certificates: no python3, and the compositor and the app are both driven by one"
  exit 77
}
command -v openssl >/dev/null || {
  skip "guard-electron-certificates: no openssl to make the certificate with"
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

# 1. A certificate no store trusts.
CERTS="$(mktemp -d)"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 \
  -addext subjectAltName=IP:127.0.0.1 \
  -keyout "$CERTS/key.pem" -out "$CERTS/cert.pem" >"$CERTS/openssl.log" 2>&1 || {
  annotate_from "guard-electron-certificates: openssl could not make a certificate" "$CERTS/openssl.log"
  exit 1
}

# 2. The compositor's end of the control socket.
rm -f "$SOCKET_LOG"
python3 "$SCRIPTS/guard-app-module-compositor.py" --socket "$CONTROL" \
  >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-electron-certificates: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine, with the Electron socket.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-electron-certificates-module.js" \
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

# 4. The app: one connection, as `electron-host` holds one. Prints each event
# it hears, then what it measured.
python3 - "$ELECTRON" "$FOR_SECONDS" "$CERTS" "$ENGINE_LOG" \
  >"$APP_LOG" 2>&1 <<'PY'
import http.server, json, socket, ssl, sys, threading, time

path, seconds, certs = sys.argv[1], float(sys.argv[2]), sys.argv[3]
engine_log = sys.argv[4]
heard = []
served = []
# The TLS version and cipher of each page's connection, by its path.
spoken = {}

class Server(http.server.BaseHTTPRequestHandler):
    """The site: every path is a page titled by it."""
    def do_GET(self):
        served.append(self.path)
        spoken[self.path] = (self.connection.version(),
                             self.connection.cipher()[0])
        body = ("<!doctype html><title>%s</title>" % self.path).encode()
        self.send_response(200)
        self.send_header("content-type", "text/html")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass

class QuietServer(http.server.ThreadingHTTPServer):
    """A refused certificate ends the handshake, which is no fault here."""
    def get_request(self):
        plain, address = super().get_request()
        return context.wrap_socket(plain, server_side=True,
                                   do_handshake_on_connect=False), address

    def handle_error(self, request, client_address):
        print("a connection ended: %s" % sys.exc_info()[1], flush=True)

context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.load_cert_chain(certs + "/cert.pem", certs + "/key.pem")
server = QuietServer(("127.0.0.1", 0), Server)
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = "https://127.0.0.1:%d" % server.server_address[1]

def send(request):
    connection.sendall((json.dumps(request) + "\n").encode())

# What the app answers a certificate with, or None for a step that must not ask.
result = None
# Whether the app's certificate-error listener lets a page through.
allow = False

def hear_until(wanted):
    """Reads events until one matches `wanted` or time runs out, answering
    each certificate on the way. Gives what it read, the match last."""
    read = []
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        connection.settimeout(max(0.1, deadline - time.monotonic()))
        try:
            line = reader.readline()
        except (OSError, ValueError):
            break
        if not line:
            break
        event = json.loads(line)
        print("heard: %s" % line.strip()[:2000], flush=True)
        heard.append(event)
        read.append(event)
        if event["type"] == "certificate_check":
            send({"type": "certificate_check_answer", "ask": event["ask"],
                  "result": -3 if result is None else result})
        elif event["type"] == "certificate_error":
            send({"type": "certificate_answer", "ask": event["ask"],
                  "allow": allow})
        if wanted(event):
            return read
    return read + [None]

def load(name):
    """Loads the site's page `name`: what the app heard until it loaded or
    failed, and whether the site served it."""
    url = origin + "/" + name
    send({"type": "load_url", "window": 1, "url": url})
    read = hear_until(lambda e: (e["type"] == "load_failed" and
                                 e["url"] == url) or
                                (e["type"] == "title_changed" and
                                 e["title"] == "/" + name))
    return read, "/" + name in served

def pressed(name):
    """Waits until the shell pressed "Continue anyway" on the page `name`."""
    said = "GUARD pressed url=%s/%s " % (origin, name)
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        with open(engine_log, encoding="utf-8", errors="replace") as log:
            if said in log.read():
                return True
        time.sleep(0.1)
    return False

def of_type(read, name):
    return [e for e in read if e is not None and e["type"] == name]

def failed_with(read):
    last = read[-1]
    return (last["error_code"]
            if last is not None and last["type"] == "load_failed" else None)

try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(path)
except OSError as failure:
    print("no socket: %s" % failure, flush=True)
    print("measured: 0 0 0 0 0 0 0 0", flush=True)
    sys.exit(0)
reader = connection.makefile("r", encoding="utf-8")

send({"type": "hello", "version": 1, "app_id": "guard.electron.certificates",
      "partition": "persist:electron-guard-certificates",
      "electron_version": "45.2.1", "resources_path": "/opt/guard/resources"})
ready = hear_until(lambda e: e["type"] in ("ready", "refused"))[-1]
send({"type": "open_window", "window": 1, "url": "about:blank"})

def set_check(handle):
    send({"type": "certificate_check_handler", "session": "",
          "handle": handle})

set_check(True)
result = 0
read, accepted = load("accepted")
asked = any(e["hostname"] == "127.0.0.1" and
            e["error"] == "net::ERR_CERT_AUTHORITY_INVALID" and
            e["error_code"] == -202 and not e["known_root"] and
            e["session"] == "" and
            e["chain"][0]["subjectName"] == "127.0.0.1" and
            e["validated_chain"][0]["subjectName"] == "127.0.0.1"
            for e in of_type(read, "certificate_check"))
accepted = accepted and failed_with(read) is None

# A new check: what the last one accepted is asked about afresh.
set_check(True)
result = -2
read, was_served = load("refused")
refused = (len(of_type(read, "certificate_check")) > 0 and
           failed_with(read) == -2 and not was_served)

set_check(True)
result = -3
read, was_served = load("kept")
kept = (len(of_type(read, "certificate_check")) > 0 and
        len(of_type(read, "certificate_error")) > 0 and not was_served)

set_check(False)
result = None
read, was_served = load("taken-away")
taken = (len(of_type(read, "certificate_check")) == 0 and
         len(of_type(read, "certificate_error")) > 0 and not was_served)

# Loading it anyway would take a moment: its handshake, then its request.
final = pressed("taken-away")
time.sleep(2)
final = final and not {"/refused", "/kept", "/taken-away"} & set(served)

allow = True
again = True
for name in ("let-through", "let-through-again"):
    read, was_served = load(name)
    again = (again and was_served and
             len(of_type(read, "certificate_error")) > 0)

def spoken_with(name, **config):
    """The TLS version and cipher the page `name` loads with under `config`."""
    send({"type": "set_ssl_config", "session": "", **config})
    load(name)
    return spoken.get("/" + name, (None, None))

numbers = {each["name"]: each["id"] & 0xffff for each in context.get_ciphers()}
older, cipher = spoken_with("tls-1-2", max_version="tls1_2",
                            disabled_cipher_suites=[])
still_older, other = spoken_with(
    "tls-1-2-without-a-cipher", max_version="tls1_2",
    disabled_cipher_suites=[numbers[cipher]] if cipher in numbers else [])
newer, _ = spoken_with("tls-1-3", min_version="tls1_3",
                       disabled_cipher_suites=[])
tls = (older == still_older == "TLSv1.2" and other != cipher and
       newer == "TLSv1.3")

print("kept: %s, taken away: %s" % (kept, taken), flush=True)
print("tls: %s" % spoken, flush=True)
print("measured: %d %d %d %d %d %d %d %d" % (
    ready is not None and ready["type"] == "ready",
    asked, accepted, refused, kept and taken, final, again, tls), flush=True)
server.shutdown()
PY

MEASURED="$(sed -n 's/^measured: //p' "$APP_LOG")"
echo
echo "measured: $MEASURED"
echo "  (ready asked accepted refused left final again tls)"

# Which end to blame. `platform/core/engine/tests/test-electron-certificates-guard.sh`
# runs this block directly. MEASURED is "<ready> <asked> <accepted> <refused>
# <left> <final> <again> <tls>".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1 1 1")
  PASSED="the engine asked the app about the site's certificate, and the page \
loaded or not as the app said; without the app's word, the engine's own \
result stood, and each certificate error asked the app, \
whose refusal the user can't pass; and its pages used only the TLS it left \
them"
  ;;
"0 "*)
  FAILURE="the Electron socket did not take the app's hello -- \
guard-electron-socket.sh is the guard for that"
  ;;
"1 0 0 "*)
  FAILURE="THE ENGINE NEVER ASKED THE APP ABOUT THE CERTIFICATE: \
FrontElectronCertificates must put ElectronCertVerifier in front of an \
Electron partition's verifier as its network starts (patch 0433), and \
ElectronSessionIn must find the session whose check is set"
  ;;
"1 0 "*)
  FAILURE="the app was asked about the certificate with the wrong host, \
result or chain (the app's log has what it heard): \
ElectronCertificateCheckAsked"
  ;;
"1 1 0 "*)
  FAILURE="the page did not load although the app accepted its certificate: \
ElectronCertVerifier must answer the network with no error"
  ;;
"1 1 1 0 "*)
  FAILURE="A PAGE LOADED, OR DIDN'T FAIL AS THE APP SAID, ALTHOUGH THE APP \
REFUSED ITS CERTIFICATE: setting a check must clear what the network \
remembers (ElectronDesk::CertificateChecksChanged), and a refusal must be \
the connection's error"
  ;;
"1 1 1 1 0 "*)
  FAILURE="the engine's own result didn't stand once the app left it to the \
engine or took its check away (the app's log says which)"
  ;;
"1 1 1 1 1 0 "*)
  FAILURE="THE USER'S CONTINUE ANYWAY LOADED A PAGE THE APP REFUSED: \
WebViewGuest::ReportPageFailure must offer no way past an Electron page's \
certificate, and ProceedPastWarning must take none it didn't offer"
  ;;
"1 1 1 1 1 1 0 "*)
  FAILURE="A CERTIFICATE THE APP LET THROUGH ONCE WAS LET THROUGH AGAIN \
WITHOUT ASKING, or never loaded: SSLManager must not remember it for an \
Electron page (DomicileRemembersAllowedCertificates, patch 0434)"
  ;;
"1 1 1 1 1 1 1 0")
  FAILURE="A PAGE USED TLS THE APP TURNED OFF, or never loaded (the app's log \
has each page's version and cipher): FrontElectronProxy must put \
ElectronSslConfig in front of the engine's settings as the network starts, and \
set_ssl_config must reach it (UseElectronSslConfig)"
  ;;
*)
  FAILURE="there is no measurement here this guard can place ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-electron-certificates: $FAILURE" "$ENGINE_LOG"
echo "what the engine died of, if it did:" >&2
grep -n -A45 -E "FATAL|Check failed|Received signal" "$ENGINE_LOG" | head -150 >&2
echo "the app heard:" >&2
tail -20 "$APP_LOG" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
