#!/usr/bin/env bash
# Guard: a shell focusing one <webview> and then another keeps focus on the
# second. The browser does not echo the first focus back to the shell.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-focus-not-echoed.sh /build/chromium/src
#
# Runs headless with software compositing, on guard-webview-focus-not-echoed.js:
# two browser windows side by side. Each round the shell focuses one, then the
# other in the same task, and reports the first taking focus again within a
# second. Late on a loaded machine, that echo named a window the shell had
# hidden, and no window kept the keyboard (Domicile #3645).
#
# Assertions:
#
#   every round ran
#   the first window never took focus again (the claim)
#   the second window kept focus in every round
#
# NEGATIVE=1 is the control: the shell focuses the first window again itself
# 50 ms into each round, which must be reported.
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
  annotate "guard-webview-focus-not-echoed: no path to chromium/src was given"
  exit 1
fi

NEGATIVE="${NEGATIVE:-0}"
ROUNDS="${ROUNDS:-10}"

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-focus-echo-broker}"
PROFILE="${PROFILE:-/tmp/domicile-focus-echo-profile}"
FOR_SECONDS="${FOR_SECONDS:-90}"

WHICH=""
[ "$NEGATIVE" = "1" ] && WHICH="-negative"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-focus-echo$WHICH-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-focus-echo$WHICH-http.log}"

ECHO=real
[ "$NEGATIVE" = "1" ] && ECHO=fake

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-webview-focus-not-echoed: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-focus-not-echoed: no python3, which serves the page"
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

count() { # $1 pattern
  grep -cF "$1" "$ENGINE_LOG" 2>/dev/null
}

rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-guest-page.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 240 "serving" "$HTTP_LOG" || {
  annotate_from "guard-webview-focus-not-echoed: its page server never came up" "$HTTP_LOG"
  exit 1
}
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-focus-not-echoed: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SUBJECT="http://127.0.0.1:$PORT/page"

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?rounds=$ROUNDS&echo=$ECHO&src=$SUBJECT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-focus-not-echoed.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --window-size=1024,768 \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

TRIES=$((FOR_SECONDS * 4))
wait_for_line "$TRIES" "GUARD shell-loaded" "$ENGINE_LOG" || {
  annotate_from "guard-webview-focus-not-echoed: the shell page never ran" "$ENGINE_LOG"
  exit 1
}
# Each round takes 1.5 s, after both pages load.
wait_for_line $((TRIES + ROUNDS * 8)) "GUARD done" "$ENGINE_LOG" ||
  echo "the rounds never finished" >&2

RAN="$(count "GUARD round ")"
KEPT="$(count "kept=true")"
STRAYS="$(count "GUARD stray ")"

echo
echo "rounds=$ROUNDS ran=$RAN kept=$KEPT strays=$STRAYS"
grep -F "GUARD stray " "$ENGINE_LOG" | head -5 | sed 's/^/  /'
echo

# `platform/core/engine/tests/test-webview-focus-not-echoed-guard.sh` tests
# this block.
FAILURE=""
PASSED=""
if [ "$RAN" != "$ROUNDS" ]; then
  FAILURE="only $RAN of $ROUNDS rounds ran: the pages never loaded, or the \
shell's module stopped"
elif [ "$NEGATIVE" = "1" ]; then
  if [ "$STRAYS" -gt 0 ]; then
    PASSED="the control is sharp: the shell focusing the first window again \
is reported"
  else
    FAILURE="the control's own focus of the first window was not reported, \
so a clean positive run would mean nothing"
  fi
elif [ "$STRAYS" -gt 0 ]; then
  FAILURE="the window focused first took focus back $STRAYS times in $ROUNDS \
rounds: the browser told the shell of a focus it had asked for itself \
(FrameTree::FocusOuterFrameTrees)"
elif [ "$KEPT" != "$ROUNDS" ]; then
  FAILURE="the window focused last lost focus in $((ROUNDS - KEPT)) of \
$ROUNDS rounds"
else
  PASSED="in all $ROUNDS rounds the window focused last kept focus"
fi

if [ -n "$FAILURE" ]; then
  annotate_from "guard-webview-focus-not-echoed: $FAILURE" "$ENGINE_LOG"
  last_words "$ENGINE_LOG"
  exit 1
fi
echo "PASS: $PASSED"
