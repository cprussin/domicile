#!/usr/bin/env bash
# Checks that a shell can list the links and controls a browser window's page
# shows and press each, as the user's own click would.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-hint-targets.sh /build/chromium/src
#
# - The page has a link, a button in a closed shadow tree and a button in an
#   iframe of another site, whose renderer is its own. All three are listed; a
#   link below the fold, one under a cover and a disabled button are not.
# - Each hears a trusted click. The link's is for a new window, which opens.
# - Listing a window that isn't there rejects, and pressing an element that
#   isn't there answers false. So does pressing any of them once the window
#   shows another site's page, even one just like it.
# - Headless: the presses are the engine's own, not input the desk draws.
# - Control (`NEGATIVE=1`): the page `inert`, without its iframe. No press would reach any of
#   it, so nothing may be listed and nothing may hear a click.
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
  annotate "guard-webview-hint-targets: no path to chromium/src was given"
  exit 1
fi

NEGATIVE="${NEGATIVE:-0}"
PAGE="page"
WANT=3
# A run and its control keep separate files so both can run at once.
WHICH=""
if [ "$NEGATIVE" = "1" ]; then
  PAGE="inert"
  WANT=0
  WHICH="-negative"
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-hint-targets$WHICH-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-hint-targets$WHICH-profile}"
COMMAND="${COMMAND:-$PROFILE-command}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-hint-targets$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-hint-targets$WHICH-http.log}"
FOR_SECONDS="${FOR_SECONDS:-90}"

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
  annotate "guard-webview-hint-targets: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-hint-targets: no python3, and the page in the window is served by one"
  exit 77
}

fresh_broker
rm -f "$COMMAND" "$HTTP_LOG" "$ENGINE_LOG"
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

TRIES=$((FOR_SECONDS * 4))
wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qE "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The pages.
python3 "$SCRIPTS/guard-webview-hint-targets-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-webview-hint-targets: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-hint-targets: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
URL="http://127.0.0.1:$PORT/$PAGE"

# 2. The engine, with a renderer for every site so the iframe has its own.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --site-per-process \
  --app="domicile://shell/?page=$URL&want=$WANT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-hint-targets.js" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="1024,1400" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" ||
  echo "the shell page never ran" >&2

# 3. The window, opened as `domicile open` opens one.
OPENED="$(python3 - "$COMMAND" "$URL" <<'PY' 2>&1
import json, socket, sys

try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(10)
    connection.connect(sys.argv[1])
    line = json.dumps({"type": "open_url", "version": 1, "url": sys.argv[2]})
    connection.sendall((line + "\n").encode())
    print(connection.makefile().readline().strip())
except OSError as failure:
    print("no answer: %s" % failure)
PY
)"
echo "opened: $OPENED"
wait_for_line "$TRIES" "GUARD (done|failed)" "$ENGINE_LOG" ||
  echo "the shell never finished" >&2
# The new window's page loads after the press that opened it. The control
# expects none, and has it to wait out.
[ "$NEGATIVE" = "1" ] && sleep 2
[ "$NEGATIVE" = "1" ] ||
  wait_for_line "$TRIES" "GUARD next-loaded" "$ENGINE_LOG" ||
  echo "the link opened nothing" >&2

saw() { # $1 pattern
  grep -qF "$1" "$ENGINE_LOG" && echo 1 || echo 0
}
# What the shell's line `GUARD $1 …` goes on to say, or nothing.
said() {
  grep -o "GUARD $1 [^\"]*" "$ENGINE_LOG" | head -1 | cut -d' ' -f3-
}

SAW_SHELL=$(saw "GUARD shell-loaded")
SAW_PAGE=$(saw "GUARD page-loaded")
UNKNOWN="$(said unknown-window)"
TARGETS="$(said targets)"
PRESSED="$(said pressed)"
GONE="$(said gone)"
STALE="$(said stale)"
REJECTED="$(said failed)"
CLICKS=$(grep -o "GUARD clicked what=[a-z]* trusted=true" "$ENGINE_LOG" | sort -u | wc -l)
UNTRUSTED=$(saw "trusted=false")
NEXT="$(said next-loaded)"

echo
echo "shell=$SAW_SHELL page=$SAW_PAGE unknown window=$UNKNOWN failed=$REJECTED"
echo "targets: $TARGETS pressed: $PRESSED gone: $GONE stale: $STALE"
echo "trusted clicks=$CLICKS untrusted=$UNTRUSTED new window: $NEXT"
echo

# The verdict. `platform/core/engine/tests/test-webview-hint-targets-guard.sh` runs this block.
FAILURE=""
PASSED=""
if [ "$SAW_SHELL" != "1" ]; then
  FAILURE="the shell page never ran: the harness did not load the module, or \
it threw"
elif [ "$SAW_PAGE" != "1" ]; then
  FAILURE="the page never loaded: the command socket opened no window, or the \
shell drew none"
elif [ -n "$REJECTED" ]; then
  FAILURE="a call rejected with $REJECTED: DomicileHost found no window with an \
id the desk listed"
elif [ "$UNKNOWN" != "name=InvalidStateError" ]; then
  FAILURE="listing a window that isn't there gave $UNKNOWN, not an \
InvalidStateError: DomicileHost::browserWindowHintTargets took a null answer"
elif [ -z "$TARGETS" ]; then
  FAILURE="browserWindowHintTargets() never answered: ListTargets in \
page_targets.cc waits for a frame that never will"
elif [ "$NEGATIVE" = "1" ] && [ "$TARGETS" != "page=0 frame=0 links=0" ]; then
  FAILURE="an inert page has targets ($TARGETS): PageTargetsAgent lists what no \
press reaches, so the positive run's list proves nothing"
elif [ "$NEGATIVE" = "1" ] && [ "$CLICKS" != "0" ]; then
  FAILURE="an inert page heard $CLICKS click(s): something other than \
PressTarget pressed it"
elif [ "$NEGATIVE" = "1" ]; then
  PASSED="a page no press reaches has no targets"
elif [ "$TARGETS" != "page=2 frame=1 links=1" ]; then
  FAILURE="the page's targets are $TARGETS, not page=2 frame=1 links=1: \
PageTargetsAgent missed one or listed one no press reaches"
elif [ "$PRESSED" != "3/3" ]; then
  FAILURE="$PRESSED were pressed: PageTargetsAgent::PointOn no longer finds \
what List just listed"
elif [ "$GONE" != "pressed=false" ]; then
  FAILURE="pressing an element that isn't there said $GONE: PressTarget \
pressed something else"
elif [ "$STALE" != "pressed=0 moved=true" ]; then
  FAILURE="pressing the first page's elements in the next one gave \
\"$STALE\", not none: a ref no longer names its document (DocumentNumber in \
page_targets.cc), or the window never left the page"
elif [ "$UNTRUSTED" != "0" ]; then
  FAILURE="the page heard an untrusted click: PressTarget's events are not the \
user's input"
elif [ "$CLICKS" != "3" ]; then
  FAILURE="$CLICKS of 3 elements heard a click: PressTarget's events went to \
the wrong widget or the wrong point"
elif [ "$NEXT" != "opened=true" ]; then
  FAILURE="the link pressed for a new window gave \"$NEXT\", not a window of \
its own: PressAt's Ctrl never reached the page"
else
  PASSED="each link and control is listed and hears a trusted click, and the \
link opens a new window"
fi
if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-webview-hint-targets: $FAILURE"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
