#!/usr/bin/env bash
# Checks that a <webview> says when its page plays sound, and that a shell can
# mute the page's site, for a speaker on a tab.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-sound.sh /build/chromium/src
#
# - The page plays a tone as it loads. The element must say `playingSound`; the
#   shell mutes the site, and `soundMuted` must turn on.
# - The shell reloads the page, which must still be muted: the site is, not
#   that page. Then it lets the site be heard, which must turn `soundMuted` off.
# - The page stops its tone, and `playingSound` must turn off.
# - Headless, with Chromium's fake audio output, so no sound card is needed:
#   the audio service measures the page's stream either way.
# - Control (`NEGATIVE=1`): the page is quiet. The shell must hear no change,
#   or the positive run's could come from the load.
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
  annotate "guard-webview-sound: no path to chromium/src was given"
  exit 1
fi

NEGATIVE="${NEGATIVE:-0}"
PAGE="tone"
[ "$NEGATIVE" = "1" ] && PAGE="quiet"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-sound-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-sound-profile}"
WIDTH="${WIDTH:-1024}"
HEIGHT="${HEIGHT:-768}"
FOR_SECONDS="${FOR_SECONDS:-90}"

# A run and its control keep separate logs so a failure can compare them.
WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-sound$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-sound$WHICH-http.log}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-webview-sound: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-sound: no python3, and the page in the window is served by one"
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

# 1. The page a browser window shows.
rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-sound-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-webview-sound: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-sound: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SITE="http://127.0.0.1:$PORT"

# 2. The engine, showing the shell module as a domicile:// document.
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --disable-audio-output \
  --autoplay-policy=no-user-gesture-required \
  --app="domicile://shell/?src=$SITE/$PAGE" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-wake-lock.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size="$WIDTH,$HEIGHT" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" ||
  echo "the shell page never ran" >&2
wait_for_line "$TRIES" "GUARD page-loaded" "$ENGINE_LOG" ||
  echo "nothing ever loaded in the window" >&2

PLAYING_LINE="GUARD webview-sound playing=true muted=false"
MUTED_LINE="GUARD webview-sound playing=true muted=true"
QUIET_LINE="GUARD webview-sound playing=false muted=false"
if [ "$NEGATIVE" = "1" ]; then
  # A fixed wait, not a poll, because the control expects an absence.
  sleep 5
else
  wait_for_line "$TRIES" "$PLAYING_LINE" "$ENGINE_LOG" ||
    echo "the shell never heard the page play" >&2
  # The last step, which needs the ones before it.
  wait_for_line 80 "$QUIET_LINE" "$ENGINE_LOG" ||
    echo "the shell never heard the page go quiet" >&2
fi

saw() { # $1 pattern
  grep -qF "$1" "$ENGINE_LOG" && echo 1 || echo 0
}

SAW_SHELL=$(saw "GUARD shell-loaded")
SAW_PAGE=$(saw "GUARD page-loaded")
SAW_TONE=$(saw "GUARD page-tone running")
SAW_PLAYING=$(saw "$PLAYING_LINE")
SAW_MUTED=$(saw "$MUTED_LINE")
SAW_RELOADED=$(saw "GUARD reloaded")
SAW_KEPT=$(saw "GUARD reloaded muted=true")
SAW_QUIET=$(saw "$QUIET_LINE")
SAW_ANY=$(saw "GUARD webview-sound")
# Only a change after the reload is the site let be heard.
SAW_HEARD=$(sed -n '/GUARD reloaded/,$p' "$ENGINE_LOG" |
  grep -qE "GUARD webview-sound playing=(true|false) muted=false" && echo 1 || echo 0)

echo
echo "shell=$SAW_SHELL page=$SAW_PAGE tone=$SAW_TONE"
echo "shell heard: playing=$SAW_PLAYING muted=$SAW_MUTED reloaded=$SAW_RELOADED still-muted=$SAW_KEPT heard-again=$SAW_HEARD quiet=$SAW_QUIET any=$SAW_ANY"
echo

# The verdict. `platform/core/engine/tests/test-webview-sound-guard.sh` runs this block.
FAILURE=""
PASSED=""
if [ "$SAW_SHELL" != "1" ]; then
  FAILURE="the shell page never ran: the harness did not load the module, or \
it threw"
elif [ "$SAW_PAGE" != "1" ]; then
  FAILURE="nothing loaded in the window. That is the guest: it was not made, \
attached or navigated"
elif [ "$NEGATIVE" = "1" ]; then
  if [ "$SAW_ANY" = "1" ]; then
    FAILURE="a quiet page reported a change to its sound, so the positive \
run's may come from the load rather than the tone"
  else
    PASSED="a quiet page reports no change to its sound"
  fi
elif [ "$SAW_TONE" != "1" ]; then
  FAILURE="the page's AudioContext never ran, so it played nothing. That is \
this harness: the autoplay flag, or the fake audio output"
elif [ "$SAW_PLAYING" != "1" ]; then
  FAILURE="THE SHELL NEVER HEARD THE PAGE PLAY. The page's tone ran, so \
WebViewGuest::OnAudioStateChanged never told the element (SoundChanged), or \
the element fired no domicile-sound-change"
elif [ "$SAW_MUTED" != "1" ]; then
  FAILURE="THE SITE WAS NOT MUTED: the shell called setSiteMuted(true) and \
soundMuted never turned on. That is WebViewGuest::SetSiteMuted, or \
DidUpdateAudioMutingState never reporting it"
elif [ "$SAW_RELOADED" != "1" ]; then
  FAILURE="the page never loaded again, so nothing after the mute was \
measured"
elif [ "$SAW_KEPT" != "1" ]; then
  FAILURE="THE NEXT PAGE WAS HEARD: the site is muted and its reloaded page \
is not. WebViewGuest::ApplySiteMuted must keep each page of the site muted"
elif [ "$SAW_HEARD" != "1" ]; then
  FAILURE="THE SITE STAYED MUTED: the shell called setSiteMuted(false) and \
soundMuted never turned off"
elif [ "$SAW_QUIET" != "1" ]; then
  FAILURE="the page went quiet and the shell still thinks it plays. \
WebViewGuest::OnAudioStateChanged must report it 2 seconds after it stops"
else
  PASSED="the shell heard the page play, muted its site across a reload, let \
it be heard, and heard it stop"
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-webview-sound: $FAILURE"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
