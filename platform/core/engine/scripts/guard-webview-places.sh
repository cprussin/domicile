#!/usr/bin/env bash
# Checks that one page is live in two places of the desk at once, each scrolled
# on its own, for a shell that splits a window.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-places.sh /build/chromium/src
#
# The left half of the desk is a page in a <webview>, the right half an <app>
# showing the place its openPlace() opened (page_places.mojom). Asserted, in
# order, from screenshots:
#
#   drawn   the page is in its <webview>
#   twice   the place shows a part of the page the <webview> doesn't
#   live    the page changes that part, and the place shows it
#   apart   the page scrolls, and the place stays
#   moved   the place scrolls, and the page stays
#   swap    the page and the place trade where they are
#   frame   the place goes to the page's end, and shows a frame of another site, which draws itself
#   end     scrolled back from past the end, it leaves the end at once
#   next    the page goes to another, and both show that one
#
# Headless and software-composited like the other <webview> guards.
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
  annotate "guard-webview-places: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-places-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-places-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-places-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-places-http.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-webview-places: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-places: no python3, which serves the page and reads the desk"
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
python3 "$SCRIPTS/guard-webview-places-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG"
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-places: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-size=1000,800 \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --app="domicile://shell/?src=http://127.0.0.1:$PORT/page" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-places.js" \
  --remote-debugging-port=0 \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 --vmodule=frame_sink_broker=1 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
ENGINE=$!
STARTED+=("$ENGINE")

MEASURED=""
TRIES=$((FOR_SECONDS * 4))
if wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" &&
  DEBUG_PORT="$(devtools_port "$PROFILE" "$TRIES")"; then
  MEASURED="$(python3 "$SCRIPTS/guard-webview-places.py" \
    --port "$DEBUG_PORT" --tries "$FOR_SECONDS")"
fi
kill -0 "$ENGINE" 2>/dev/null || MEASURED="$MEASURED ended"
echo "measured: ${MEASURED:-nothing}"

# `platform/core/engine/tests/test-webview-places-guard.sh` runs this block.
FAILURE=""
PASSED=""
case "$MEASURED" in
*ended) FAILURE="the engine ended" ;;
"drawn=ok twice=ok live=ok apart=ok moved=ok swap=ok frame=ok end=ok next=ok "*)
  PASSED="one page is live in two places, each scrolled on its own"
  ;;
*next=*) FAILURE="the place didn't follow its page to the next one" ;;
*end=*) FAILURE="scrollPlace() went past the page's end" ;;
*frame=*) FAILURE="the place left out a frame of another site" ;;
*swap=*) FAILURE="swapPlace() didn't trade the page and the place" ;;
*moved=*) FAILURE="scrollPlace() didn't scroll the place alone" ;;
*apart=*) FAILURE="the page's own scrolling moved the place" ;;
*live=*) FAILURE="the place stood still as its page changed" ;;
*twice=*) FAILURE="the <app> never showed the page's place" ;;
"drawn=ok "*) FAILURE="openPlace() was refused" ;;
*) FAILURE="the page was never drawn in its <webview>" ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi
annotate_from "guard-webview-places: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
