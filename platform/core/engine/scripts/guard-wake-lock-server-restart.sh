#!/usr/bin/env bash
# Checks that a page's wake lock is taken again from the next screen saver
# service, as when the compositor restarts.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-wake-lock-server-restart.sh /build/chromium/src
#
# Why: the compositor is org.freedesktop.ScreenSaver, and the engine outlives
# it. A lock went with the compositor that took it, so the screen blanked over a
# playing video (patch 0472).
#
# Headless, on a private bus. guard-wake-lock-server-restart-server.py is the
# screen saver service, and serves the page a browser window shows. The service
# is stopped and another started on the same bus, which numbers its cookies from
# 51 to tell them from the first's.
#
# THE READINGS.
#
#   held      the first service holds one block
#   kept      the control: it is asked for nothing more while the page holds on
#   renewed   the next service was asked
#   let_go    once the page released its lock, the next service was asked to
#             release its own cookie, and no other
#
# Its control is in the same run, so it runs once (run-checks.sh ONCE).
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
  annotate "guard-wake-lock-server-restart: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-wake-lock-server-restart-broker}"
PROFILE="${PROFILE:-/tmp/domicile-wake-lock-server-restart-profile}"
BUS="${BUS:-/tmp/domicile-wake-lock-server-restart-bus}"
BUS_CONFIG="${BUS_CONFIG:-/tmp/domicile-wake-lock-server-restart-bus.conf}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-wake-lock-server-restart-engine.log}"
FIRST_LOG="${FIRST_LOG:-/tmp/domicile-wake-lock-server-restart-first.log}"
SECOND_LOG="${SECOND_LOG:-/tmp/domicile-wake-lock-server-restart-second.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-wake-lock-server-restart-http.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"
# How long to let the window settle, and then to watch for asks that should not
# come. Bounded because it expects an absence.
WATCH_SECONDS="${WATCH_SECONDS:-3}"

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
  annotate "guard-wake-lock-server-restart: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
for tool in dbus-daemon python3; do
  command -v "$tool" >/dev/null || {
    skip "guard-wake-lock-server-restart: no $tool here; run inside nix develop .#full"
    exit 77
  }
done

# No <servicedir>: a screen saver installed on the host must not be started in
# the service's place.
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

# 1. The bus, and the first service on it.
rm -f "$BUS" "$ENGINE_LOG" "$FIRST_LOG" "$SECOND_LOG" "$HTTP_LOG"
dbus-daemon --config-file="$BUS_CONFIG" --nofork --nopidfile >/dev/null 2>&1 &
STARTED+=($!)
for _ in $(seq 1 40); do
  [ -S "$BUS" ] && break
  sleep 0.25
done
[ -S "$BUS" ] || {
  annotate "guard-wake-lock-server-restart: the private bus never came up at $BUS"
  exit 1
}
export DBUS_SESSION_BUS_ADDRESS="unix:path=$BUS"

start_service() { # $1 log, $2 first cookie; sets SERVICE
  python3 "$SCRIPTS/guard-wake-lock-server-restart-server.py" --first-cookie "$2" >"$1" 2>&1 &
  SERVICE=$!
  STARTED+=("$SERVICE")
  wait_for_line 15 "took org.freedesktop.ScreenSaver" "$1" || {
    annotate_from "guard-wake-lock-server-restart: the screen saver service never came up" "$1"
    exit 1
  }
}
start_service "$FIRST_LOG" 1

# 2. The page.
python3 "$SCRIPTS/guard-wake-lock-server-restart-server.py" >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line 15 "serving" "$HTTP_LOG"
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-wake-lock-server-restart: the page server never said which port it took" "$HTTP_LOG"
  exit 1
}
SITE="http://127.0.0.1:$PORT"

# 3. The engine. The shell is guard-webview-wake-lock.sh's: one browser window
#    that fills the page.
fresh_broker
rm -rf "$PROFILE"
mkdir -p "$PROFILE"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?src=$SITE/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-wake-lock.js" \
  --window-size=800,600 \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# 4. THE READINGS. The page's lines end in the quote Chromium puts after a
#    console message.
asks() { # $1 pattern, $2 log
  grep -c "$1" "$2" 2>/dev/null
}
HELD=0 KEPT=0 RENEWED=0 LET_GO=0
if wait_for_line "$FOR_SECONDS" '"GUARD locked"' "$ENGINE_LOG" &&
  wait_for_line 15 "INHIBIT 1 " "$FIRST_LOG"; then
  # The window is placed by then, and the page's lock is one it keeps.
  sleep "$WATCH_SECONDS"
  BEFORE="$(cat "$FIRST_LOG")"
  [ "$(($(asks '^INHIBIT ' "$FIRST_LOG") - $(asks '^UNINHIBIT ' "$FIRST_LOG")))" = 1 ] &&
    HELD=1
  sleep "$WATCH_SECONDS"
  [ "$(cat "$FIRST_LOG")" = "$BEFORE" ] && KEPT=1
  kill "$SERVICE"
  wait "$SERVICE" 2>/dev/null
  start_service "$SECOND_LOG" 51
  wait_for_line 15 "INHIBIT 51 " "$SECOND_LOG" && RENEWED=1
  python3 -c 'import sys, urllib.request; urllib.request.urlopen(sys.argv[1])' \
    "$SITE/release"
  if wait_for_line 15 '"GUARD let-go"' "$ENGINE_LOG"; then
    wait_for_line 15 "UNINHIBIT 51" "$SECOND_LOG"
    [ "$(grep '^UNINHIBIT ' "$SECOND_LOG")" = "UNINHIBIT 51" ] && LET_GO=1
  fi
fi
MEASURED="$HELD $KEPT $RENEWED $LET_GO"
echo
echo "measured: $MEASURED"
echo "  (held kept renewed let_go)"

# platform/core/engine/tests/test-wake-lock-server-restart-guard.sh runs this block directly.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1")
  PASSED="a page's wake lock is taken again from the next screen saver \
service, and released there"
  ;;
"0 "*)
  FAILURE="the first service never held one block for the page's wake lock, so \
nothing was measured. This is the harness"
  ;;
"1 0 "*)
  FAILURE="the control failed: the first service was asked again, or to release, \
while the page held on"
  ;;
"1 1 0 "*)
  FAILURE="THE NEXT SCREEN SAVER SERVICE WAS NEVER ASKED for the lock the page \
still holds, so the screen blanks: OnServiceUp() in \
power_save_blocker_linux.cc (patch 0472)"
  ;;
"1 1 1 0")
  FAILURE="THE NEXT SERVICE WAS NOT ASKED TO RELEASE ITS OWN COOKIE alone: \
OnServiceLost() in power_save_blocker_linux.cc forgets the last one's (patch \
0472)"
  ;;
*)
  FAILURE="there is no measurement here of any kind ($MEASURED)"
  ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate "guard-wake-lock-server-restart: $FAILURE"
echo "the engine's last words ($ENGINE_LOG):" >&2
last_words "$ENGINE_LOG" >&2
for log in "$FIRST_LOG" "$SECOND_LOG" "$HTTP_LOG"; do
  echo "the end of $log:" >&2
  tail -20 "$log" >&2
done
exit 1
