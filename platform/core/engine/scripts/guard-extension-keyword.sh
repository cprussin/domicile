#!/usr/bin/env bash
# What is typed after an extension's address bar keyword goes to the extension
# (chrome.omnibox): it hears each text, what it suggests comes back, and Enter
# reaches it with activeTab on the page.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-keyword.sh /build/chromium/src
#
# Why: the shell draws the address bar, so Chrome's own never types to an
# extension. `<webview>`'s extensionKeywords(), suggestFromExtension(),
# enterToExtension() and stopTypingToExtension() do, through
# src/chrome/browser/domicile/domicile_extension_keywords.cc.
#
# Headless, with guard-extension-installer.sh's stand-in for the compositor
# naming the fixture as `unpacked`. The guard opens a browser window through
# the command socket, and the shell types to the fixture
# (guard-extension-keyword-extension/background.js says what it logs).
#
# THE READINGS.
#
#   installed  the fixture is installed and listening
#   shown      the window's page loaded
#   listed     its keyword, name and default suggestion, `%s` and all
#   heard      onInputStarted came before the first text, and each text came
#   suggested  its two suggestions came back in order, without their markup
#   slow       a text it never answered was answered once there was newer text
#   entered    onInputEntered had the suggestion's `content`
#   acted      it read the page with the activeTab Enter gave it
#   left       onInputCancelled came once, for the text after Enter, and not
#              for the one Enter took
#   nobody     the control: an extension that is not there suggests nothing,
#              and the fixture did not hear its Enter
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
  annotate "guard-extension-keyword: no path to chromium/src was given"
  exit 1
fi

EXTENSION="$SCRIPTS/guard-extension-keyword-extension"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-keyword-broker}"
CONTROL="${CONTROL:-/tmp/domicile-extension-keyword-control}"
COMMAND="${COMMAND:-/tmp/domicile-extension-keyword-command}"
PROFILE="${PROFILE:-/tmp/domicile-extension-keyword-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-keyword-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-keyword-socket.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-extension-keyword-http.log}"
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
  annotate "guard-extension-keyword: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-keyword: no python3, and the page and the compositor's end of the socket are served by one"
  exit 77
}

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

fresh_broker
rm -rf "$PROFILE"
mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG" "$SOCKET_LOG" "$HTTP_LOG" "$COMMAND" "$CONTROL"

# 1. The page. `--still`: it loads once, and then moves to `#ready`.
python3 "$SCRIPTS/guard-webview-content-script-server.py" \
  --port 0 --color 25A8F9 --still >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 60 "serving" "$HTTP_LOG" || {
  annotate_from "guard-extension-keyword: the page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-extension-keyword: the page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# 2. The compositor's end, naming the fixture.
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$EXTENSION" >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-keyword: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-extension-keyword.js" \
  --domicile-control-socket="$CONTROL" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 4. The browser window, as `domicile open` opens one, once the fixture is
#    listening. The rest is the fixture's.
TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" '"GUARD installed"' "$ENGINE_LOG"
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
for _ in $(seq 1 "$TRIES"); do
  grep -qE '"GUARD (done"|failed )' "$ENGINE_LOG" 2>/dev/null && break
  sleep 0.25
done
# What the fixture hears comes by another path than its answers.
wait_for_line 20 '"GUARD heard canceled"' "$ENGINE_LOG"
wait_for_line 20 '"GUARD acted on ' "$ENGINE_LOG"
sleep 1

# THE READINGS, each anchored on the quote Chromium puts after a console
# message -- see guard-windows-state.sh for why.
saw() { # $1 fixed string
  grep -qF -- "$1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0
}
heard() { # the fixture's events, in order, one a line
  sed -n 's/.*"GUARD heard \([^"]*\)".*/\1/p' "$ENGINE_LOG"
}

INSTALLED=$(saw '"GUARD installed"')
SHOWN=$(saw '"GUARD shown"')
LISTED=$(saw '"GUARD keywords [["dk","Domicile keyword guard","Guard %s"]]"')
HEARD=0
[ "$(heard | head -3 | tr '\n' ';')" = "started;changed slow;changed is;" ] &&
  HEARD=1
SUGGESTED=$(saw '"GUARD suggested ["Guard %s",["one","is & one"],["two","is two"]]"')
SLOW=$(saw '"GUARD slow []"')
ENTERED=$(saw '"GUARD heard entered one currentTab"')
ACTED=$(saw '"GUARD acted on a page for a content script"')
LEFT=0
# Chromium sends onInputEntered once activeTab is granted, so it may come after
# the next text's events.
[ "$(heard | grep -v '^entered ' | tail -n +4 | tr '\n' ';')" = \
  "started;changed again;canceled;" ] && LEFT=1
NOBODY=0
[ "$(saw '"GUARD nobody []"')" = 1 ] && ! heard | grep -q "nobody" && NOBODY=1

MEASURED="$INSTALLED $SHOWN $LISTED $HEARD $SUGGESTED $SLOW $ENTERED $ACTED \
$LEFT $NOBODY"
echo
echo "measured: $MEASURED"
echo "what the extension and the shell said:"
grep -F '"GUARD ' "$ENGINE_LOG" | tail -30 || true

# WHICH END TO BLAME. `platform/core/engine/tests/test-extension-keyword-guard.sh`
# runs this block directly. MEASURED is "<installed> <shown> <listed> <heard>
# <suggested> <slow> <entered> <acted> <left> <nobody>".
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1 1 1 1 1")
  PASSED="an extension heard what was typed after its keyword, its suggestions \
came back, Enter reached it with the page, and it heard the user leave"
  ;;
"0 "*)
  FAILURE="the fixture was never installed and listening: the control \
channel, the installer, or ExtensionTray"
  ;;
"1 0 "*)
  FAILURE="the window's page never loaded: the command socket's open_url \
opened no browser window, or the shell did not draw it"
  ;;
"1 1 0 "*)
  FAILURE="extensionKeywords() did not list the fixture's keyword with its \
default suggestion: PageKeywords::List, or the page has no \
ActiveTabPermissionGranter"
  ;;
"1 1 1 0 "*)
  FAILURE="the fixture did not hear onInputStarted and then each text: \
PageKeywords::Suggest"
  ;;
"1 1 1 1 0 "*)
  FAILURE="the fixture's suggestions did not come back as it gave them: \
OnOmniboxSuggestionsReady, or its request's number"
  ;;
"1 1 1 1 1 0 "*)
  FAILURE="a text the fixture never answers was left waiting, or got the \
newer one's suggestions: PageKeywords::Suggest"
  ;;
"1 1 1 1 1 1 0 "*)
  FAILURE="Enter never reached the fixture: PageKeywords::Enter"
  ;;
"1 1 1 1 1 1 1 0 "*)
  FAILURE="the fixture could not act on the page after Enter: the activeTab \
grant in ExtensionOmniboxEventRouter::OnInputEntered"
  ;;
"1 1 1 1 1 1 1 1 0 "*)
  FAILURE="onInputCancelled did not come once, for the text after Enter: \
PageKeywords::Stop"
  ;;
"1 1 1 1 1 1 1 1 1 0")
  FAILURE="the control failed: an extension that is not there suggested \
something, or the fixture heard its Enter"
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED): the run did \
not get as far as reading"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-extension-keyword: $FAILURE" "$ENGINE_LOG"
echo "the compositor stand-in said:" >&2
tail -20 "$SOCKET_LOG" >&2
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
echo "what the server was asked for:" >&2
tail -20 "$HTTP_LOG" >&2
exit 1
