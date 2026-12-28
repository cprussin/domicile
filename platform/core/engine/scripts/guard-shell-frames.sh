#!/usr/bin/env bash
# Checks that a frame in the shell's page has an origin of its own, so what it
# shows and the shell stay apart (patch 0461).
#
#   nix develop .#full --command \
#     ./platform/core/engine/scripts/guard-shell-frames.sh /build/chromium/src
#
# The shell frames an empty page, one written in `srcdoc`, a `blob:` it made, an
# SVG of its own, that frame sent on to about:blank, and its own page. It must
# reach into none, and the last must run no shell: asking for the desktop from
# there kills its renderer. The srcdoc, the blob: and the SVG each hold a frame,
# so one that shows an error is told from one that is apart.
#
# guard-shell-pdf.sh checks a PDF of the user's still shows in a frame.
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
  annotate "guard-shell-frames: no path to chromium/src was given"
  exit 1
fi

OUT="${OUT:-out/Domicile}"
# Not any other guard's paths: CI runs the guards in one job.
BROKER="${BROKER:-/tmp/domicile-shell-frames-broker}"
PROFILE="${PROFILE:-/tmp/domicile-shell-frames-profile}"
ENGINE_LOG="${ENGINE_LOG:-/tmp/domicile-shell-frames-engine.log}"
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
  annotate "guard-shell-frames: no engine at $CHROMIUM/$OUT/chrome; build it with ./platform/core/engine/scripts/build.sh"
  exit 1
}

fresh_broker
rm -rf "$PROFILE"; mkdir -p "$PROFILE"
rm -f "$ENGINE_LOG"
"$CHROMIUM/$OUT/chrome" \
  --ozone-platform=headless \
  --disable-gpu \
  --app="domicile://shell/" \
  --domicile-shell-root="$SCRIPTS" \
  --domicile-shell-module="guard-shell-frames.js" \
  --no-sandbox --password-store=basic --no-first-run --disable-component-update \
  --user-data-dir="$PROFILE" \
  --enable-logging=stderr --log-level=0 \
  --domicile-broker-socket="$BROKER" >"$ENGINE_LOG" 2>&1 &
STARTED+=($!)

# No early exit when it never comes: the verdict says why.
for _ in $(seq 1 $((FOR_SECONDS * 4))); do
  grep -qF "GUARD done" "$ENGINE_LOG" 2>/dev/null && break
  sleep 0.25
done

# The frame's renderer asks for the desktop on another pipe than its load event.
sleep 2

# What the shell's line `GUARD $1 …` goes on to say, or nothing.
said() {
  grep -o "GUARD $1 .*" "$ENGINE_LOG" | head -1 |
    sed 's/", source:.*//' | cut -c"$((${#1} + 8))-"
}
STARTS="$(grep -cF "GUARD shell-started" "$ENGINE_LOG")"
EMPTY="$(said empty)"
SRCDOC="$(said srcdoc)"
BLOB="$(said blob)"
FILE="$(said file)"
EMPTIED="$(said emptied)"
ASKED="$(grep -cF "domicile: only the shell may" "$ENGINE_LOG")"
PAGE="$(said page)"

echo "starts=[$STARTS] empty=[$EMPTY] srcdoc=[$SRCDOC] blob=[$BLOB] file=[$FILE] emptied=[$EMPTIED] page=[$PAGE] asked=[$ASKED]"

# The verdict. `platform/core/engine/tests/test-shell-frames-guard.sh` runs this block.
FAILURE=""
if [ "$STARTS" = "0" ]; then
  FAILURE="the shell never ran: the harness"
elif [ "$STARTS" != "1" ] || [ "$ASKED" != "0" ]; then
  FAILURE="the shell's page in a frame ran a second shell, or asked for the \
desktop: DomicileShell::Install in domicile_shell.cc"
elif [ "$EMPTY" != "apart 0" ]; then
  FAILURE="an empty frame is [$EMPTY]: \
RenderFrameHostImpl::InitializePolicyContainerHost and \
WebLocalFrameImpl::CreateChildFrame give it the shell's origin, or disagree"
elif [ "$SRCDOC" != "apart 1" ]; then
  FAILURE="a srcdoc frame is [$SRCDOC]: \
NavigationRequest::ComputePoliciesToCommit"
elif [ "$BLOB" != "apart 1" ]; then
  FAILURE="a blob: frame is [$BLOB]: NavigationRequest::ComputePoliciesToCommit"
elif [ "$FILE" != "apart 1" ]; then
  FAILURE="a frame of the shell's own SVG is [$FILE]: \
NavigationRequest::ComputePoliciesToCommit"
elif [ "$EMPTIED" != "apart 0" ]; then
  FAILURE="a frame sent to about:blank is [$EMPTIED]: \
NavigationRequest::ComputePoliciesToCommit"
elif [ "$PAGE" != "apart 0" ]; then
  FAILURE="a frame of the shell's own page is [$PAGE]: \
NavigationRequest::ComputePoliciesToCommit, or it never loaded"
fi

if [ -n "$FAILURE" ]; then
  annotate_from "guard-shell-frames: $FAILURE" "$ENGINE_LOG"
  echo "guard-shell-frames: $FAILURE" >&2
  echo "the engine said:" >&2
  tail -40 "$ENGINE_LOG" >&2
  exit 1
fi
echo "PASS: the shell reaches into no frame of its page"
