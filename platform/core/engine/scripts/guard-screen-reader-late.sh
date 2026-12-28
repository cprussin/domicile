#!/usr/bin/env bash
# Checks that a screen reader first turned on after the desk is up finds it.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-screen-reader-late.sh /build/chromium/src
#
# On a private session bus with AT-SPI's own bus launcher, which says
# accessibility is off as the engine starts. A screen reader turns it on
# (`IsEnabled`) as it starts, and so does this guard, by hand. It measures how
# many apps are on the accessibility bus, as a screen reader lists them:
#
#   off   none while accessibility is off: the engine found it so
#   on    the engine, once it is turned on
#
# Needs at-spi2-core, from the system or through `nix`.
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
  annotate "guard-screen-reader-late: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-screen-reader-late-broker}"
PROFILE="${PROFILE:-/tmp/domicile-screen-reader-late-profile}"
RUNTIME="${RUNTIME:-/tmp/domicile-screen-reader-late-run}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-screen-reader-late-engine.log}"
LAUNCHER_LOG="${LAUNCHER_LOG:-/tmp/domicile-screen-reader-late-launcher.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -rf "$RUNTIME"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-screen-reader-late: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
for tool in dbus-daemon dbus-send; do
  command -v "$tool" >/dev/null || {
    skip "guard-screen-reader-late: no $tool here; run inside nix develop .#full"
    exit 77
  }
done
ATSPI=/usr
if command -v nix >/dev/null; then
  ATSPI="$(nix build --inputs-from "$SCRIPTS/../../../.." --no-link \
    --print-out-paths 'nixpkgs#at-spi2-core')"
fi
LAUNCHER="$ATSPI/libexec/at-spi-bus-launcher"
[ -x "$LAUNCHER" ] || {
  skip "guard-screen-reader-late: no at-spi-bus-launcher at $LAUNCHER"
  exit 77
}

# The launcher keeps its bus here, and what it is told only in memory.
rm -rf "$RUNTIME"; mkdir -p "$RUNTIME"; chmod 700 "$RUNTIME"
export XDG_RUNTIME_DIR="$RUNTIME" GSETTINGS_BACKEND=memory
unset ACCESSIBILITY_ENABLED GNOME_ACCESSIBILITY QT_ACCESSIBILITY CHROME_HEADLESS

wait_for_line() { # $1 seconds, $2 pattern, $3 file
  for _ in $(seq 1 $(($1 * 4))); do
    grep -qF -- "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# No <servicedir>: only what this guard starts is on the bus.
cat >"$RUNTIME/bus.conf" <<EOF
<busconfig>
  <type>session</type>
  <listen>unix:path=$RUNTIME/bus</listen>
  <auth>EXTERNAL</auth>
  <policy context="default">
    <allow send_destination="*"/>
    <allow own="*"/>
    <allow receive_sender="*"/>
  </policy>
</busconfig>
EOF
export DBUS_SESSION_BUS_ADDRESS="unix:path=$RUNTIME/bus"
dbus-daemon --config-file="$RUNTIME/bus.conf" --nofork --nopidfile >/dev/null 2>&1 &
STARTED+=($!)
for _ in $(seq 1 40); do
  [ -S "$RUNTIME/bus" ] && break
  sleep 0.25
done
rm -f "$LAUNCHER_LOG"
"$LAUNCHER" >"$LAUNCHER_LOG" 2>&1 &
STARTED+=($!)

launcher() { # the call's arguments
  dbus-send --session --print-reply=literal --dest=org.a11y.Bus /org/a11y/bus "$@"
}
ACCESSIBILITY=""
for _ in $(seq 1 40); do
  ACCESSIBILITY="$(launcher org.a11y.Bus.GetAddress 2>/dev/null | sed 's/^ *//')"
  [ -n "$ACCESSIBILITY" ] && break
  sleep 0.25
done

# How many apps are on the accessibility bus, or nothing when it doesn't say.
apps() {
  local listed
  listed="$(dbus-send --bus="$ACCESSIBILITY" --print-reply \
    --dest=org.a11y.atspi.Registry /org/a11y/atspi/accessible/root \
    org.a11y.atspi.Accessible.GetChildren 2>>"$LAUNCHER_LOG")" || return
  grep -c "object path" <<<"$listed"
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-app-module.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

OFF="" ON=""
if wait_for_line "$FOR_SECONDS" "GUARD shell-loaded" "$ENGINE_LOG"; then
  sleep 2
  OFF="$(apps)"
  launcher org.freedesktop.DBus.Properties.Set string:org.a11y.Status \
    string:IsEnabled variant:boolean:true >/dev/null
  for _ in $(seq 1 60); do
    ON="$(apps)"
    [ "$ON" != "0" ] && break
    sleep 0.25
  done
fi
echo
echo "apps on the accessibility bus: off=${OFF:-unknown} on=${ON:-unknown}"

# platform/core/engine/tests/test-screen-reader-late-guard.sh runs this block
# directly.
FAILURE=""
PASSED=""
case "$OFF $ON" in
"0 1")
  PASSED="the desk joined the accessibility bus once a screen reader turned it on"
  ;;
"0 0")
  FAILURE="A SCREEN READER TURNED ON AFTER THE DESK IS UP HEARS NOTHING OF IT: \
the engine never joined the accessibility bus (WatchAccessibilityBus, \
StartDesk)"
  ;;
*)
  FAILURE="nothing was measured: with accessibility off no app belongs on \
the bus, and the registry must answer (off=${OFF:-unknown} \
on=${ON:-unknown}). This is the harness, or the shell never loaded"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi
annotate_from "guard-screen-reader-late: $FAILURE" "$LAUNCHER_LOG"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
exit 1
