#!/usr/bin/env bash
# Checks that the shell's page cannot leave `domicile://shell`, or reach a site
# it does not name by connecting ahead of a load.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-shell-stays.sh /build/chromium/src
#
# The page tries `location`, a form and a link, each to its own address on a web
# server this starts, and the server must be asked for none of them
# (ShellNavigationThrottle). It then tries each again, a `<link rel=preconnect>`
# and WebRTC to ports of their own, none of which may see so much as a connection
# (ShellConnectionAllowlist, patch 0519): a host name alone can carry data out.
# Its control is in the same run: the page then shows the server's page and
# another port in a <webview>, which both must be asked for.
#
# Headless, with no compositor or client.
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
  annotate "guard-shell-stays: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-shell-stays-broker}"
PROFILE="${PROFILE:-/tmp/domicile-shell-stays-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-shell-stays-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-shell-stays-http.log}"
PORTS_LOG="${PORTS_LOG:-/tmp/domicile-shell-stays-ports.log}"
WWW="${WWW:-/tmp/domicile-shell-stays-www}"
FOR_SECONDS="${FOR_SECONDS:-60}"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
  rm -rf "$WWW"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-shell-stays: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}

command -v python3 >/dev/null || {
  skip "guard-shell-stays: no python3, which serves the addresses this checks"
  exit 77
}

# Serves nothing: its log says what was asked for.
rm -f "$HTTP_LOG"; rm -rf "$WWW"; mkdir -p "$WWW"
python3 -u -m http.server 0 --bind 127.0.0.1 --directory "$WWW" \
  >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
for _ in $(seq 1 60); do
  grep -q "Serving HTTP" "$HTTP_LOG" 2>/dev/null && break
  sleep 0.25
done
PORT="$(sed -n 's/.*port \([0-9][0-9]*\).*/\1/p' "$HTTP_LOG" | head -1)"
[ -n "$PORT" ] || {
  annotate_from "guard-shell-stays: its web server never said which port it took" "$HTTP_LOG"
  exit 1
}

rm -f "$PORTS_LOG"
python3 -u "$SCRIPTS/guard-shell-stays-listener.py" \
  location form link preconnect webrtc webview >"$PORTS_LOG" 2>&1 &
STARTED+=($!)
for _ in $(seq 1 60); do
  grep -q "^ports " "$PORTS_LOG" 2>/dev/null && break
  sleep 0.25
done
PORTS="$(sed -n 's/^ports //p' "$PORTS_LOG" | head -1)"
[ -n "$PORTS" ] || {
  annotate_from "guard-shell-stays: its listener never said which ports it took" "$PORTS_LOG"
  exit 1
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?site=http://127.0.0.1:$PORT&ports=$PORTS" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-shell-stays.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# No early exit when it never comes: the verdict below says why, with the
# engine's log.
for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  grep -qF "GET /in-a-webview" "$HTTP_LOG" 2>/dev/null &&
    grep -qxF "reached webview" "$PORTS_LOG" 2>/dev/null && break
  sleep 0.25
done

ASKED=$(sed -n 's/.*"[A-Z]* \/\([a-z-]*\)[^"]*HTTP.*/\1/p' "$HTTP_LOG" |
  sort -u | tr '\n' ' ')
REACHED=$(sed -n 's/^reached //p' "$PORTS_LOG" | sort -u | tr '\n' ' ')
TRIED=$(grep -oE '"GUARD tried [^"]*"' "$ENGINE_LOG" | head -1)

FAILURE=""
case "$TRIED/$ASKED" in
*by-*)
  FAILURE="the shell's page left domicile://shell (asked for: $ASKED): ShellNavigationThrottle let it"
  ;;
/*)
  FAILURE="the shell never ran, or ran and never said it tried: DomicileShell did not run the module, or a navigation replaced it"
  ;;
*/*in-a-webview*)
  case "$REACHED" in
  "webview ") ;;
  *webview*)
    FAILURE="the shell's page connected to a site it does not name (by: $REACHED): it is served with no Connection-Allowlist, or the engine did not apply it"
    ;;
  *)
    FAILURE="the control failed: the <webview> never connected to its port, so this run could not see a connection"
    ;;
  esac
  ;;
*)
  FAILURE="the control failed: the server was never asked for the <webview>'s page, so this run could not see a page leave"
  ;;
esac

echo "the server was asked for: $ASKED"
echo "the ports were reached by: $REACHED"

if [ -n "$FAILURE" ]; then
  annotate_from "guard-shell-stays: $FAILURE" "$ENGINE_LOG"
  echo "guard-shell-stays: $FAILURE" >&2
  echo "the engine said:" >&2
  tail -40 "$ENGINE_LOG" >&2
  exit 1
fi
echo "PASS: the shell's page cannot leave domicile://shell or connect elsewhere, and a <webview> shows a site"
