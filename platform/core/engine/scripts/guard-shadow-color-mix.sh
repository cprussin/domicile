#!/usr/bin/env bash
# Checks that a shadow whose color mixes in `currentcolor` animates.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-shadow-color-mix.sh /build/chromium/src
#
# Chromium does not hold such a color in a shadow (crbug.com/498954025): an
# engine with checks stops the page, and one without starts from transparent.
# The shell (guard-shadow-color-mix.js) holds each animation still and reads its
# alphas, which are those Chromium gives a `background-color`.
#
# No control: `plain`, a shadow that mixes nothing in, shows that the reading is
# right.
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
  annotate "guard-shadow-color-mix: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-shadow-color-mix-broker}"
PROFILE="${PROFILE:-/tmp/domicile-shadow-color-mix-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-shadow-color-mix-engine.log}"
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
  annotate "guard-shadow-color-mix: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}

fresh_broker; rm -rf "$PROFILE"; mkdir -p "$PROFILE"

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-shadow-color-mix.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# No early exit when it never comes: the verdict below says why, with the
# engine's log.
for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  grep -qF "GUARD shadows " "$ENGINE_LOG" 2>/dev/null && break
  sleep 0.25
done

# The closing quote is Chromium's and keeps the match on the message: see
# guard-windows-state.sh.
SAID=$(grep -oE '"GUARD shadows [^"]*"' "$ENGINE_LOG" | head -1)

RIGHT="added=0.25,0.38 box=0.50,0.75 drop=0.50,0.75 kept=0.50,0.75 plain=0.50,0.75 text=0.50,0.75"

FAILURE=""
case "$SAID" in
"\"GUARD shadows $RIGHT\"") ;;
'"GUARD shadows '*'plain=0.50,0.75 '*)
  FAILURE="a shadow that mixes in currentcolor does not animate from its own color (InterpolableShadow, InterpolableStyleColor)"
  ;;
'"GUARD shadows '*)
  FAILURE="a shadow of a plain color does not animate either, so the reading is wrong, not the mix"
  ;;
*)
  FAILURE="the shell never read its shadows: the page stopped, or never ran"
  ;;
esac

echo "shell:  $SAID"
echo "wanted: $RIGHT"

if [ -n "$FAILURE" ]; then
  annotate_from "guard-shadow-color-mix: $FAILURE" "$ENGINE_LOG"
  echo "guard-shadow-color-mix: $FAILURE" >&2
  echo "the engine said:" >&2
  tail -40 "$ENGINE_LOG" >&2
  exit 1
fi
echo "PASS: a shadow that mixes in currentcolor animates from its own color"
