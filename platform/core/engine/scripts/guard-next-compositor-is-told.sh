#!/usr/bin/env bash
# When the compositor restarts, the engine tells the next one what the shell's
# page holds with it. The page says none of it again.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-next-compositor-is-told.sh /build/chromium/src
#
# Why: a new compositor knows nothing of the page. One that never hears
# `sync_frames` stops syncing a window's content with its popups.
#
# The page calls `syncFrames()` and `searchFiles()`, and
# guard-next-compositor-is-told-compositor.py hangs up without an answer, then
# takes the engine's next channel.
#
# THE READINGS, each 1 when that channel heard it.
#
#   size     `set_desktop_size`
#   density  `set_device_pixel_ratio`
#   frames   `sync_frames`
#   search   `search_files`
#
# The control: the first channel heard all four too, or nothing is measured.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"
# shellcheck source=platform/core/engine/scripts/lib-profile.sh
. "$SCRIPTS/lib-profile.sh"
# shellcheck source=platform/core/engine/scripts/lib-broker.sh
. "$SCRIPTS/lib-broker.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-next-compositor-is-told: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-next-compositor-is-told-broker}"
CONTROL="${CONTROL:-/tmp/domicile-next-compositor-is-told-control}"
PROFILE="${PROFILE:-/tmp/domicile-next-compositor-is-told-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-next-compositor-is-told-engine.log}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-next-compositor-is-told-socket.log}"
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
  annotate "guard-next-compositor-is-told: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-next-compositor-is-told: no python3, and the compositor's end of the control socket is one"
  exit 77
}

fresh_broker
rm -f "$CONTROL"; rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 tries, $2 pattern, $3 file
  for _ in $(seq 1 "$1"); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

rm -f "$SOCKET_LOG"
python3 "$SCRIPTS/guard-next-compositor-is-told-compositor.py" --socket "$CONTROL" \
  >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-next-compositor-is-told: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-next-compositor-is-told.js" \
  --domicile-control-socket="$CONTROL" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

heard() { # $1 channel, $2 line type
  grep -qxF "$1 said: $2" "$SOCKET_LOG" && echo 1 || echo 0
}
told() { # $1 channel
  echo "$(heard "$1" set_desktop_size) $(heard "$1" set_device_pixel_ratio) $(heard "$1" sync_frames) $(heard "$1" search_files)"
}

wait_for_line $((FOR_SECONDS * 4)) '"GUARD replaced"' "$ENGINE_LOG"
# The search is the last the engine tells it.
wait_for_line 60 "2 said: search_files" "$SOCKET_LOG"
MEASURED="$(told 1), $(told 2)"
echo "measured: $MEASURED"
echo "  (size density frames search, of the first compositor and the next)"

# platform/core/engine/tests/test-next-compositor-is-told-guard.sh runs this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1, 1 1 1 1")
  PASSED="the next compositor is told what the page holds"
  ;;
"1 1 1 1, 0 "* | "1 1 1 1, 1 0 "*)
  FAILURE="THE NEXT COMPOSITOR NEVER HEARD THE DESKTOP'S SIZE OR DENSITY, so \
it lays windows out for its placeholder: DomicileHost::ReportGeometry()"
  ;;
"1 1 1 1, 1 1 0 "*)
  FAILURE="THE NEXT COMPOSITOR NEVER HEARD THAT THE PAGE SYNCS FRAMES, so \
windows stop syncing with their popups: DomicileHost::syncFrames()"
  ;;
"1 1 1 1, 1 1 1 0")
  FAILURE="THE NEXT COMPOSITOR WAS NEVER ASKED FOR THE FILES, so the search \
never ends: DomicileHost::searchFiles()"
  ;;
*)
  FAILURE="the first compositor did not hear it all, so nothing was measured. \
This is the harness"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-next-compositor-is-told: $FAILURE"
echo "the compositor stand-in said:" >&2
tail -40 "$SOCKET_LOG" >&2
echo "the engine said:" >&2
tail -40 "$ENGINE_LOG" >&2
exit 1
