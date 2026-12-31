#!/usr/bin/env bash
# Checks the shell can switch a running ScreenCast portal cast to another
# window: the consumer stays on its node, and gets the other window's frames at
# its size.
#
#   nix develop .#full -c tools/testing/harnesses/e2e/tests/e2e-a-screen-cast-switches-windows.sh
#
# Starts its own session bus and headless `pipewire`, with no session manager,
# so the check links the consumer with `pw-link`. `domicile-test-screencast`
# is both the application's portal frontend and the shell.
set -u
ROOT="$(cd "$(dirname "$0")/../../../../.." && pwd)"
# shellcheck source=tools/testing/harnesses/e2e/lib/harness.sh
. "$ROOT/tools/testing/harnesses/e2e/lib/harness.sh"
# shellcheck source=tools/testing/harnesses/e2e/lib/test-client.sh
. "$ROOT/tools/testing/harnesses/e2e/lib/test-client.sh"

for tool in pipewire pw-link dbus-daemon; do
  command -v "$tool" >/dev/null || {
    echo "SKIP: no $tool here; run inside nix develop .#full, or install pipewire and dbus"
    exit 77
  }
done

BIN="$ROOT/target/debug/domicile-compositor"
READER="$ROOT/target/debug/domicile-test-cast-reader"
APP="$ROOT/target/debug/domicile-test-screencast"
cargo build -p domicile-compositor >/dev/null 2>&1 || {
  echo "the compositor did not build; run: nix develop .#full -c cargo build -p domicile-compositor"
  exit 1
}
for built in "$BIN" "$READER" "$APP"; do
  [ -x "$built" ] || { echo "no $built after building"; exit 1; }
done
build_test_client || exit 1

export XDG_RUNTIME_DIR="/tmp/domicile-rt-cast-switch"   # short: Unix socket path limit
rm -rf "$XDG_RUNTIME_DIR"; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
# Restore tokens go here, not to the user's state.
export XDG_STATE_HOME="$XDG_RUNTIME_DIR/state"
SOCK="$XDG_RUNTIME_DIR/c.sock"
LOG="$(mktemp)"; PWLOG="$(mktemp)"; FRAMES="$(mktemp)"; RLOG="$(mktemp)"
SAID="$(mktemp)"; OTHERS=""; ALOG="$(mktemp)"; GO="$XDG_RUNTIME_DIR/go"
BUS=""; PW=""; COMP=""; CLIENT=""; READING=""; ASKING=""
# TERM, not KILL: bash prints "Killed" when reaping a SIGKILLed child.
cleanup() {
  exec 3>&- 2>/dev/null
  kill $ASKING $READING $OTHERS $CLIENT $COMP $PW $BUS 2>/dev/null; wait 2>/dev/null
  rm -f "$LOG" "$PWLOG" "$FRAMES" "$RLOG" "$SAID" "$ALOG"; rm -rf "$XDG_RUNTIME_DIR"
}
trap cleanup EXIT

dbus-daemon --session --nofork --nopidfile --address="$DBUS_SESSION_BUS_ADDRESS" >/dev/null 2>&1 &
BUS=$!
pipewire >"$PWLOG" 2>&1 &
PW=$!
for _ in $(seq 1 100); do
  [ -S "$XDG_RUNTIME_DIR/pipewire-0" ] && [ -S "$XDG_RUNTIME_DIR/bus" ] && break; sleep 0.05
done
# Exit 1: there is no compositor yet for a harness helper to check, and
# without a bus or pipewire there is nothing to cast through.
[ -S "$XDG_RUNTIME_DIR/bus" ] || { echo "ERROR: dbus-daemon made no socket"; exit 1; }
[ -S "$XDG_RUNTIME_DIR/pipewire-0" ] || {
  echo "ERROR: pipewire made no socket; it said:"; tail -20 "$PWLOG"; exit 1
}

TITLE="cast-me"; OTHER="then-me"
NO_COLOR=1 RUST_LOG=info,domicile_compositor=debug \
  "$BIN" --session "$SOCK.session" --chrome-socket "$SOCK" >"$LOG" 2>&1 &
COMP=$!
for _ in $(seq 1 200); do [ -S "$XDG_RUNTIME_DIR/wayland-1" ] && break; sleep 0.05; done
WAYLAND_DISPLAY=wayland-1 "$TEST_CLIENT" --title "$TITLE" >/dev/null 2>&1 &
CLIENT=$!
WAYLAND_DISPLAY=wayland-1 "$TEST_CLIENT" --title "$OTHER" --resize-to 200x150 >/dev/null 2>&1 &
OTHERS=$!
# Taking the portal's name can take seconds on a loaded runner.
for _ in $(seq 1 600); do grep -q "answers the desktop portal" "$LOG" && break; sleep 0.05; done

mkfifo "$GO"
"$APP" "$SOCK" --window "$TITLE" --switch-to "$OTHER" <"$GO" >"$SAID" 2>"$ALOG" &
ASKING=$!
exec 3>"$GO"

# Until it casts or gives up: it waits for the windows itself, with its own
# deadlines.
while kill -0 "$ASKING" 2>/dev/null && ! grep -q "^capturing" "$SAID"; do sleep 0.05; done

# More frames than the check waits for: it is stopped at the end.
timeout 60 "$READER" 100000 >"$FRAMES" 2>"$RLOG" &
READING=$!
for _ in $(seq 1 100); do
  pw-link -i 2>/dev/null | grep -q "domicile-test-cast-reader:" && break; sleep 0.05
done
pw-link "domicile-cast:capture_1" "domicile-test-cast-reader:input_1" 2>&1

# Waits for three frames of size $1.
three_frames() {
  for _ in $(seq 1 400); do
    [ "$(grep -c "^frame $1 " "$FRAMES")" -ge 3 ] && return 0; sleep 0.05
  done
  return 1
}

if three_frames 320x240; then
  passed "the first window's frames arrived"
else
  compositor_verdict "$COMP" \
    "FAIL: the first window was never read. The application said:" \
    "$(cat "$SAID" "$ALOG")" "  The consumer said:" "$(tail -5 "$RLOG")" \
    "  The compositor said:" "$(grep -E "cast|portal" "$LOG" | tail -10)"
fi

echo go >&3
for _ in $(seq 1 200); do grep -q "^switched" "$SAID" && break; sleep 0.05; done
if ! after 1; then
  harness_fault "$COMP" "the cast was read" "ERROR: no cast to switch."
elif ! grep -q "^switched" "$SAID"; then
  compositor_verdict "$COMP" \
    "FAIL: the capture never listed the other window. The application said:" \
    "$(cat "$SAID" "$ALOG")" "  The compositor said:" "$(grep -E "cast" "$LOG" | tail -10)"
elif three_frames 200x150; then
  passed "the same consumer reads the other window at its size"
else
  compositor_verdict "$COMP" \
    "FAIL: no frame of the other window arrived. The consumer said:" \
    "$(tail -3 "$FRAMES")" "$(tail -5 "$RLOG")" \
    "  The compositor said:" "$(grep -E "cast" "$LOG" | tail -10)"
fi

# Whole seconds of frames, so a stray one of the window it left would show.
sleep 1
if ! after 2; then
  harness_fault "$COMP" "the cast switched" "ERROR: no switched cast to read."
elif sed -n '/^frame 200x150 /,$p' "$FRAMES" | grep -qv "^frame 200x150 "; then
  compositor_verdict "$COMP" "FAIL: the window it left came back:" "$(tail -20 "$FRAMES")"
else
  passed "the window it left is not read again"
fi

every_check_ran 3
