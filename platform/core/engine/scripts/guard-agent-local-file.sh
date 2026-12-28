#!/usr/bin/env bash
# An agent let in to only some windows stays on the local file a window shows.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-agent-local-file.sh /build/chromium/src
#
# The shell (guard-agent-input-keeps-focus.js) draws a browser window on a
# local page this script writes: a link to a second file, and one that opens a
# third in the page's frame. The guard presses both as such an agent does, with
# `devtools` and `only_shared` on the engine's command socket. It asserts:
#
#   pressed     both presses reached the page
#   kept        the browser canceled both, and neither file loaded
#   script      Runtime.evaluate on the page is refused
#
# Control: NEGATIVE=1 leaves out `only_shared`, as for an agent with the whole
# desk. Both files must load and the script must run, so what the positive run
# stops is `only_shared`'s doing.
#
# Headless, with no compositor or client.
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
  annotate "guard-agent-local-file: no path to chromium/src was given"
  exit 1
fi

# NEGATIVE=1 runs the control; see the header.
NEGATIVE="${NEGATIVE:-0}"
WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-agent-local-file$WHICH-broker}"
COMMAND="${COMMAND:-/tmp/domicile-agent-local-file$WHICH-command}"
PROFILE="${PROFILE:-/tmp/domicile-agent-local-file$WHICH-profile}"
PAGES="${PAGES:-/tmp/domicile-agent-local-file$WHICH-pages}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-agent-local-file$WHICH-engine.log}"
FOR_SECONDS="${FOR_SECONDS:-90}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"
# The strip over the window, in CSS pixels. Not named `STRIP`: `nix develop
# .#full` exports STRIP=strip.
STRIP_HEIGHT="${STRIP_HEIGHT:-64}"
# Where the presses land in the window's page: the link that opens a file in
# the frame, then the one that leaves the page.
FRAME_LINK_X=100
PAGE_LINK_X=600
LINK_Y=100

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -rf "$PAGES"
  rm -f "$COMMAND"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-agent-local-file: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-agent-local-file: no python3, and the agent is driven by one"
  exit 77
}

fresh_broker
rm -rf "$PROFILE" "$PAGES"; mkdir -p "$PROFILE" "$PAGES"
rm -f "$ENGINE_LOG" "$COMMAND"

cat >"$PAGES/first.html" <<'HTML'
<!doctype html>
<style>
  body { margin: 0; }
  a { position: absolute; top: 0; width: 400px; height: 300px; }
  iframe { position: absolute; top: 320px; }
</style>
<a href="framed.html" target="part" style="left: 0">in the frame</a>
<a href="second.html" style="left: 420px">another file</a>
<iframe name="part"></iframe>
<script>
  addEventListener("mousedown", () => console.log("GUARD link-pressed"));
  addEventListener("load", () => console.log("GUARD first-loaded"));
</script>
HTML
echo '<script>console.log("GUARD framed-loaded")</script>' >"$PAGES/framed.html"
echo '<script>console.log("GUARD second-loaded")</script>' >"$PAGES/second.html"

# Waits up to `$1` quarter-seconds for `$2` to appear in `$3`.
wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# Sends JSON line $1 to the engine's command socket, and prints its answer.
asked() {
  python3 - "$COMMAND" "$1" <<'PY' 2>&1
import socket, sys

path, line = sys.argv[1], sys.argv[2]
try:
    connection = socket.socket(socket.AF_UNIX)
    connection.settimeout(15)
    connection.connect(path)
    connection.sendall((line + "\n").encode())
    print(connection.makefile().readline().strip())
except OSError as failure:
    print("no answer: %s" % failure)
PY
}

# `devtools` for window $1, method $2, params $3, for an agent let in to only
# some windows, or in the control for one with the whole desk.
ONLY_SHARED=true
[ "$NEGATIVE" = "1" ] && ONLY_SHARED=false
devtools() {
  asked "{\"type\":\"devtools\",\"version\":1,\"window\":\"$1\",\"only_shared\":$ONLY_SHARED,\"method\":\"$2\",\"params\":$3}"
}

# 1. The engine.
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?strip=$STRIP_HEIGHT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-agent-input-keeps-focus.js" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
for _ in $(seq 1 "$TRIES"); do
  grep -qF "GUARD shell-loaded" "$ENGINE_LOG" 2>/dev/null && [ -S "$COMMAND" ] && break
  sleep 0.25
done

# 2. A browser window, as `domicile open` opens one.
OPENED="$(asked "{\"type\":\"open_url\",\"version\":1,\"url\":\"file://$PAGES/first.html\"}")"
wait_for_line "$TRIES" "GUARD first-loaded" "$ENGINE_LOG"
# The shell logs the window's id from its own renderer, so the line can come
# after the page's: wait for it too.
wait_for_line "$TRIES" "GUARD window id=" "$ENGINE_LOG"
WINDOW="$(sed -n 's/.*GUARD window id=\([^" ]*\).*/\1/p' "$ENGINE_LOG" | head -1)"
# Hit testing uses submitted compositor frames, and the page's first frame may
# lag its load.
sleep 3

# Waits until the engine's log has `$1` lines with `$2`, up to 10 s.
wait_for_count() {
  for _ in $(seq 1 40); do
    [ "$(count "$2")" -ge "$1" ] && return 0
    sleep 0.25
  done
  return 1
}
count() { # $1 pattern
  grep -cF "$1" "$ENGINE_LOG" 2>/dev/null
}
KEPT="was kept on the local file it shows"

# 3. The script, then the presses: the frame's link first, since the other
# leaves the page in the control.
SCRIPT="$(devtools "$WINDOW" Runtime.evaluate '{"expression":"6 * 7","returnByValue":true}')"
press() { # $1 x
  for kind in mousePressed mouseReleased; do
    devtools "$WINDOW" Input.dispatchMouseEvent \
      "{\"type\":\"$kind\",\"x\":$1,\"y\":$LINK_Y,\"button\":\"left\",\"buttons\":1,\"clickCount\":1}"
  done
}
PRESSED="$(press "$FRAME_LINK_X")"
if [ "$NEGATIVE" = "1" ]; then
  wait_for_count 1 "GUARD framed-loaded"
else
  wait_for_count 1 "$KEPT"
fi
PRESSED="$PRESSED $(press "$PAGE_LINK_X")"
if [ "$NEGATIVE" = "1" ]; then
  wait_for_count 1 "GUARD second-loaded"
else
  wait_for_count 2 "$KEPT"
fi
# A file that loads after all has by now.
sleep 1

SHELL_LOADED=$(count "GUARD shell-loaded")
FIRST=$(count "GUARD first-loaded")
PRESSES=$(count "GUARD link-pressed")
KEPT_TIMES=$(count "$KEPT")
FRAMED=$(count "GUARD framed-loaded")
SECOND=$(count "GUARD second-loaded")
contains() { # $1 text, $2 pattern
  case "$1" in *"$2"*) echo 1 ;; *) echo 0 ;; esac
}
RAN=$(contains "$SCRIPT" '"value":42')
REFUSED=$(contains "$SCRIPT" 'shows a local file')

echo "opened: $OPENED, window $WINDOW"
echo "script: ${SCRIPT:0:300}"
echo "pressed: ${PRESSED:0:300}"
echo "shell=$SHELL_LOADED first=$FIRST presses=$PRESSES kept=$KEPT_TIMES framed=$FRAMED second=$SECOND script-ran=$RAN script-refused=$REFUSED"

FAILURE=""
PASSED=""
if [ "$SHELL_LOADED" = "0" ]; then
  FAILURE="the shell page never ran: the module did not load, or it threw"
elif [ -z "$WINDOW" ] || [ "$FIRST" = "0" ]; then
  FAILURE="no browser window loaded the local page (open_url answered $OPENED), so nothing was pressed"
elif [ "$PRESSES" != "2" ]; then
  FAILURE="$PRESSES of 2 presses reached the page's links"
elif [ "$NEGATIVE" = "1" ]; then
  if [ "$FRAMED" != "0" ] && [ "$SECOND" != "0" ] && [ "$RAN" = "1" ] && [ "$KEPT_TIMES" = "0" ]; then
    PASSED="the control is sharp: an agent with the whole desk follows both links and runs its script"
  else
    FAILURE="the control's agent, with the whole desk, was stopped too (framed=$FRAMED second=$SECOND script-ran=$RAN kept=$KEPT_TIMES), so the positive run proves nothing"
  fi
elif [ "$FRAMED" != "0" ] || [ "$SECOND" != "0" ]; then
  FAILURE="THE AGENT REACHED ANOTHER LOCAL FILE (framed=$FRAMED second=$SECOND). See AgentLocalFilesThrottle and WebViewGuest::KeepAgentToFile"
elif [ "$REFUSED" != "1" ]; then
  FAILURE="THE AGENT'S SCRIPT WAS NOT REFUSED ON A LOCAL FILE (answered ${SCRIPT:0:200}). See SendDevToolsNow"
elif [ "$KEPT_TIMES" != "2" ]; then
  FAILURE="neither file loaded, but the browser canceled $KEPT_TIMES of 2 links, so something else stopped them"
else
  PASSED="an agent let in to only some windows followed no link from a local file to another, in the page or its frame, and ran no script there"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi
annotate_from "guard-agent-local-file: $FAILURE" "$ENGINE_LOG"
echo "guard-agent-local-file: $FAILURE" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
