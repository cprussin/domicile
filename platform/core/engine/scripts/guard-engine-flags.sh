#!/usr/bin/env bash
# A Chromium flag set over the command socket waits for the engine's next
# start, takes effect there, and is left out under --no-experiments.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-engine-flags.sh /build/chromium/src
#
# WHAT IT ASSERTS, over four starts on one profile:
# 1. overlay-scrollbars is at its default; a flag that weakens a protection
#    (site-isolation-trial-opt-out) is locked and the engine refuses to set it;
#    setting overlay-scrollbars changes only what is chosen.
# 2. It runs as chosen.
# 3. With --no-experiments it is still chosen and not running. Resetting it
#    puts the choice back to the default.
# 4. It runs at its default again.
#
# Its controls are in the run: the first start, and the third, must not run it.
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
  annotate "guard-engine-flags: no path to chromium/src was given"
  exit 1
fi

readonly FLAG="overlay-scrollbars"
readonly LOCKED="site-isolation-trial-opt-out"

FOR_SECONDS="${FOR_SECONDS:-60}"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-engine-flags-broker}"
COMMAND="${COMMAND:-/tmp/domicile-engine-flags-command}"
PROFILE="${PROFILE:-/tmp/domicile-engine-flags-profile}"
LOGS="${LOGS:-/tmp/domicile-engine-flags}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
    wait "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-engine-flags: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-engine-flags: no python3, which asks the command socket"
  exit 77
}

rm -rf "$PROFILE" "$LOGS"
mkdir -p "$PROFILE" "$LOGS"

# Starts the engine on $PROFILE and waits for its command socket. $1 names the
# start's log; the rest are more switches.
start() {
  LOG="$LOGS/$1-engine.log"
  shift
  fresh_broker
  rm -f "$COMMAND" "$LOG"
  "$CHROMIUM/$OUT/chrome" \
    --ozone-platform=headless \
    --disable-gpu \
    --app="domicile://shell/" \
    --domicile-shell-root="$SCRIPTS" \
    --domicile-shell-module="guard-browser-brand.js" \
    --domicile-command-socket="$COMMAND" \
    --no-sandbox --password-store=basic --no-first-run --disable-component-update \
    --user-data-dir="$PROFILE" \
    --enable-logging=stderr --log-level=0 \
    --domicile-broker-socket="$BROKER" "$@" >"$LOG" 2>&1 &
  ENGINE=$!
  STARTED+=("$ENGINE")
  # The shell's module ran, so the engine is up and answers.
  for _ in $(seq 1 $((FOR_SECONDS * 4))); do
    [ -S "$COMMAND" ] && grep -qF "GUARD brands " "$LOG" 2>/dev/null && return
    sleep 0.25
  done
  echo "the engine never came up ($LOG); the verdict below says what that means" >&2
}

# Stops the engine as a person quitting it does, so it writes its preferences.
stop() {
  kill -TERM "$ENGINE" 2>/dev/null
  wait "$ENGINE" 2>/dev/null
}

ask() {
  python3 "$SCRIPTS/guard-engine-flags-ask.py" "$1" "$COMMAND" "${@:2}" || echo unanswered
}

start first
FRESH="$(ask state "$FLAG")"
LOCK="$(ask state "$LOCKED")"
REFUSED="$(ask set "$LOCKED" 1)"
SET="$(ask set "$FLAG" 1)"
CHOSEN="$(ask state "$FLAG")"
stop

start second
RUNNING="$(ask state "$FLAG")"
stop

start third --no-experiments
LEFT_OUT="$(ask state "$FLAG")"
RESET="$(ask reset)"
CLEARED="$(ask state "$FLAG")"
stop

start fourth
DEFAULT="$(ask state "$FLAG")"
stop

echo "at first: $FRESH"
echo "the locked flag: $LOCK, and setting it: $REFUSED"
echo "set: $SET, then: $CHOSEN"
echo "the next start: $RUNNING"
echo "without flags: $LEFT_OUT, reset: $RESET, then: $CLEARED"
echo "the last start: $DEFAULT"

# WHICH END TO BLAME. `platform/core/engine/tests/test-engine-flags-guard.sh`
# runs the whole guard over a stand-in engine.
FAILURE=""
case "$FRESH" in
"0 0 "*" open in") ;;
*)
  FAILURE="a fresh profile does not list $FLAG at its default, and open to \
change ($FRESH): domicile_flags.cc, or the command socket"
  ;;
esac
if [ -z "$FAILURE" ] && [ "$LOCK / $REFUSED" != "0 0 switch protection in / refused" ]; then
  FAILURE="$LOCKED, which weakens a protection, is not locked ($LOCK), or the \
engine did not refuse to set it ($REFUSED): engine_flags.cc"
fi
if [ -z "$FAILURE" ] && [ "$SET / $CHOSEN" != "set / 1 ${FRESH#0 }" ]; then
  FAILURE="setting $FLAG did not change what is chosen, and only that \
($SET, then $CHOSEN): SetEngineFlag"
fi
if [ -z "$FAILURE" ] && [ "$RUNNING" != "1 1 on open in" ]; then
  FAILURE="$FLAG did not take effect at the next start ($RUNNING): the \
choice was not written, or Chromium did not read it"
fi
if [ -z "$FAILURE" ] && [ "$LEFT_OUT" != "1 0 $(cut -d' ' -f3 <<<"$FRESH") open out" ]; then
  FAILURE="--no-experiments did not leave $FLAG out and keep it chosen \
($LEFT_OUT): an engine that a flag breaks could not start"
fi
if [ -z "$FAILURE" ] && [ "$RESET / ${CLEARED%% *} / $DEFAULT" != "set / 0 / $FRESH" ]; then
  FAILURE="a reset did not put $FLAG back to its default ($RESET, then \
$CLEARED, then $DEFAULT): ResetEngineFlags"
fi

if [ -z "$FAILURE" ]; then
  echo "PASS: a flag waits for the next start, runs there, and is left out and reset when asked"
  exit 0
fi

annotate_from "guard-engine-flags: $FAILURE" "$LOG"
echo "guard-engine-flags: $FAILURE" >&2
for log in "$LOGS"/*-engine.log; do
  echo "the engine's last words ($log):" >&2
  last_words "$log" >&2
done
exit 1
