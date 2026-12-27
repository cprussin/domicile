#!/usr/bin/env bash
# A `console` message is one line of the engine's log, and only a
# `domicile://` page's says it came from `DOMICILE_CONSOLE`. The launcher tells
# the shell's messages apart by that, so a page must not be able to write it.
# An object the shell logs has its contents there.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-console-log.sh /build/chromium/src
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"
# shellcheck source=platform/core/engine/scripts/lib-ports.sh
. "$SCRIPTS/lib-ports.sh"
# shellcheck source=platform/core/engine/scripts/lib-profile.sh
. "$SCRIPTS/lib-profile.sh"
# shellcheck source=platform/core/engine/scripts/lib-broker.sh
. "$SCRIPTS/lib-broker.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-console-log: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-console-log-broker}"
PROFILE="${PROFILE:-/tmp/domicile-console-log-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-console-log-engine.log}"
HTTP_LOG="${HTTP_LOG:-/tmp/domicile-console-log-http.log}"
OPEN_LOG="${OPEN_LOG:-/tmp/domicile-console-log-open.log}"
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
  annotate "guard-console-log: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}
command -v python3 >/dev/null || {
  skip "guard-console-log: no python3, which serves the page"
  exit 77
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

wait_for_line() { # $1 pattern, $2 file
  for _ in $(seq 1 $((FOR_SECONDS * 4))); do
    grep -qF -- "$1" "$2" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

rm -f "$HTTP_LOG"
python3 "$SCRIPTS/guard-console-log-server.py" >"$HTTP_LOG" 2>&1 &
STARTED+=($!)
wait_for_line "serving" "$HTTP_LOG" && PORT="$(served_port "$HTTP_LOG")" || {
  annotate_from "guard-console-log: its page server never came up" "$HTTP_LOG"
  exit 1
}

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-size=1024,768 \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-console-log.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

wait_for_line "GUARD shell object" "$ENGINE_LOG" || {
  annotate_from "guard-console-log: the shell never logged" "$ENGINE_LOG"
  exit 1
}

# The page, handed to the running engine, as `xdg-open` does.
rm -f "$OPEN_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --no-sandbox --disable-component-update \
  --user-data-dir="$PROFILE" \
  "http://127.0.0.1:$PORT/page" >"$OPEN_LOG" 2>&1 &
STARTED+=($!)

wait_for_line "GUARD page done" "$ENGINE_LOG" || {
  annotate_from "guard-console-log: the page never logged" "$ENGINE_LOG"
  tail -40 "$ENGINE_LOG" >&2
  exit 1
}

# The verdict. platform/core/engine/tests/test-console-log-guard.sh runs this
# block directly.
echo "the console said:"
grep -aF "GUARD " "$ENGINE_LOG"

FAILURE=""
# $1 says what is wrong, and the rest is a grep that must match.
expect() {
  local wrong="$1"
  shift
  grep -aq "$@" "$ENGINE_LOG" || FAILURE="${FAILURE:-$wrong}"
}

expect "the shell's message of two lines is not one line from DOMICILE_CONSOLE" \
  -E '^\[[^]]*:DOMICILE_CONSOLE:[0-9]+\] "GUARD shell first␊GUARD shell second", source: domicile://shell/'
expect "the shell's message does not name its line and column" \
  -E '", source: domicile://shell/[^ :]+:5:[0-9]+ \(5\)$'
expect "the shell's object is not written out, or not named by its own line" \
  -E 'DOMICILE_CONSOLE:6\] "GUARD shell object \{"at":\[1,2\]\}", source: domicile://shell/[^ :]+:6:[0-9]+ \(6\)$'
expect "a page's message of two lines is not one line" \
  -E '^\[[^]]*:CONSOLE:[0-9]+\] "GUARD page lines␊.*GUARD page forged'
expect "a script's name kept its quote, so it can write a source of its own" \
  -E '^\[[^]]*:CONSOLE:[0-9]+\] "GUARD page quoted", source: data:[^"]*$'
if grep -aE '^\[[^]]*:DOMICILE_CONSOLE:' "$ENGINE_LOG" | grep -qF "GUARD page"; then
  FAILURE="${FAILURE:-a page logged as a domicile:// page}"
fi
# End of the verdict.

if [ -n "$FAILURE" ]; then
  annotate_from "guard-console-log: $FAILURE" "$ENGINE_LOG"
  echo "guard-console-log: $FAILURE" >&2
  exit 1
fi
echo "PASS: a console message is one line, and no page logs as the shell"
