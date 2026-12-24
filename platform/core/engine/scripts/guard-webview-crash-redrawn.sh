#!/usr/bin/env bash
# A crashed page drawn in another <webview> still says it crashed.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-webview-crash-redrawn.sh /build/chromium/src
#
# Headless and software-composited like the other <webview> guards. It reads
# the engine's log only.
#
# Why: content starts a renderer for a page as it puts it in a <webview>, for
# one that never navigated. For a crashed page that made an empty one: the
# shell's crash card went, and the window was blank (patch 0411).
#
# The shell draws a browser window, crashes its page, draws it in a second
# <webview>, and reloads it there. Asserted: the second <webview> says
# `crashed`, and the page loads again.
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
  annotate "guard-webview-crash-redrawn: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-webview-crash-redrawn-broker}"
PROFILE="${PROFILE:-/tmp/domicile-webview-crash-redrawn-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-webview-crash-redrawn-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-webview-crash-redrawn-http.log}"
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
  annotate "guard-webview-crash-redrawn: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-webview-crash-redrawn: no python3, which serves the page"
  exit 77
}

rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-webview-crash-server.py" --port 0 >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
for _ in $(seq 1 240); do
  grep -qF "serving" "$HTTP_LOG" 2>/dev/null && break
  sleep 0.25
done
PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-webview-crash-redrawn: its page server never said which port it took" "$HTTP_LOG"
  exit 1
}

fresh_broker
rm -rf "$PROFILE"
rm -f "$ENGINE_LOG"
mkdir -p "$PROFILE"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/?src=http://127.0.0.1:$PORT/page" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-webview-crash-redrawn.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
ENGINE=$!
STARTED+=("$ENGINE")

said() { grep -qF "GUARD $1" "$ENGINE_LOG" 2>/dev/null && echo 1 || echo 0; }
loads() { grep -cF "GUARD page-loaded" "$ENGINE_LOG" 2>/dev/null; }

RUNNING=1
for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  [ "$(loads)" = 2 ] && break
  kill -0 "$ENGINE" 2>/dev/null || break
  sleep 0.25
done
kill -0 "$ENGINE" 2>/dev/null || RUNNING=0
GONE="$(sed -n 's/.*GUARD redrawn gone=\([a-z-]*\).*/\1/p' "$ENGINE_LOG")"

MEASURED="$RUNNING $(said shell-loaded) $(said crashed) ${GONE:-never} $(loads)"
echo "measured: $MEASURED"
echo "  (running shell-loaded crashed gone-when-redrawn page-loads)"

# `platform/core/engine/tests/test-webview-crash-redrawn-guard.sh` runs this block.
FAILURE=""
PASSED=""
case "$MEASURED" in
"1 1 1 crashed 2")
  PASSED="a crashed page drawn again still said so, and came back on reload()"
  ;;
"0 "*) FAILURE="the engine ended" ;;
"1 0 "*) FAILURE="the shell never ran" ;;
"1 1 0 "*" 0") FAILURE="the page never loaded" ;;
"1 1 0 "*) FAILURE="the shell never heard the page crash" ;;
"1 1 1 never "*) FAILURE="the shell never drew the page again" ;;
"1 1 1 none "*)
  FAILURE="A CRASHED PAGE DRAWN AGAIN SAYS IT RUNS: content started an empty \
one for it, so the window is blank with no crash card (patch 0411)"
  ;;
"1 1 1 crashed "*) FAILURE="the page did not load again on reload()" ;;
*) FAILURE="the page says it went for another reason than its crash" ;;
esac

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi
annotate_from "guard-webview-crash-redrawn: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
