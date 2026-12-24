#!/usr/bin/env bash
# A page runs in a window another page opened before a <webview> shows it.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-undrawn-popup.sh /build/chromium/src
#
# Headless and software-composited like the other <webview> guards. It reads
# the engine's log only.
#
# Why: content made no RenderWidgetHostView for such a window until the shell
# drew it. A dark background, WebXR and fullscreen all use the page's view, so
# each crashed the browser (patch 0414).
#
# A page opens a window. The page in it is dark and starts WebXR, and the shell
# draws the window once both are done. Asserted: the engine outlives them.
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
  annotate "guard-webview-undrawn-popup: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-undrawn-popup-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-undrawn-popup-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-undrawn-popup-engine.log}"
CONTROL="${CONTROL:-/tmp/domicile-webview-undrawn-popup-control}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-webview-undrawn-popup-control.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-undrawn-popup-http.log}"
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
  annotate "guard-webview-undrawn-popup: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-undrawn-popup: no python3, which serves the page"
  exit 77
}

rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-undrawn-popup-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
for _ in $(seq 1 240); do
  grep -qF "serving" "$HTTP_LOG" 2>/dev/null && break
  sleep 0.25
done
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-undrawn-popup: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

# The compositor's end, for a profile that lets a page open a window without a
# click.
PROFILES='{"profiles": [
  {"id": "default", "name": "Default", "color": "#0d9488", "private": false,
   "extensions": null, "protections": {"block_popups": false}},
  {"id": "private", "name": "Private", "color": "#a78bfa", "private": true,
   "extensions": null}],
  "default_profile": "default", "default_private_profile": "private",
  "sites": {}, "block_lists": [], "block_rules": []}'
rm -f "$SOCKET_LOG" "$CONTROL"
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --browser-profiles "$(tr -d '\n' <<<"$PROFILES")" \
  >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
for _ in $(seq 1 240); do
  grep -qF "listening on" "$SOCKET_LOG" 2>/dev/null && break
  sleep 0.25
done

fresh_broker
rm -rf "$PROFILE"
rm -f "$ENGINE_LOG"
mkdir -p "$PROFILE"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?src=http://127.0.0.1:$PORT/page" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-undrawn-popup.js" \
  --domicile-control-socket="$CONTROL" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
ENGINE=$!
STARTED+=("$ENGINE")

said() { grep -qF "GUARD $1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0; }

for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  [ "$(said popup-drawn)" = 1 ] && break
  kill -0 "$ENGINE" 2>/dev/null || break
  sleep 0.25
done
RUNNING=1
kill -0 "$ENGINE" 2>/dev/null || RUNNING=0

MEASURED="$RUNNING $(said shell-loaded) $(said page-handle=true) $(said popup-listed) $(said popup-loaded) $(said popup-drawn)"
echo "measured: $MEASURED"
echo "  (running shell-loaded page-has-a-handle popup-listed popup-loaded popup-drawn)"

# `platform/core/engine/tests/test-webview-undrawn-popup-guard.sh` runs this block.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1")
  PASSED="a page ran in a window that was not drawn yet"
  ;;
"0 1 1 "*)
  FAILURE="A PAGE IN A WINDOW NOT DRAWN YET ENDED THE ENGINE: it has \
no view, and its dark background or WebXR used one (patch 0414)"
  ;;
"0 "*) FAILURE="the engine ended before a page opened a window" ;;
"1 0 "*) FAILURE="the shell never ran" ;;
"1 1 0 "*) FAILURE="the page opened no window" ;;
"1 1 1 0 "*) FAILURE="the shell never heard of the window" ;;
"1 1 1 1 0 "*) FAILURE="the window's page never loaded" ;;
*) FAILURE="the shell never drew the window" ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi
annotate_from "guard-webview-undrawn-popup: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
