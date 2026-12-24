#!/usr/bin/env bash
# Checks that a shader effect is refused where the engine draws without a GPU.
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-shader-effects-off-without-gpu.sh /build/chromium/src
#
# The software renderer draws no effects, yet each element with one still costs
# a render pass or more a frame. Refused, the shell leaves the effect out of its
# CSS (`useShaderEffects`), so its motions cost what they do with no effect.
#
# Headless, with no compositor or client. `guard-shader-effect.sh` is the other
# side: with a GPU, an effect registers and draws.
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
  annotate "guard-shader-effects-off-without-gpu: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-shader-effects-off-broker}"
PROFILE="${PROFILE:-/tmp/domicile-shader-effects-off-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-shader-effects-off-engine.log}"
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
  annotate "guard-shader-effects-off-without-gpu: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}

fresh_broker; rm -rf "$PROFILE"; mkdir -p "$PROFILE"

rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-shader-effects-off-without-gpu.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# No early exit when it never comes: the verdict below says why, with the
# engine's log.
for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  grep -qF "GUARD effect " "$ENGINE_LOG" 2>/dev/null && break
  sleep 0.25
done

# The closing quote is Chromium's and keeps the match on the message: see
# guard-windows-state.sh.
SAID=$(grep -oE '"GUARD effect [^"]*"' "$ENGINE_LOG" | head -1)

FAILURE=""
case "$SAID" in
'"GUARD effect refused OperationError: '*'this desktop draws without a GPU'*) ;;
'"GUARD effect registered"')
  FAILURE="the effect registered, so every element with one costs render passes that draw nothing (ShaderEffectsService::OnRegistered, IsGpuCompositingDisabled)"
  ;;
'"GUARD effect refused '*)
  FAILURE="the effect was refused for another reason ($SAID)"
  ;;
*)
  FAILURE="the shell never ran, or its registerShaderEffect() was never answered"
  ;;
esac

echo "shell: $SAID"

if [ -n "$FAILURE" ]; then
  annotate_from "guard-shader-effects-off-without-gpu: $FAILURE" "$ENGINE_LOG"
  echo "guard-shader-effects-off-without-gpu: $FAILURE" >&2
  echo "the engine said:" >&2
  tail -40 "$ENGINE_LOG" >&2
  exit 1
fi
echo "PASS: a shader effect is refused where the engine draws without a GPU"
