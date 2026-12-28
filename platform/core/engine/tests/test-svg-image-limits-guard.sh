#!/usr/bin/env bash
# Tests which results `guard-svg-image-limits.sh` passes.
#
# Runs the guard's own verdict block, not a copy. Key cases:
#
#   - It passes only when every image's corner is as wanted.
#   - An image that never finished, an ordinary one cut short, and a limit that
#     did nothing each fail, and say which.
#   - A shell that never ran fails.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-svg-image-limits.sh"
[ -f "$GUARD" ] || {
  echo "no guard at $GUARD" >&2
  exit 1
}

WANTED_BLOCK="$(awk '/^WANTED="/,/"$/' "$GUARD")"
BLOCK="$(awk '/^FAILURE=""$/,/^fi$/' "$GUARD")"
if [ -z "$WANTED_BLOCK" ] || [ -z "$BLOCK" ]; then
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
fi
eval "$WANTED_BLOCK"

FAILED=0
expect() {
  local what="$1" want="$2" got="$3"
  if [ "$got" = "$want" ]; then
    printf '  ok    %s\n' "$what"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$what" "$want" "$got"
    FAILED=$((FAILED + 1))
  fi
}

says() { # $1 whether the shell ran, $2 what was drawn
  (
    # The block reads these.
    # shellcheck disable=SC2034
    SHELL_RAN="$1" DREW="$2" FOR_SECONDS=60
    eval "$BLOCK"
    echo "${PASSED:+pass}$FAILURE"
  )
}

names() { # $1 what it says, $2 what it must contain
  case "$1" in
  *"$2"*) echo yes ;;
  *) echo no ;;
  esac
}

expect "every image as wanted is the pass" "pass" "$(says 1 "$WANTED")"
expect "a shell that never ran is a failure" "yes" \
  "$(names "$(says 0 "")" "never ran")"
expect "an image that never finished is named" "yes" \
  "$(names "$(says 1 "$(echo "$WANTED" | sed '/^uses/,$d')")" "HELD THE SHELL: uses")"
expect "an ordinary image that is not drawn is named" "yes" \
  "$(names "$(says 1 "${WANTED/chart blue/chart nothing}")" "WHOLE: the corner of chart is nothing")"
expect "an ordinary image that never finished is named" "yes" \
  "$(names "$(says 1 "")" "WHOLE: the corner of chart is missing")"
expect "masks drawn in full are a failure" "yes" \
  "$(names "$(says 1 "${WANTED/$'\n'masks nothing/$'\n'masks blue}")" "corner of masks is blue, not nothing")"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the SVG image limits guard blames the right end"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
