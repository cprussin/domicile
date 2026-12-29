#!/usr/bin/env bash
# Checks that the shell's page opens no window by a link clicked with Ctrl held,
# which goes through OpenURLFromTab and not CanCreateWindow (patch 0456). That
# page would be the shell's too, and stay when another shell loads.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-shell-opens-no-window.sh /build/chromium/src
#
# The pointer presses a link to the shell's own address with Ctrl held, in the
# shell's page and then in a frame of it. Each press must land, no second shell
# may run, and the engine may have no other page.
#
# Headless, with no compositor or client.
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
  annotate "guard-shell-opens-no-window: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-shell-opens-no-window-broker}"
PROFILE="${PROFILE:-/tmp/domicile-shell-opens-no-window-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-shell-opens-no-window-engine.log}"
CLICK_LOG="${CLICK_LOG:-/tmp/domicile-shell-opens-no-window-mouse.log}"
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
  annotate "guard-shell-opens-no-window: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}

command -v python3 >/dev/null || {
  skip "guard-shell-opens-no-window: no python3, which presses the links"
  exit 77
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG" "$CLICK_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --window-size=800,600 \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-shell-opens-no-window.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --remote-debugging-port=0 --remote-allow-origins='*' \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# Whether the shell said `GUARD $1`, waiting up to $2 quarter-seconds.
heard() {
  for _ in $(seq 1 "$2"); do
    grep -qF "GUARD $1" "$ENGINE_LOG" 2>/dev/null && return 0
    sleep 0.25
  done
  return 1
}

# Presses at (100, $2) with Ctrl held, until the shell says `GUARD $1`.
press() {
  python3 "$SCRIPTS/guard-webview-click-mouse.py" \
    --port "$PORT" --x 100 --y "$2" --ctrl >>"$CLICK_LOG" 2>&1
  heard "$1" 40
}

# No early exit when a step fails: the verdict says why.
PORT="$(devtools_port "$PROFILE" $((FOR_SECONDS * 4)))"
if heard "ready" $((FOR_SECONDS * 4)); then
  press "pressed the page" 50
  press "pressed the frame" 150
  # A window opens after the press that asks for it.
  sleep 3
fi

STARTS="$(grep -cF "GUARD ready" "$ENGINE_LOG")"
PRESSED="$(grep -oE "GUARD pressed the (page|frame)" "$ENGINE_LOG" |
  sed 's/.* //' | tr '\n' ' ')"
REFUSED="$(grep -cF "the shell's page may not open a window" "$ENGINE_LOG")"
PAGES="$(python3 - "${PORT:-0}" 2>>"$CLICK_LOG" <<'EOF'
import json, sys, urllib.request

listed = "http://127.0.0.1:%s/json/list" % sys.argv[1]
with urllib.request.urlopen(listed, timeout=30) as answer:
    print(sum(page["type"] == "page" for page in json.load(answer)))
EOF
)"

echo "starts=[$STARTS] pressed=[$PRESSED] refused=[$REFUSED] pages=[$PAGES]"

# The verdict. `platform/core/engine/tests/test-shell-opens-no-window-guard.sh` runs this block.
FAILURE=""
if [ "$STARTS" = "0" ]; then
  FAILURE="the shell never ran, or its frame never loaded: the harness"
elif [ "$STARTS" != "1" ]; then
  FAILURE="a Ctrl+click opened a second page that runs the shell: \
BrowserWebContentsDelegate::OpenURLFromTab (patch 0456)"
elif [ "$PRESSED" != "page frame " ]; then
  FAILURE="only [$PRESSED] was pressed, so this run shows nothing: the harness"
elif [ "$PAGES" != "1" ]; then
  FAILURE="the engine has [$PAGES] pages and not 1: a Ctrl+click opened a \
window, if an empty one"
elif [ "$REFUSED" = "0" ]; then
  FAILURE="nothing was refused: the press asked for no window, or something \
other than patch 0456 stopped it"
fi

if [ -n "$FAILURE" ]; then
  annotate_from "guard-shell-opens-no-window: $FAILURE" "$ENGINE_LOG"
  echo "guard-shell-opens-no-window: $FAILURE" >&2
  echo "the pointer said:" >&2
  cat "$CLICK_LOG" >&2
  echo "the engine said:" >&2
  tail -40 "$ENGINE_LOG" >&2
  exit 1
fi
echo "PASS: a link in the shell's page opens no window with Ctrl held"
