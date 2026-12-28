#!/usr/bin/env bash
# Guard: Escape in an extension's popup belongs to its page first.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-popup-escape.sh /build/chromium/src
#
# Runs headless with software compositing; nothing here is measured in pixels.
#
# In Chrome, Escape closes a popup unless its page uses the key: with a
# `<select>`'s list open, only the list closes. The shell draws the popup and
# closes it, so WebViewGuest passes on to it an Escape the page did not use, as
# `domicile-guest-keydown`, and one a page that hangs does not answer.
#
# Assertions, in order:
#
#   the popup has the keyboard and its list opens
#   Escape closes the list, and the shell hears nothing
#   Escape is the page's while it uses it (preventDefault)
#   Escape the page does not use reaches the shell
#   Escape reaches the shell within 3 seconds while the page hangs
#
# The keys come over DevTools, so the page gets them and passes them to its list.
# A real key goes to the list's own widget, which nothing here tries: see
# WebViewGuest::DomicileHoldKeyboardEvent.
#
# NEGATIVE=1 shows the same page as a tab. The shell must hear no Escape: what
# a user types in a page stays there.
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
  annotate "guard-extension-popup-escape: no path to chromium/src was given"
  exit 1
fi

# NEGATIVE=1 runs the control; see the header.
NEGATIVE="${NEGATIVE:-0}"
MODE="popup"
POPUP=1
if [ "$NEGATIVE" = "1" ]; then
  MODE="tab"
  POPUP=0
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-extension-popup-escape-broker}"
PROFILE="${PROFILE:-/tmp/domicile-extension-popup-escape-profile}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"

# Time allowed for the shell to load and attach and navigate a guest. Generous
# because the build machine is shared.
FOR_SECONDS="${FOR_SECONDS:-90}"

# Separate logs for the control run, so it does not overwrite the positive
# run's logs.
WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-popup-escape$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-extension-popup-escape$WHICH-http.log}"
KEY_LOG="${KEY_LOG:-/tmp/domicile-extension-popup-escape$WHICH-key.log}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-extension-popup-escape: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-extension-popup-escape: no python3, and the page in the window and the keystrokes are all driven by one"
  exit 77
}

fresh_broker
rm -rf "$PROFILE"
mkdir -p "$PROFILE"

# Waits up to `$1` quarter seconds for `$2` to appear in `$3`.
wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. Serve the window's page locally; `crux` cannot reach external hosts.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-extension-popup-escape-server.py" --port 0 \
  >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-extension-popup-escape: its page server never came up" "$HTTP_LOG"
  echo "the server said:" >&2
  tail -20 "$HTTP_LOG" >&2
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-extension-popup-escape: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SUBJECT="http://127.0.0.1:$PORT/page"
echo "serving a popup at $SUBJECT"

# 2. Start the engine on a domicile:// page, the only origin WebViewGuestHost
#    is bound for. `--app` matches how `domicile` runs it.
#
#    Keys go in over `--remote-debugging-port`, since there is no keyboard; see
#    guard-webview-keyboard-key.py.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?keyboard=page&popup=$POPUP&src=$SUBJECT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-escape.js" \
  --remote-debugging-port=0 \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 3. Wait for the guest page.
TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD focused" "$ENGINE_LOG" ||
  echo "the popup never took the keyboard" >&2
DEBUG_PORT="$(devtools_port "$PROFILE" "$TRIES")" || {
  annotate_from "guard-extension-popup-escape: the engine never said which debugging port it took" "$ENGINE_LOG"
  exit 1
}

# 4. Press keys in the popup, and count the Escapes the shell hears after each.
: >"$KEY_LOG"
press() { # $1 code, $2 key, $3 evdev, $4 vkey, $5 a modifier's flag
  # A hung page answers no key, and the driver waits for the answer.
  # shellcheck disable=SC2086
  timeout 5 python3 "$SCRIPTS/guard-webview-keyboard-key.py" \
    --port "$DEBUG_PORT" --code "$1" --key "$2" \
    --evdev "$3" --windows-key-code "$4" ${5:-} >>"$KEY_LOG" 2>&1
}
escape() { press Escape Escape 1 27; }
heard() { grep -cF "GUARD guest-key Escape" "$ENGINE_LOG"; }
saw() { grep -qF "GUARD $1" "$ENGINE_LOG" && echo 1 || echo 0; }

press ArrowDown ArrowDown 108 40 --alt
wait_for_line 20 "GUARD list open" "$ENGINE_LOG" ||
  echo "the list never opened" >&2
escape
wait_for_line 20 "GUARD list closed" "$ENGINE_LOG" ||
  echo "the list never closed" >&2
sleep 2
LIST=$(heard)

press KeyK k 37 75
wait_for_line 20 "GUARD keeps true" "$ENGINE_LOG" ||
  echo "the page never heard k" >&2
escape
wait_for_line 20 "GUARD kept" "$ENGINE_LOG" ||
  echo "the page never heard its own Escape" >&2
sleep 2
KEPT=$(heard)

press KeyK k 37 75
wait_for_line 20 "GUARD keeps false" "$ENGINE_LOG" ||
  echo "the page never heard the second k" >&2
escape
sleep 2
UNUSED=$(heard)

press KeyH h 35 72
wait_for_line 20 "GUARD hangs" "$ENGINE_LOG" ||
  echo "the page never hung" >&2
sleep 1
escape &
sleep 3
HUNG=$(heard)

MEASURED="$MODE $(saw "focused") $(saw "list open") $(saw "list closed") \
$(saw "kept") $(saw "hangs") $LIST $KEPT $UNUSED $HUNG"
echo
echo "measured: $MEASURED"
echo "  (mode focused opened closed used hung, and the Escapes heard after the"
echo "   list closed, the page used one, it used none, and it hung)"

# Which end to blame. `platform/core/engine/tests/test-extension-popup-escape-guard.sh`
# runs this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"popup 1 1 1 1 1 0 0 1 2")
  PASSED="Escape closed the popup's list, stayed with the page while it used \
the key, and reached the shell when it did not and when the page hung"
  ;;
"tab 1 1 1 1 1 0 0 0 0")
  PASSED="the control is sharp: a tab's page keeps every Escape"
  ;;
"popup 0 "[01]" "[01]" "[01]" "[01]" "* | "tab 0 "[01]" "[01]" "[01]" "[01]" "*)
  FAILURE="the popup never took the keyboard, so no key here reached it"
  ;;
"popup 1 0 "[01]" "[01]" "[01]" "* | "tab 1 0 "[01]" "[01]" "[01]" "*)
  FAILURE="the list never opened, so Escape had nothing to close first: the \
key did not reach the page, or the page's list drew nowhere"
  ;;
"popup 1 1 0 "[01]" "[01]" "* | "tab 1 1 0 "[01]" "[01]" "*)
  FAILURE="Escape did not close the list: the page never had the key"
  ;;
"popup 1 1 1 0 "[01]" "* | "tab 1 1 1 0 "[01]" "*)
  FAILURE="the page never heard the Escape it uses"
  ;;
"popup 1 1 1 1 0 "* | "tab 1 1 1 1 0 "*)
  FAILURE="the page never hung, so the last reading is of nothing"
  ;;
"tab "*)
  FAILURE="A TAB'S ESCAPE REACHED THE SHELL, which is told of a popup's only \
(WebViewGuest::HandleKeyboardEvent)"
  ;;
"popup 1 1 1 1 1 0 0 0 "*)
  FAILURE="THE SHELL NEVER HEARD AN ESCAPE THE POPUP DID NOT USE, so it can't \
close the popup without taking the key from the page \
(WebViewGuest::HandleKeyboardEvent)"
  ;;
"popup 1 1 1 1 1 0 0 1 1")
  FAILURE="A POPUP THAT HANGS KEPT ESCAPE, so the user can't close it with the \
key (WebViewGuest::WatchEscape)"
  ;;
*)
  FAILURE="THE SHELL HEARD AN ESCAPE THE PAGE USED, which closes the popup \
under it (WebViewGuest::HandleKeyboardEvent, EscapeWatch)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-extension-popup-escape: $FAILURE" "$ENGINE_LOG"
echo "the page's and the shell's steps, in order:" >&2
grep -F "GUARD " "$ENGINE_LOG" >&2
echo "what the keystrokes did:" >&2
tail -20 "$KEY_LOG" >&2
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
