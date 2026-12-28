#!/usr/bin/env bash
# Checks that a page Chrome would open in a window of its own opens in one of
# the desk's (patch 0512).
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-chrome-windows.sh /build/chromium/src
#
# WHY THIS EXISTS. Chrome's code that opens a tab with no window in mind makes
# a Chrome window when it finds none. A desk never has one, and the shell does
# not draw it, so the page opened where nobody could see it.
#
# Headless. The compositor stand-in names the fixture as `unpacked`. Its
# offscreen document opens a new window, and then it uninstalls itself, which
# opens the page it named for that. Passes when the shell lists a window at each
# address and both pages load.
#
# A site's page inside the offscreen document opens windows too. It must not
# reach a page of the extension's that its manifest keeps from sites, which a
# window opened as if by the user would load.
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
  annotate "guard-extension-chrome-windows: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-chrome-windows-broker}"
PROFILE="${PROFILE:-/tmp/domicile-extension-chrome-windows-profile}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"

# How long the engine has to start, install the fixture and open its pages.
FOR_SECONDS="${FOR_SECONDS:-60}"

ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-chrome-windows-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-extension-chrome-windows-http.log}"
CONTROL="${CONTROL:-/tmp/domicile-extension-chrome-windows-control}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-chrome-windows-socket.log}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-extension-chrome-windows: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-chrome-windows: no python3, and the site and the compositor stand-in are both one"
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

# 1. The site: one local server, because the harness reaches no other host.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-extension-sign-in-server.py" --port 0 \
  >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-extension-chrome-windows: its site never came up" "$HTTP_LOG"
  echo "the server said:" >&2
  tail -20 "$HTTP_LOG" >&2
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-extension-chrome-windows: its site never said which port it took" "$HTTP_LOG"
  exit 1
}
SITE="http://127.0.0.1:$PORT"

# 2. The compositor's end, naming the fixture.
rm -f "$CONTROL" "$SOCKET_LOG"
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$SCRIPTS/guard-extension-chrome-windows-extension" \
  >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-chrome-windows: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine, on a domicile:// document, because the browser binds
#    WebViewGuestHost for that origin only.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?site=$SITE" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-extension-chrome-windows.js" \
  --domicile-control-socket="$CONTROL" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 4. The readings, each `GUARD` line anchored on the quotes Chromium puts round
#    a console message.
#
#   ran          the fixture asked for both pages
#   loaded       both pages ran, in a window or not
#   opened       the offscreen document's window was listed
#   uninstalled  the uninstall page's window was listed
#   kept         the site's page opened its own window, and not the extension's
#                private page
wait_for_line $((FOR_SECONDS * 4)) '"GUARD loaded /uninstalled"' "$ENGINE_LOG"
# The list reaches the shell apart from the page.
sleep 1
saw() { # $1 pattern
  grep -qF "$1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0
}
both() { # $1 and $2, each 1 or 0
  [ "$1$2" = "11" ] && echo 1 || echo 0
}
RAN="$(both "$(saw '"GUARD asked-for opened"')" "$(saw '"GUARD asked-for uninstalled"')")"
LOADED="$(both "$(saw '"GUARD loaded /opened"')" "$(saw '"GUARD loaded /uninstalled"')")"
OPENED="$(saw "\"GUARD window url=$SITE/opened\"")"
UNINSTALLED="$(saw "\"GUARD window url=$SITE/uninstalled\"")"
FROM_FRAME="$(saw "\"GUARD window url=$SITE/from-frame\"")"
if [ "$(saw '"GUARD loaded private"')" = "1" ]; then
  KEPT="opened"
else
  KEPT="$FROM_FRAME"
fi
MEASURED="$RAN $LOADED $OPENED $UNINSTALLED $KEPT"

echo
echo "measured: $MEASURED"
grep -oE '"GUARD (window|loaded|asked-for|failed) [^"]*"' "$ENGINE_LOG" || true

# platform/core/engine/tests/test-extension-chrome-windows-guard.sh runs this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1")
  PASSED="the pages Chrome opens with no window in mind are windows of the \
desk, and a site's page inside the extension's opened none of its private ones"
  ;;
*" opened")
  FAILURE="a site's page inside an extension's opened a page the extension \
keeps from sites: the window loaded as if the user had asked (the initiator \
CreateTab gives DeskOpener::OpenPage, patch 0512)"
  ;;
"0 "*)
  FAILURE="the fixture did not ask for both pages: it was not installed, or \
the /start page's tab never reached it. This is the harness, not the windows"
  ;;
"1 "?" 0 0 "?)
  FAILURE="neither page opened in a window of the desk: Navigate made a Chrome \
window for each, or DeskOpener::OpenPage found no shell (patch 0512)"
  ;;
"1 "?" 0 1 "?)
  FAILURE="an offscreen document's new window is no window of the \
desk (ChromeExtensionHostDelegate::CreateTab, patch 0512)"
  ;;
"1 "?" 1 0 "?)
  FAILURE="the uninstall page opened in no window of the desk (Navigate with \
no browser, patch 0512)"
  ;;
"1 1 1 1 0")
  FAILURE="the site's page inside the offscreen document opened no window of \
the desk, so nothing here says what it may open"
  ;;
"1 0 1 1 "?)
  FAILURE="the shell listed both windows and a page did not load in its own"
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-extension-chrome-windows: $FAILURE"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
echo "the compositor stand-in said:" >&2
tail -20 "$SOCKET_LOG" >&2
exit 1
