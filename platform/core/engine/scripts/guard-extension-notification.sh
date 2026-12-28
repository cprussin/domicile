#!/usr/bin/env bash
# Checks that an extension's notification carries the extension's name
# (patch 0482).
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-extension-notification.sh /build/chromium/src
#
# WHY THIS EXISTS. A desktop heads a notification with its application's name.
# Every extension's said "Chromium", so nothing told the user which one it was
# from.
#
# Headless, on a private bus, with guard-notification-window-server.py as the
# notification server. The compositor stand-in names the fixture as `unpacked`,
# and its worker notifies as it starts. Passes when the server's Notify names
# the fixture as its application.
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
  annotate "guard-extension-notification: no path to chromium/src was given"
  exit 1
fi

# How long the engine has to start, install the fixture and notify.
FOR_SECONDS="${FOR_SECONDS:-60}"

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-extension-notification-broker}"
PROFILE="${PROFILE:-/tmp/domicile-extension-notification-profile}"
BUS="${BUS:-/tmp/domicile-extension-notification-bus}"
BUS_CONFIG="${BUS_CONFIG:-/tmp/domicile-extension-notification-bus.conf}"
SERVER_LOG="${SERVER_LOG:-/tmp/domicile-extension-notification-server.log}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-extension-notification-engine.log}"
CONTROL="${CONTROL:-/tmp/domicile-extension-notification-control}"
SOCKET_LOG="${SOCKET_LOG:-/tmp/domicile-extension-notification-socket.log}"

EXTENSION="$SCRIPTS/guard-extension-notification-extension"
# The fixture's `name`, and the title of what it shows.
NAME="$(sed -n 's/^ *"name": "\(.*\)",$/\1/p' "$EXTENSION/manifest.json")"
SUMMARY="from-an-extension"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -f "$BUS" "$BUS_CONFIG"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-extension-notification: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
for tool in dbus-daemon python3; do
  command -v "$tool" >/dev/null || {
    skip "guard-extension-notification: no $tool here; run inside nix develop .#full"
    exit 77
  }
done

# No <servicedir>: a notification daemon installed on the host must not be
# started in the server's place.
cat >"$BUS_CONFIG" <<EOF
<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig>
  <type>session</type>
  <listen>unix:path=$BUS</listen>
  <auth>EXTERNAL</auth>
  <policy context="default">
    <allow send_destination="*"/>
    <allow own="*"/>
    <allow receive_sender="*"/>
  </policy>
</busconfig>
EOF

wait_for_line() { # $1 seconds, $2 pattern, $3 file
  for _ in $(seq 1 $(($1 * 4))); do
    grep -qF "$2" "$3" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# 1. The bus, and the server on it.
rm -f "$BUS"
dbus-daemon --config-file="$BUS_CONFIG" --nofork --nopidfile >/dev/null 2>&1 &
STARTED+=($!)
for _ in $(seq 1 40); do
  [ -S "$BUS" ] && break
  sleep 0.25
done
[ -S "$BUS" ] || {
  annotate "guard-extension-notification: the private bus never came up at $BUS"
  exit 1
}
export DBUS_SESSION_BUS_ADDRESS="unix:path=$BUS"

rm -f "$SERVER_LOG"
python3 "$SCRIPTS/guard-notification-window-server.py" --port 0 >"$SERVER_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 15 "took org.freedesktop.Notifications" "$SERVER_LOG" || {
  annotate_from "guard-extension-notification: the server never took org.freedesktop.Notifications" "$SERVER_LOG"
  exit 1
}

# 2. The compositor's end, naming the fixture.
rm -f "$CONTROL" "$SOCKET_LOG"
python3 "$SCRIPTS/guard-extension-installer-compositor.py" \
  --socket "$CONTROL" --unpacked "$EXTENSION" >"$SOCKET_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 60 "listening on" "$SOCKET_LOG" || {
  annotate_from "guard-extension-notification: the compositor stand-in never listened on $CONTROL" "$SOCKET_LOG"
  exit 1
}

# 3. The engine.
fresh_broker
rm -rf "$PROFILE"
mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-extension-create-tab.js" \
  --domicile-control-socket="$CONTROL" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 4. The reading: whether the worker notified, and the application its Notify
#    named: `extension` or `other`, or `silent` when the server heard none.
if ! wait_for_line "$FOR_SECONDS" "APP $SUMMARY " "$SERVER_LOG"; then
  READING="silent"
elif grep -qxF "APP $SUMMARY $NAME" "$SERVER_LOG"; then
  READING="extension"
else
  READING="other"
fi
grep -qF '"GUARD notified"' "$ENGINE_LOG" && NOTIFIED=1 || NOTIFIED=0
MEASURED="$NOTIFIED $READING"

echo
echo "measured: $MEASURED"
grep "^APP " "$SERVER_LOG" || true

# platform/core/engine/tests/test-extension-notification-guard.sh runs this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 extension")
  PASSED="an extension's notification names the extension"
  ;;
"1 other")
  FAILURE="an extension's notification named another application: SendNotify \
must name its display source (patch 0482)"
  ;;
"0 "*)
  FAILURE="the fixture never notified: it was not installed, or \
chrome.notifications refused. This is the harness, not the name"
  ;;
"1 silent")
  FAILURE="the extension's notification never reached the server, so the \
bridge did not connect. This is the harness, not the name"
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-extension-notification: $FAILURE"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
echo "what the server heard ($SERVER_LOG):" >&2
tail -20 "$SERVER_LOG" >&2
exit 1
