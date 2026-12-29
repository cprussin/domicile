#!/usr/bin/env bash
# Which end the shell sites guard blames, and which run it calls a pass.
#
# The unit is the verdict block in `guard-shell-sites.sh`, run out of the real
# script rather than copied, so a rewrite that moves it fails here.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
GUARD="$ROOT/platform/core/engine/scripts/guard-shell-sites.sh"
BLOCK="$(awk '/^FAILURE=""$/,/^fi$/' "$GUARD")"
[ -n "$BLOCK" ] || {
  echo "no verdict block in $GUARD: its markers moved. Fix this test with it." >&2
  exit 1
}

FAILED=0
# A passing run with one reading changed: `$2`, then what the verdict must name.
expect() {
  local got
  got="$(
    # The block reads these.
    # shellcheck disable=SC2034
    SITE="https://127.0.0.1:4430" FETCH=answered FOLLOWED=0 TARGETS=1 \
      COUNTED=1 FOUND=0 OUTLINED=true LEFT_OUTLINED=false
    # shellcheck disable=SC2034
    AWAY="refused: redirected to https://localhost:4430, which the shell may not use as the user" \
      HASHED='refused: guard-shell-sites needs "signed-in-pages" on https://localhost:4430' \
      LEFT_TARGETS="refused: gone" LEFT_COUNTED="refused: gone"
    eval "$2"
    eval "$BLOCK"
    echo "${FAILURE:-pass}"
  )"
  case "$got" in
  *"$3"*) printf '  ok    %s\n' "$1" ;;
  *)
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$3" "$got"
    FAILED=$((FAILED + 1))
    ;;
  esac
}

expect "a shell held to its site is the pass" ":" "pass"
expect "a shell that never ran" "FETCH=" "harness"
expect "a site it lists, refused" "FETCH='refused: no'" "ShellRefusal"
expect "a redirect let through" "AWAY=answered" "Redirected"
expect "a redirect followed, then refused" "FOLLOWED=1" "was asked for"
expect "a hash let through" "HASHED=answered" "PermissionRefusal"
expect "another site's frame listed" "TARGETS=2" "MayReadFrame"
expect "the page not read" "COUNTED='refused: no'" "not one"
expect "matches counted in another site's frame" "FOUND=2" "MayReadEveryFrame"
expect "the page not outlined" "OUTLINED=false" "outlined nothing"
expect "another site listed" "LEFT_TARGETS=1" "another site's controls"
expect "another site counted" "LEFT_COUNTED=1" "another site's buttons"
expect "another site outlined" "LEFT_OUTLINED=true" "StopFollowing"

[ "$FAILED" -eq 0 ] || {
  echo "$FAILED case(s) blamed the wrong end" >&2
  exit 1
}
echo "the shell sites guard's verdict names the right end in every case"
