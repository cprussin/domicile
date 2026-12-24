#!/usr/bin/env bash
# A browser window's page may change site while no <webview> shows it.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-changes-site.sh /build/chromium/src
#
# Headless and software-composited like the other <webview> guards. It reads
# the engine's log only.
#
# Why: a page has one kind of view while a <webview> shows it and another
# while none does, and content makes its views again when its <webview> goes.
# A page whose popup is on the site it left keeps that site's old view, and
# going back used it: the wrong kind, which ended the engine (patch 0406).
#
# The page opens a popup, which sends it to a second site. The shell takes its
# <webview> out there, the popup sends it back once it is hidden, and the shell
# draws it again. Asserted: `GUARD home visible`, so the page came back and is
# shown, and the engine is still running. The pages and the shell wait on each
# other's state, so no step is timed.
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
  annotate "guard-webview-changes-site: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-changes-site-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-changes-site-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-changes-site-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-changes-site-http.log}"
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
  annotate "guard-webview-changes-site: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-changes-site: no python3, which serves the pages"
  exit 77
}

rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-changes-site-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
for _ in $(seq 1 240); do
  grep -qF "serving" "$HTTP_LOG" 2>/dev/null && break
  sleep 0.25
done
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-changes-site: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

said() { grep -qF "GUARD $1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0; }

fresh_broker
# No press reaches the page, so its site may open popups without one.
rm -rf "$PROFILE"
rm -f "$ENGINE_LOG"
mkdir -p "$PROFILE/Default"
echo '{"domicile": {"privacy": {"sites": {"127.0.0.1": {"block_popups": false}}}}}' >"$PROFILE/Default/Preferences"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --host-resolver-rules="MAP localhost 127.0.0.1" \
  --app="domicile://shell/?site=http://127.0.0.1:$PORT" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-changes-site.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
ENGINE=$!
STARTED+=("$ENGINE")

said() { grep -qF "GUARD $1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0; }

RUNNING=1
for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  [ "$(said "home visible")" = 1 ] && break
  kill -0 "$ENGINE" 2>/dev/null || break
  sleep 0.25
done
kill -0 "$ENGINE" 2>/dev/null || RUNNING=0
OPENED=1
[ "$(said blocked)" = 1 ] && OPENED=0

MEASURED="$RUNNING $(said shell-loaded) $(said first) $OPENED $(said taken-out) $(said home) $(said "home visible")"
echo "measured: $MEASURED"
echo "  (running shell-loaded page-shown popup-opened taken-out home home-shown)"

# `platform/core/engine/tests/test-webview-changes-site-guard.sh` runs this block.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 1 1 1 1")
  PASSED="the page left its <webview> on another site, went back, and is shown"
  ;;
"0 "*" 1 0 0")
  FAILURE="THE ENGINE ENDED as the page went back to a site it had left: \
that site's view was made for the <webview> that is gone (patch 0406)"
  ;;
"0 "*) FAILURE="the engine ended before the page went back to its first site" ;;
"1 0 "*) FAILURE="the shell never ran" ;;
"1 1 0 "*) FAILURE="the page never loaded, or was never shown" ;;
"1 1 1 0 "*) FAILURE="the page's popup was blocked, so nothing kept its first site's view" ;;
"1 1 1 1 0 "*) FAILURE="the shell never saw the page on its second site" ;;
"1 1 1 1 1 0 "*) FAILURE="the page never went back: the popup never saw it hidden" ;;
*) FAILURE="the page went back and is not shown" ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi
annotate_from "guard-webview-changes-site: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
