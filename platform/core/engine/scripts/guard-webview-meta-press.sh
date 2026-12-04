#!/usr/bin/env bash
# Guard: a press made with Meta held over a browser window reaches the shell's
# document, with its drag and release, and not the page in the window.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-meta-press.sh /build/chromium/src
#
# Headless with software compositing, like guard-webview-click.sh: nothing here
# is measured in pixels.
#
# A shell moves and resizes windows on Meta+drag, and draws the grab that
# catches it only once it hears Meta. Upstream hit-tests a press made with
# Meta, or just after it, into the <webview>'s guest, so the shell never sees
# the drag. Patch 0311 sends it to the desk's page.
#
# Assertions, each meaningful only if the previous one holds:
#
#   the shell page ran
#   a press on the strip reached the shell's document (the harness works)
#   the guest page loaded
#   the Meta+right drag in the window reached the shell's document on the
#     <webview>, with Meta (the claim), then its drag and its release
#   the page in the window got no press
#
# NEGATIVE=1 drags without Meta. The press must then land in the guest and not
# in the shell's document, which shows the positive run's reading is Meta's.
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
  annotate "guard-webview-meta-press: no path to chromium/src was given"
  exit 1
fi

NEGATIVE="${NEGATIVE:-0}"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-meta-press-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-meta-press-profile}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"
# Not `STRIP`: `nix develop .#full` exports STRIP=strip. See
# guard-webview-click.sh.
STRIP_HEIGHT="${STRIP_HEIGHT:-64}"
CHROME_X=$((WIDTH / 2))
CHROME_Y=$((STRIP_HEIGHT / 2))
WINDOW_X=$((WIDTH / 2))
WINDOW_Y=$((STRIP_HEIGHT + (HEIGHT - STRIP_HEIGHT) / 2))
DRAG_TO=$((WINDOW_X + 100))
FOR_SECONDS="${FOR_SECONDS:-90}"

WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-meta-press$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-meta-press$WHICH-http.log}"
MOUSE_LOG="${MOUSE_LOG:-/tmp/domicile-webview-meta-press$WHICH-mouse.log}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-webview-meta-press: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-meta-press: no python3, and the page in the window and the drag are both driven by one"
  exit 77
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. Serve the window's page locally; `crux` cannot reach external hosts.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-guest-page.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-webview-meta-press: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-meta-press: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SUBJECT="http://127.0.0.1:$PORT/page"

# 2. Start the engine on the shell module. Presses go in over the debugging
#    port, which routes them as platform presses; see guard_webview_devtools.py.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?strip=$STRIP_HEIGHT&src=$SUBJECT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-meta-press.js" \
  --remote-debugging-port=0 \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" || {
  annotate_from "guard-webview-meta-press: the shell page never ran, so nothing here was ever set up" "$ENGINE_LOG"
  tail -40 "$ENGINE_LOG" >&2
  exit 1
}
DEBUG_PORT="$(devtools_port "$PROFILE" "$TRIES")" || {
  annotate_from "guard-webview-meta-press: the engine never said which debugging port it took" "$ENGINE_LOG"
  exit 1
}
wait_for_line "$TRIES" "GUARD guest-loaded" "$ENGINE_LOG" ||
  echo "nothing ever loaded in the window" >&2
# Hit testing uses submitted frames, and the guest's first may lag its load.
sleep 3

# 3. Click the strip: a harness check.
python3 "$SCRIPTS/guard-webview-click-mouse.py" \
  --port "$DEBUG_PORT" --x "$CHROME_X" --y "$CHROME_Y" >"$MOUSE_LOG" 2>&1 ||
  echo "the click on the strip could not be driven; see $MOUSE_LOG" >&2
wait_for_line 20 "GUARD shell-pointerdown target=div" "$ENGINE_LOG" ||
  echo "the shell's document never reported the click on the strip" >&2

# 4. Drag in the window with the right button, which resizes; with Meta held
#    unless this is the control.
META_FLAG=(--meta)
[ "$NEGATIVE" = "1" ] && META_FLAG=()
python3 "$SCRIPTS/guard-webview-click-mouse.py" \
  --port "$DEBUG_PORT" --x "$WINDOW_X" --y "$WINDOW_Y" --button right \
  --drag-to "$DRAG_TO" "${META_FLAG[@]}" >>"$MOUSE_LOG" 2>&1 ||
  echo "the drag in the window could not be driven; see $MOUSE_LOG" >&2

# A fixed wait, not a poll: the control checks for lines that must not appear.
sleep 5

saw() { # $1 pattern
  grep -qF "$1" "$ENGINE_LOG" && echo 1 || echo 0
}
SAW_SHELL=$(saw "GUARD shell-loaded")
SAW_STRIP=$(saw "GUARD shell-pointerdown target=div")
SAW_PAGE=$(saw "GUARD guest-loaded")
SAW_PRESS=$(saw "GUARD shell-pointerdown target=webview meta=true")
SAW_PLAIN_PRESS=$(saw "GUARD shell-pointerdown target=webview meta=false")
SAW_DRAG=$(saw "GUARD shell-drag target=webview")
SAW_RELEASE=$(saw "GUARD shell-pointerup target=webview")
SAW_GUEST=$(saw "GUARD guest-mousedown")

echo
echo "shell=$SAW_SHELL strip=$SAW_STRIP loaded=$SAW_PAGE"
echo "the shell's document saw over the window: meta-press=$SAW_PRESS plain-press=$SAW_PLAIN_PRESS drag=$SAW_DRAG release=$SAW_RELEASE"
echo "the page in the window saw: press=$SAW_GUEST"
echo

# `platform/core/engine/tests/test-webview-meta-press-guard.sh` tests this
# block. Checks run in dependency order.
FAILURE=""
PASSED=""
if [ "$SAW_SHELL" != "1" ]; then
  FAILURE="the shell page never ran, so nothing here was set up. This is the \
harness: the module did not load or it threw; the engine log has its console"
elif [ "$SAW_STRIP" != "1" ]; then
  FAILURE="no press reached the shell's document on its own strip, so no \
press was delivered at all. This is the harness, not the routing"
elif [ "$SAW_PAGE" != "1" ]; then
  FAILURE="nothing ever loaded in the window, so the drag landed in an empty \
frame. That is the guest: it was not made, attached or navigated"
elif [ "$NEGATIVE" = "1" ]; then
  if [ "$SAW_GUEST" != "1" ]; then
    FAILURE="the control's plain press never reached the page in the window, \
so the positive run's reading cannot be told from a press that reaches no \
guest at all. That is this harness or the element's box"
  elif [ "$SAW_PLAIN_PRESS" = "1" ]; then
    FAILURE="a press made without Meta reached the shell's document instead \
of the page in the window: every press over a browser window goes to the \
desk, not only Meta's, so pages lose their clicks. That is the router's \
IsDeskPress"
  else
    PASSED="the control is sharp: a press made without Meta lands in the page \
in the window, so what the positive run reads is Meta's"
  fi
elif [ "$SAW_PRESS" != "1" ]; then
  FAILURE="THE DEFECT: a press made with Meta over a browser window never \
reached the shell's document, so a Meta+drag the shell has not drawn its grab \
for goes to the page. That is patch 0311's FindMouseEventTarget branch"
elif [ "$SAW_GUEST" = "1" ]; then
  FAILURE="the Meta press reached the shell's document and the page in the \
window too, so the page still acts on it. Only one target may get a press"
elif [ "$SAW_DRAG" != "1" ] || [ "$SAW_RELEASE" != "1" ]; then
  FAILURE="the Meta press reached the shell's document and its drag or \
release did not, so the shell's grab is left held. That is patch 0311's \
desk_press_ state in DispatchMouseEvent"
else
  PASSED="a press made with Meta over a browser window reached the shell's \
document with its drag and release, and the page in the window got none, so \
the shell's grab starts whether or not it was drawn yet"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-webview-meta-press: $FAILURE"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
echo "what the mouse did:" >&2
tail -20 "$MOUSE_LOG" >&2
exit 1
