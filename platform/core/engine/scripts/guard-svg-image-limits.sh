#!/usr/bin/env bash
# An SVG image that repeats itself without end does not hold the shell.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-svg-image-limits.sh /build/chromium/src
#
# Headless and software-composited. It reads the shell's console from the
# engine's log, so it needs no pixels and no client.
#
# Why: a `<use>`, a marker, a mask, a pattern, a filter or an image inside it
# repeats what it names, which may repeat something in turn. A kilobyte of SVG,
# such as a notification's icon, can so ask for a million elements, and the
# shell draws nothing else until it has drawn them. DomicileSvgCloneLimit and
# DomicileSvgImagePaint bound that.
#
# The shell draws images on a canvas one after another. Asserted:
#
#   the shell page ran      or nothing was set up
#   every image was drawn   within FOR_SECONDS
#   ordinary images whole   a chart, a map, lines with thousands of markers,
#                           icons, and images that repeat themselves a little
#   the others cut short    one with too many layers is not drawn, and the rest
#                           draw their corner, but would take many times
#                           FOR_SECONDS to draw whole
#
# The ordinary images are the control: limits that cut everything short, or an
# image that never loads, fail on them.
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
  annotate "guard-svg-image-limits: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
BROKER="${BROKER:-/tmp/domicile-svg-image-limits-broker}"
PROFILE="${PROFILE:-/tmp/domicile-svg-image-limits-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-svg-image-limits-engine.log}"
FOR_SECONDS="${FOR_SECONDS:-60}"

# Each image of guard-svg-image-limits.js, and what its corner must be.
WANTED="chart blue
map blue
line blue
clear-markers blue
masked-icons blue
icons blue
two-levels-of-uses blue
two-levels-of-markers blue
one-level-of-masks blue
one-level-of-patterns blue
one-level-of-filters blue
two-levels-of-images blue
masks nothing
patterns nothing
masks-on-clones nothing
turned-markers nothing
scaled-patterns nothing
uses blue
markers blue
markers-on-clones blue
filters blue
images blue
images-of-text blue"

STARTED=()
cleanup() {
  if [ ${#STARTED[@]} -gt 0 ]; then
    kill "${STARTED[@]}" 2>/dev/null
  fi
  remove_profile "$PROFILE"
}
trap cleanup EXIT

[ -x "$CHROMIUM/$OUT/chrome" ] || {
  annotate "guard-svg-image-limits: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --window-size=1024,768 \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-svg-image-limits.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  grep -qE "GUARD (done|failed)" "$ENGINE_LOG" 2>/dev/null && break
  sleep 0.25
done

SHELL_RAN=0
grep -qF "GUARD shell-loaded" "$ENGINE_LOG" && SHELL_RAN=1
# Each image drawn and its corner, one a line.
DREW="$(sed -n 's/.*GUARD drew \([a-z-]* [^" ]*\).*/\1/p' "$ENGINE_LOG" 2>/dev/null)"

echo
echo "measured: shell $SHELL_RAN"
echo "$DREW"

# Which end to blame. `platform/core/engine/tests/test-svg-image-limits-guard.sh`
# runs this block directly.
FAILURE=""
PASSED=""
WRONG="$(diff <(echo "$WANTED") <(echo "$DREW") | sed -n 's/^[<>] //p' | head -n 1)"
WRONG="${WRONG%% *}"
if [ "$SHELL_RAN" = 0 ]; then
  FAILURE="the shell page never ran, so nothing here was set up: the module \
did not load, or it threw, and the engine log has its console"
elif [ -z "$WRONG" ]; then
  PASSED="images that repeat themselves without end were cut short, and \
ordinary ones were not"
else
  WANT="$(echo "$WANTED" | sed -n "s/^$WRONG //p")"
  GOT="$(echo "$DREW" | sed -n "s/^$WRONG //p")"
  case "$WRONG $GOT" in
  chart* | map* | line* | clear-* | masked-icons* | icons* | one-level-* | two-levels-*)
    FAILURE="AN ORDINARY SVG IMAGE WAS NOT DRAWN WHOLE: the corner of $WRONG is \
${GOT:-missing}, not $WANT. The limits in domicile_svg_image_limits.cc are too \
low, or the image did not load"
    ;;
  "$WRONG ")
    FAILURE="AN SVG IMAGE THAT REPEATS ITSELF HELD THE SHELL: $WRONG was not \
drawn within ${FOR_SECONDS}s. Its limit in domicile_svg_image_limits.cc is not \
reached"
    ;;
  *)
    FAILURE="the corner of $WRONG is $GOT, not $WANT, so its limit in \
domicile_svg_image_limits.cc did not act as it should"
    ;;
  esac
fi

if [ -n "$PASSED" ]; then
  echo "PASS: $PASSED"
  exit 0
fi

annotate_from "guard-svg-image-limits: $FAILURE" "$ENGINE_LOG"
echo "the engine's last words:" >&2
last_words "$ENGINE_LOG" >&2
exit 1
