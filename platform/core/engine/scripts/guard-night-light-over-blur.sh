#!/usr/bin/env bash
# A night light drawn through a display's color matrix warms the finished
# frame, so a backdrop filter reads the page's own colors.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-night-light-over-blur.sh /build/chromium/src
#
# The shell (guard-night-light-over-blur.js) is gray under
# `backdrop-filter: blur() saturate(180%)`, which leaves a gray as it is.
# domicile_desk_probe stands in for the compositor: it lays out a headless
# desk's virtual displays, reads the gray, sets a warm color matrix on the left
# one and reads it again. It must show the gray warmed (WARMED). A matrix on
# each quad (patch 0440 left out) warms the backdrop first, and saturating that
# gives about #955E26.
#
# On ozone headless with SwiftShader, not `--disable-gpu`: the software
# renderer draws no color matrix.
#
# NEGATIVE=1 runs the control: it wants the gray still there after the warmth,
# and the probe must say the display shows another color.
set -u

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=platform/core/engine/scripts/lib-annotate.sh
. "$SCRIPTS/lib-annotate.sh"

CHROMIUM="${1:-}"
if [ -z "$CHROMIUM" ]; then
  annotate "guard-night-light-over-blur: no path to chromium/src was given"
  exit 1
fi

NEGATIVE="${NEGATIVE:-0}"
GRAY=808080
# GRAY through the probe's kWarmth, in linear light.
WARMED=806142
[ "$NEGATIVE" = "1" ] && WARMED="$GRAY"
# The control waits this long for a color that never comes.
FOR_SECONDS="${FOR_SECONDS:-60}"
[ "$NEGATIVE" = "1" ] && FOR_SECONDS="${CONTROL_SECONDS:-20}"

OUT="${OUT:-out/Domicile}"
WORK="$(mktemp -d /tmp/domicile-night-light-over-blur.XXXXXX)"
BROKER="$WORK/broker"
ENGINE_LOG="$WORK/engine.log"
PROBE_LOG="$WORK/probe.log"

ENGINE=""
cleanup() {
  # Wait for the engine, which writes its profile until it exits.
  [ -n "$ENGINE" ] && kill "$ENGINE" 2>/dev/null && wait "$ENGINE" 2>/dev/null
  rm -rf "$WORK"
}
trap cleanup EXIT

for binary in chrome domicile_desk_probe; do
  [ -x "$CHROMIUM/$OUT/$binary" ] || {
    annotate "guard-night-light-over-blur: no $binary in $CHROMIUM/$OUT; build it with ./platform/core/engine/scripts/build.sh"
    exit 1
  }
done

rm -f "$ENGINE_LOG" "$PROBE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --domicile-headless-desk \
  --ozone-override-screen-size=1024,768 \
  --start-fullscreen \
  --use-gl=angle --use-angle=swiftshader \
  --enable-unsafe-swiftshader --ignore-gpu-blocklist \
  --app="domicile://shell/?color=$GRAY" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-night-light-over-blur.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$WORK/profile" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
ENGINE=$!

for _ in $(seq 1 240); do
  [ -S "$BROKER" ] && break
  sleep 0.5
done
[ -S "$BROKER" ] || {
  annotate_from "guard-night-light-over-blur: the engine never opened its broker socket at $BROKER" "$ENGINE_LOG"
  tail -20 "$ENGINE_LOG" >&2
  exit 1
}

# Only a component build gives executables an `$ORIGIN` rpath, so the out
# directory goes on LD_LIBRARY_PATH for libdomicile_engine.so.
(cd "$CHROMIUM/$OUT" && \
  LD_LIBRARY_PATH="$CHROMIUM/$OUT${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
  ./domicile_desk_probe \
  --domicile-broker-socket="$BROKER" \
  --left="$GRAY" --right="$GRAY" --warmed="$WARMED" \
  --for-seconds="$FOR_SECONDS") >"$PROBE_LOG" 2>&1
MEASURED="$NEGATIVE $?"
WARMED_AT_ALL=0
grep -qF "warmed display" "$PROBE_LOG" && WARMED_AT_ALL=1

case "$MEASURED $WARMED_AT_ALL" in
"0 0 1")
  cat "$PROBE_LOG"
  echo "PASS: a night light warms what a backdrop filter drew, and the filter read the page's own colors"
  exit 0
  ;;
"1 1 1")
  cat "$PROBE_LOG"
  echo "PASS: the control is sharp: the warmed display no longer shows the gray"
  exit 0
  ;;
"0 1 1")
  FAILURE="the warmed display shows the wrong color: the matrix applied before the backdrop filter read the frame (SkiaRenderer::BeginDrawingRenderPass), or not at all (see the color in the probe's log)"
  ;;
*" 1 0")
  FAILURE="a display did not show the page's gray before any warmth, so the backdrop filter changed it"
  ;;
"1 0 1")
  FAILURE="the control passed: the display shows its own gray under a warm color matrix, so nothing warmed it"
  ;;
*" 2 "*)
  FAILURE="the virtual displays never came on their connectors, or one gave no frame at its size"
  ;;
*)
  FAILURE="domicile_desk_probe did not run to a verdict ($MEASURED)"
  ;;
esac

annotate_from "guard-night-light-over-blur: $FAILURE" "$ENGINE_LOG"
# The probe's log goes last, since a failed check's report keeps only its
# last lines.
tail -30 "$ENGINE_LOG" >&2
echo "--- domicile_desk_probe ---" >&2
cat "$PROBE_LOG" >&2
exit 1
