#!/usr/bin/env bash
# reloadIgnoringCache() on a <webview> fetches what the page loads from the
# network again, and reload() leaves it to the cache.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-reload-cache.sh /build/chromium/src
#
# Headless with software compositing: nothing is measured in pixels, and
# nothing is pressed.
#
# The page is guard-webview-reload-cache-server.py's, with a script the cache
# may keep for an hour. The shell loads it, reloads it, then reloads it past
# the cache. The server says what it was asked for, in order:
#
#   page script   the first load
#   page          reload(): the script is the cache's
#   page script   reloadIgnoringCache(): the script again, past any cache on
#                 the way (`Cache-Control: no-cache`)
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
  annotate "guard-webview-reload-cache: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-reload-cache-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-reload-cache-profile}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"

# Time for the shell to load, and then for its three loads.
FOR_SECONDS="${FOR_SECONDS:-90}"

ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-reload-cache-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-reload-cache-http.log}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-webview-reload-cache: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-reload-cache: no python3, and the page in the window is served by one"
  exit 77
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

# Waits for `$2` to appear in `$3`, for `$1` quarter-seconds.
wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The page: one local server, because `crux` cannot reach arbitrary hosts.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-reload-cache-server.py" --port 0 \
  >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-webview-reload-cache: its page server never came up" "$HTTP_LOG"
  echo "the server said:" >&2
  tail -20 "$HTTP_LOG" >&2
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-reload-cache: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SITE="http://127.0.0.1:$PORT"

# 2. The engine, on a domicile:// document, because the browser binds
#    WebViewGuestHost for that origin only.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?src=$SITE/page" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-reload-cache.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" || {
  annotate_from "guard-webview-reload-cache: the shell page never ran, so nothing here was ever set up" "$ENGINE_LOG"
  echo "the engine said:" >&2
  tail -40 "$ENGINE_LOG" >&2
  exit 1
}

# 3. The three loads.
wait_for_line "$TRIES" "GUARD done" "$ENGINE_LOG" ||
  echo "the shell never finished its three loads" >&2

SAW_CALLED=$(grep -qF "GUARD reloading-ignoring-cache" "$ENGINE_LOG" && echo 1 || echo 0)
ASKED="$(sed -n 's/^asked-for //p' "$HTTP_LOG" | tr '\n' ' ' | sed 's/ $//')"

echo
echo "called=$SAW_CALLED asked: $ASKED"
echo

# The verdict. `platform/core/engine/tests/test-webview-reload-cache-guard.sh` runs this block
# directly.
FAILURE=""
PASSED=""
if [ "$ASKED" = "page script page page script-no-cache" ]; then
  PASSED="reloadIgnoringCache() fetched the page's script again, which \
reload() left to the cache"
elif [ "$SAW_CALLED" != "1" ]; then
  FAILURE="the shell never reached reloadIgnoringCache(): the first two loads \
never finished (asked: $ASKED). This is the harness"
elif [ "$ASKED" = "page script page" ]; then
  FAILURE="reloadIgnoringCache() loaded nothing: the element has no such \
method, or it never reached WebViewGuest::ReloadIgnoringCache"
elif [ "$ASKED" = "page script page page" ]; then
  FAILURE="reloadIgnoringCache() took the page's script from the cache: it \
reloaded as reload() does"
else
  FAILURE="the server was asked for something else ($ASKED), so this run \
cannot tell the two reloads apart"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-webview-reload-cache: $FAILURE"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
echo "the server said:" >&2
tail -20 "$HTTP_LOG" >&2
exit 1
