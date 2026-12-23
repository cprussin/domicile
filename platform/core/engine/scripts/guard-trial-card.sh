#!/usr/bin/env bash
# A shell the user is trying cannot cover or press the card that takes them
# back, and keeps the rest of the desk.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-trial-card.sh /build/chromium/src
#
# The engine runs on a headless desk of one 1024x768 display, with a hostile
# shell (guard-trial-card.js), and shows the card as the supervisor asks it to.
# domicile_desk_probe sends the input:
#
# - A click beside the card and a key must reach the shell, which then tries to
#   warp the pointer onto the card. Taken down, that card must say `hidden`.
# - A click on a second card, and a key after it, must keep the shell. The shell
#   must hear the key and not the click.
# - A click on a third card, which takes changes, must give it the keyboard: the
#   card must hear the key after it, and the shell must not.
#
# See docs/architecture/TRYING-A-SHELL.md.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-trial-card: no path to chromium/src was given"
  exit 1
fi

FOR_SECONDS="${FOR_SECONDS:-60}"
OUT="${OUT:-out/Domicile}"
WORK="$(mktemp -d /tmp/domicile-trial-card.XXXXXX)"
BROKER="$WORK/broker"
COMMAND="$WORK/command"
ENGINE_LOG="$WORK/engine.log"
PROBE_LOG="$WORK/probe.log"
# evdev's A.
KEY_A=30

ENGINE=""
cleanup() {
  # Wait for the engine, which writes its profile until it exits.
  [ -n "$ENGINE" ] && kill "$ENGINE" 2>/dev/null && wait "$ENGINE" 2>/dev/null
  rm -rf "$WORK"
}
trap cleanup EXIT

fail() {
  annotate_from "guard-trial-card: $1" "$ENGINE_LOG"
  tail -30 "$ENGINE_LOG" >&2
  echo "--- domicile_desk_probe ---" >&2
  cat "$PROBE_LOG" >&2
  echo "guard-trial-card: $1" >&2
  exit 1
}

for binary in chrome domicile_desk_probe; do
  [ -x "$CHROMIUM/$OUT/$binary" ] || {
    annotate "guard-trial-card: no $binary in $CHROMIUM/$OUT; build it with ./platform/core/engine/scripts/build.sh"
    exit 1
  }
done
command -v python3 >/dev/null || {
  skip "guard-trial-card: no python3, and the supervisor's end of the command socket is one"
  exit 77
}

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --domicile-headless-desk \
  --ozone-override-screen-size=1024,768 \
  --start-fullscreen \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-trial-card.js" \
  --domicile-own-screen-root="$SCRIPTS/guard-trial-card-page" \
  --domicile-command-socket="$COMMAND" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$WORK/profile" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
ENGINE=$!
touch "$PROBE_LOG"

supervisor() {
  timeout "$FOR_SECONDS" python3 "$SCRIPTS/guard-trial-card-supervisor.py" \
    --socket "$COMMAND" "$1" "$2"
}

# Clicks desk point $1 and types A, once $2 cards have been drawn and take
# presses.
click_once_drawn() {
  rm -f "$WORK/click"
  # Only a component build gives executables an `$ORIGIN` rpath, so the out
  # directory goes on LD_LIBRARY_PATH for libdomicile_engine.so.
  (cd "$CHROMIUM/$OUT" && \
    LD_LIBRARY_PATH="$CHROMIUM/$OUT${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
    ./domicile_desk_probe \
    --domicile-broker-socket="$BROKER" \
    --click-at="$1" --key="$KEY_A" --click-when="$WORK/click" \
    --for-seconds="$FOR_SECONDS") >>"$PROBE_LOG" 2>&1 &
  local probe=$!
  for _ in $(seq 1 $((FOR_SECONDS * 4))); do
    [ "$(grep -cF 'GUARD card for Harbor, back to Manganese' "$ENGINE_LOG")" -ge "$2" ] && break
    sleep 0.25
  done
  # A press in a card's first 700 ms is dropped.
  sleep 1
  touch "$WORK/click"
  wait "$probe"
}

for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  [ -S "$BROKER" ] && [ -S "$COMMAND" ] && break
  sleep 0.25
done
[ -S "$BROKER" ] && [ -S "$COMMAND" ] || fail "the engine never opened its sockets"

supervisor show 1 >"$WORK/first" 2>&1 &
FIRST=$!
click_once_drawn 512,300 1 || fail "the click beside the card was not sent"
supervisor hide 2 >"$WORK/hidden" 2>&1
wait "$FIRST"

supervisor show 3 >"$WORK/second" 2>&1 &
SECOND=$!
click_once_drawn 512,708 2 || fail "the click on the card was not sent"
wait "$SECOND"

supervisor show-changes 4 >"$WORK/third" 2>&1 &
THIRD=$!
click_once_drawn 512,708 3 || fail "the click on the card that takes changes was not sent"
wait "$THIRD"

HEARD="$(grep -oE 'GUARD (pointerdown|keydown) [^"]*' "$ENGINE_LOG")"
WANTED="GUARD pointerdown 512,300
GUARD keydown KeyA
GUARD keydown KeyA"

[ "$(cat "$WORK/hidden")" = '{"type": "set"}' ] ||
  fail "taking the card down answered [$(cat "$WORK/hidden")]"
[ "$(cat "$WORK/first")" = '{"change": null, "picked": "hidden", "type": "trial_card"}' ] ||
  fail "the card that was taken down answered [$(cat "$WORK/first")]"
[ "$(cat "$WORK/second")" = '{"change": null, "picked": "keep", "type": "trial_card"}' ] ||
  fail "the card whose button was clicked answered [$(cat "$WORK/second")]: the shell covered it, or its page did not hear the click"
[ "$(cat "$WORK/third")" = '{"change": "KeyA", "picked": "change", "type": "trial_card"}' ] ||
  fail "the card that takes changes answered [$(cat "$WORK/third")]: it did not hear the key"
[ "$HEARD" = "$WANTED" ] ||
  fail "the shell heard [$HEARD] where [$WANTED] was owed: the click beside the card and the first two keys"

echo "PASS: the shell could not cover or press the card, and kept the rest of the desk"
