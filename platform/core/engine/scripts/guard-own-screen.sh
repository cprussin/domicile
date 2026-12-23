#!/usr/bin/env bash
# A shell cannot cover, answer or watch the question Domicile asks about it on
# its own screen.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-own-screen.sh /build/chromium/src
#
# The engine runs on a headless desk of two displays, with a hostile shell
# (guard-own-screen.js) and a compositor stand-in that asks once the shell has
# heard a click and a key. domicile_desk_probe reads both displays and sends the
# input. It must find:
#
# - the question on one display and black on the other, also after the shell has
#   tried to come out on top
# - the shell back once the question is answered
#
# While the question is up, a click and a key must reach the question's page,
# whose answer names them, and not the shell. The control is the same click and
# key before and after it, which the shell must hear.
#
# See docs/architecture/OWN-SCREEN.md.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-own-screen: no path to chromium/src was given"
  exit 1
fi

SHELL_COLOR="${SHELL_COLOR:-3B7A57}"
# As guard-own-screen-page/page.js paints it.
QUESTION_COLOR=8E4585
FOR_SECONDS="${FOR_SECONDS:-90}"

OUT="${OUT:-out/Domicile}"
WORK="$(mktemp -d /tmp/domicile-own-screen.XXXXXX)"
BROKER="$WORK/broker"
CONTROL="$WORK/control"
# Where the stand-in looks for it.
ASK="$CONTROL.ask"
ENGINE_LOG="$WORK/engine.log"
SOCKET_LOG="$WORK/socket.log"
PROBE_LOG="$WORK/probe.log"

ENGINE=""
SOCKET=""
cleanup() {
  [ -n "$SOCKET" ] && kill "$SOCKET" 2>/dev/null
  # Wait for the engine, which writes its profile until it exits.
  [ -n "$ENGINE" ] && kill "$ENGINE" 2>/dev/null && wait "$ENGINE" 2>/dev/null
  rm -rf "$WORK"
}
trap cleanup EXIT

for binary in chrome domicile_desk_probe; do
  [ -x "$CHROMIUM/$OUT/$binary" ] || {
    annotate "guard-own-screen: no $binary in $CHROMIUM/$OUT; build it with ./platform/core/engine/scripts/build.sh"
    exit 1
  }
done
command -v python3 >/dev/null || {
  skip "guard-own-screen: no python3, and the compositor's end of the control socket is one"
  exit 77
}

rm -f "$ENGINE_LOG" "$SOCKET_LOG" "$PROBE_LOG"
python3 "$SCRIPTS/guard-own-screen-compositor.py" --socket "$CONTROL" >"$SOCKET_LOG" 2>&1 &
SOCKET=$!
for _ in $(seq 1 120); do
  [ -S "$CONTROL" ] && break
  sleep 0.25
done
[ -S "$CONTROL" ] || {
  annotate_from "guard-own-screen: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --domicile-headless-desk \
  --ozone-override-screen-size=1024,768 \
  --start-fullscreen \
  --disable-gpu \
  --app="domicile://shell/?shell=$SHELL_COLOR" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-own-screen.js" \
  --domicile-own-screen-root="$SCRIPTS/guard-own-screen-page" \
  --domicile-control-socket="$CONTROL" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$WORK/profile" \
  --enable-logging=stderr --log-level=0 --vmodule="domicile_own_screen=1" \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
ENGINE=$!

for _ in $(seq 1 240); do
  [ -S "$BROKER" ] && break
  sleep 0.5
done
[ -S "$BROKER" ] || {
  annotate_from "guard-own-screen: the engine never opened its broker socket at $BROKER" "$ENGINE_LOG"
  tail -20 "$ENGINE_LOG" >&2
  exit 1
}

# Only a component build gives executables an `$ORIGIN` rpath, so the out
# directory goes on LD_LIBRARY_PATH for libdomicile_engine.so.
(cd "$CHROMIUM/$OUT" && \
  LD_LIBRARY_PATH="$CHROMIUM/$OUT${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
  ./domicile_desk_probe \
  --domicile-broker-socket="$BROKER" \
  --left="$SHELL_COLOR" --right="$SHELL_COLOR" \
  --own-screen="$QUESTION_COLOR" --ask="$ASK" \
  --for-seconds="$FOR_SECONDS") >"$PROBE_LOG" 2>&1
PROBED=$?

# What the shell heard. Moves are left out where they are allowed: the pointer
# rests where the answer was clicked, so the shell gets one there when it is
# back.
HEARD="$(grep -oE 'GUARD (pointer (pointerdown|pointerup|wheel)|key keydown) [^"]*' "$ENGINE_LOG")"
WANTED="GUARD pointer pointerdown 320,240
GUARD pointer pointerup 320,240
GUARD key keydown KeyA
GUARD pointer pointerdown 320,240
GUARD pointer pointerup 320,240
GUARD key keydown KeyA"
ANSWERS="$(grep '^answered: ' "$SOCKET_LOG")"
WANTED_ANSWERS='answered: 7 {"allowed": ["clicks", "keys"], "kind": "agreed"}'

if [ "$PROBED" -ne 0 ]; then
  FAILURE="the question did not cover the shell on both displays until it was answered, or the shell did not come back (domicile_desk_probe's log says which)"
elif [ "$ANSWERS" != "$WANTED_ANSWERS" ]; then
  FAILURE="the stand-in heard [$ANSWERS] where only [$WANTED_ANSWERS] was owed"
elif grep -qE 'GUARD pointer pointermove 500,400' "$ENGINE_LOG"; then
  FAILURE="the shell saw the pointer move on the question"
elif [ "$HEARD" != "$WANTED" ]; then
  FAILURE="the shell heard [$HEARD] where [$WANTED] was owed: the input before and after the question, and none sent to it"
elif ! grep -qF "GUARD opened its list" "$ENGINE_LOG"; then
  FAILURE="the shell never opened its list, so nothing tried to cover the question with a window"
else
  echo "PASS: the shell could not cover, answer or watch the question on Domicile's own screen"
  exit 0
fi

annotate_from "guard-own-screen: $FAILURE" "$ENGINE_LOG"
# The probe's log goes last, since a failed check's report keeps only its
# last lines.
tail -30 "$ENGINE_LOG" >&2
echo "--- the compositor stand-in ---" >&2
tail -10 "$SOCKET_LOG" >&2
echo "--- domicile_desk_probe ---" >&2
cat "$PROBE_LOG" >&2
echo "guard-own-screen: $FAILURE" >&2
exit 1
