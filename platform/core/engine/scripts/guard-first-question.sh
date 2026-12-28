#!/usr/bin/env bash
# Checks that what a new browser window's page asks before a <webview> shows it
# is asked once one does.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-first-question.sh /build/chromium/src
#
# A window's page loads from the moment it opens, so it can ask before the
# shell has drawn it. The shell (guard-first-question.js) draws each window 2 s
# late. One page asks `confirm()` as it loads, which must return the shell's
# yes. The other goes to another page as it loads, which must not wait for an
# element: the shell may never draw one. The third asks too, and its window
# closes without ever being drawn, which must end its question with a no. The
# guard also checks that each did so before anything was drawn or closed, or it
# measured nothing. guard-webview-empty-window.sh checks a download and a link
# for an application.
#
# Headless, with no compositor or client.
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
  annotate "guard-first-question: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-first-question-broker}"
COMMAND="${COMMAND:-/tmp/domicile-first-question-command}"
PROFILE="${PROFILE:-/tmp/domicile-first-question-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-first-question-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-first-question-http.log}"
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
  annotate "guard-first-question: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-first-question: no python3, which serves the pages"
  exit 77
}

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

rm -f "$HTTP_LOG"
python3 - >"$HTTP_LOG" 2>&1 <<'PY' &
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SCRIPTS = {
    "/ask": 'console.log("GUARD answer=" + confirm("Sure?"));',
    "/undrawn": 'console.log("GUARD undrawn=" + confirm("Sure?"));',
    "/move": 'location.href = "/moved";',
    "/moved": 'console.log("GUARD moved");',
}


class Pages(BaseHTTPRequestHandler):
    def do_GET(self):
        page = "<!doctype html><script>%s</script>" % SCRIPTS.get(self.path, "")
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page.encode())


server = ThreadingHTTPServer(("127.0.0.1", 0), Pages)
print("serving the pages on 127.0.0.1:%d" % server.server_address[1], flush=True)
server.serve_forever()
PY
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-first-question: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-first-question: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

fresh_broker
rm -rf "$PROFILE"
mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG" "$COMMAND"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-size=1024,768 \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-first-question.js" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# No early exit when these never come: the verdict says why.
wait_for_line $((FOR_SECONDS * 4)) "GUARD shell-loaded" "$ENGINE_LOG"
# A site each, so a page paused by its question holds up no other.
for PAGE in "127.0.0.1:$PORT/ask" "localhost:$PORT/move" "undrawn.localhost:$PORT/undrawn"; do
  python3 - "$COMMAND" "http://$PAGE" <<'PY'
import json, socket, sys

connection = socket.socket(socket.AF_UNIX)
connection.settimeout(15)
connection.connect(sys.argv[1])
asked = {"type": "open_url", "version": 1, "url": sys.argv[2]}
connection.sendall(json.dumps(asked).encode() + b"\n")
print("open_url was answered: " + connection.makefile().readline().strip())
PY
done
wait_for_line $((FOR_SECONDS * 4)) "GUARD drawn" "$ENGINE_LOG"
wait_for_line 40 "GUARD answer=" "$ENGINE_LOG"
wait_for_line 40 "GUARD moved" "$ENGINE_LOG"
wait_for_line 40 "GUARD undrawn=" "$ENGINE_LOG"

# The log's line number of the first `$1`, or 0.
line_of() {
  grep -nF -m 1 -- "$1" "$ENGINE_LOG" | cut -d: -f1 | grep . || echo 0
}
DRAWN="$(line_of "GUARD drawn")"
ASKED="$(line_of "domicile: a <webview>'s page opened a dialog; asking the shell.")"
MOVED="$(line_of "GUARD moved")"
ANSWER="$(sed -n 's/.*"GUARD answer=\([a-z]*\)".*/\1/p' "$ENGINE_LOG" | head -1)"
CLOSED="$(line_of "GUARD closed")"
ENDED="$(line_of "GUARD undrawn=false")"
echo "lines: asked $ASKED, moved $MOVED, drawn $DRAWN, closed $CLOSED, its question ended $ENDED; the answer: ${ANSWER:-none}"

PASSED=""
FAILURE=""
if [ "$DRAWN" = 0 ]; then
  FAILURE="the shell never drew a window"
elif [ "$ASKED" = 0 ] || [ "$ASKED" -gt "$DRAWN" ]; then
  FAILURE="the page did not ask before its window was drawn, so nothing was measured"
elif [ "$ANSWER" != "true" ]; then
  FAILURE="THE QUESTION WAS LOST (answer: ${ANSWER:-none}): what a page asks \
before its first <webview> attaches never reached it (WebViewGuest::AskOnceShown)"
elif [ "$MOVED" = 0 ] || [ "$MOVED" -gt "$DRAWN" ]; then
  FAILURE="a page with no element could not go to another page until it had \
one (WebViewGuest::AskToNavigate)"
elif [ "$ENDED" = 0 ]; then
  FAILURE="the question of a window that closed undrawn never ended \
(WebViewGuest::StopWaitingToBeShown)"
elif [ "$CLOSED" = 0 ] || [ "$ENDED" -lt "$CLOSED" ]; then
  FAILURE="the undrawn window's question ended before it closed, so nothing \
was measured"
else
  PASSED="a page's question waits for its window's first <webview>, and its \
navigation does not, and a window that closes undrawn ends its question"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-first-question: $FAILURE"
echo "guard-first-question: $FAILURE" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
